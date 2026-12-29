"""Builds the preview's question bank from the seasons coverage.json marks ready.

Every answer list is the full result of a query. Lists are never cut: a question with too many or
too few answers is dropped instead. Usage: python3 -I build_bank.py <data dir> <out dir> [nfl] [nba] [football]
"""
import difflib
import glob
import hashlib
import html
import json
import random
import re
import sys
import unicodedata
from multiprocessing import Process
from pathlib import Path

import numpy as np
import pandas as pd

D, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
MIN, MAX, PER_TEMPLATE, PER_STAT = 5, 600, 110, 40
# What each template is about. The page mixes these, so a dive is not all stat lines. Anything not here is "Stats".
KIND = {k: v for v, ks in {
    "Draft": "draft_top draft_position draft_college draft_team draft_qb draft_hof",
    "Quarterbacks": "qb_team qb_beat qb_teams qb_playoff qb_both qb_not_first",
    "Coaches and managers": "coach_team coach_era coach_playoff coach_beat coach_teams coach_td manager_country manager_era",
    "Finals and titles": "finals finals_team title_team finals_lost finals_versus titles_many superbowl final_played final_team final_bench final_goal",
    "Teams": "played_team played_both team_many team_td team_both country_played country_goal country_keeper squads_many",
    "Teammates": "mate mate_era mate_both",
    "Name the team": "which_team which_team_won which_team_draft which_team_beat",
    "Name the country": "which_country which_country_beat which_country_era",
    "Name the college": "which_college which_college_team",
    "Colleges and birthplaces": "college college_team born born_team",
    "Names": "first_name surname_is initials",
    "World Cup moments": "semi_goal penalty_goal late_goal knockout_goal country_knockout against_country shootout_miss shootout_goal sent_off own_goal",
}.items() for k in ks.split()}
rng = random.Random(7)


# The years a prompt covers sit on their own line under it, so the prompt itself stays short.
SPANS = [(r",? \(((?:19|20)\d\d[^)]*)\)", r"\1"), (r",? since (?:the )?((?:19|20)\d\d(?:-\d\d)?)(?: season)?(?![\d-])", r"Since \1"),
         (r",? up to ((?:19|20)\d\d)", r"Up to \1"), (r",? from ((?:19|20)\d\d(?:-\d\d)?) to ((?:19|20)\d\d(?:-\d\d)?)", r"\1 to \2")]


def split_years(text):
    span = None
    for pat, out in SPANS:
        if m := re.search(pat, text):
            assert not span, text
            span, text = m.expand(out), text[:m.start()] + text[m.end():]
    return text, span


class Row(dict):
    __getattr__ = dict.__getitem__


class Bank:
    def __init__(self, sport, names, fame, alias=None, shift=0):
        self.shift = shift  # NBA seasons are numbered by the year they end, but belong to the decade they start in
        self.sport, self.fame, self.alias = sport, fame, alias or {}
        self.names = {p: " ".join(n.split()) for p, n in names.items() if isinstance(n, str) and n.strip()}
        self.q, self.hashes, self.texts = {}, set(), set()

    def add(self, template, text, ev, proof, tip="", team=None, weight=1, order=None, unit="times", noun=None, mix=.75):
        """ev: one row per qualifying event with a 'pid' column, best event first once sorted by 'order'."""
        if not len(ev):
            return
        times = ev.pid.value_counts()
        n = len(times)
        if not MIN <= n <= MAX:
            return
        key = (template, hashlib.sha1("|".join(sorted(map(str, times.index))).encode()).hexdigest())
        if key in self.hashes:  # same template, same answers: the simpler question was added first
            return
        self.hashes.add(key)
        text, span = split_years(text)
        if span and self.sport == "football":
            span = span.replace("Up to", "1930 to")
        assert text not in self.texts, text
        self.texts.add(text)
        # Obviousness: mostly fame, partly how often the player did this.
        f = np.array([self.fame.get(p, 0) for p in times.index], float)
        rank = lambda v: pd.Series(v).rank(pct=True).to_numpy()
        score = mix * rank(f) + (1 - mix) * rank(times.to_numpy()) + 1e-6 * f
        ranked = [times.index[i] for i in np.argsort(-score, kind="stable")]
        rows = []
        for i, p in enumerate(ranked):
            x = (i + 0.5) / n
            rows.append([p, 4 if i == n - 1 else 0 if x < .15 else 1 if x < .45 else 2 if x < .75 else 3, int(times[p])])

        def finish():  # the proofs, worked out only for questions that are kept
            best = (ev.sort_values(order, ascending=False, kind="stable") if order else ev).drop_duplicates("pid")
            why = {r["pid"]: proof(Row(r)) for r in best.to_dict("records")}
            return [[p, t, why[p] + (f" ({k} {unit})" if k > 1 and unit else "")] for p, t, k in rows]

        qid = hashlib.sha1(f"{self.sport}|{text}".encode()).hexdigest()[:10]
        # Era: a decade when every qualifying event is in it, "old" when all came before 1980, else none.
        first, final = int(ev.season.min()) - self.shift, int(ev.season.max()) - self.shift
        era = "old" if final < 1980 else f"{final // 10 * 10}s" if first // 10 == final // 10 else ""
        self.q.setdefault(template, []).append(dict(id=qid, e=era, s=self.sport, t=template, q=text, y=span, tip=tip.strip(), team=team, k=KIND.get(template, "Stats"), n=noun, w=weight, h=key[1][:10], a=finish))

    def entity(self, pid, name, alias=(), fame=0):
        """Something that is not a player: a team, a coach, a country or a college."""
        if pid not in self.names:
            self.names[pid], self.fame[pid] = name, fame
            if alias := [a for a in alias if a != name]:
                self.alias[pid] = alias
        return pid

    def save(self):
        out, used = [], set()
        for t, qs in self.q.items():
            keep = [q for q in qs if q["w"] > 1]
            rest = [q for q in qs if q["w"] == 1]
            rng.shuffle(rest)
            turn, nth = {}, []  # take eras in turn, so no decade crowds out another
            for q in rest:
                turn[q["e"]] = turn.get(q["e"], 0) + 1
                nth.append(turn[q["e"]])
            rest = [q for _, q in sorted(zip(nth, rest), key=lambda z: z[0])]
            out += (keep + rest)[:max(PER_TEMPLATE if t in KIND else PER_STAT, len(keep))]
        ids = {}
        people = []
        # Everyone in the sport is listed, so a real player who is not an answer is never "corrected" into one.
        for p, nm in self.names.items():
            ids[p] = len(people)
            people.append([nm] + self.alias.get(p, []))
        for q in out:
            q["a"] = [[ids[p], t, pr] for p, t, pr in q["a"]()]
        line = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
        for name, data in (("people", people), ("questions", out)):
            (OUT / f"{self.sport}-{name}.json").write_text("[\n" + ",\n".join(map(line, data)) + "\n]\n")
        print(self.sport, "questions", len(out), "templates", len(self.q), "generated", sum(map(len, self.q.values())), "people", len(people))
        print("  eras", pd.Series([q["e"] or "all time" for q in out]).value_counts().to_dict())
        for t, qs in self.q.items():
            print("  ", t, len(qs), "|", qs[0]["q"])


# Other ways to type a college or a country. They never decide what is a right answer.
SCHOOL = [("USC", "Southern California", "Southern Cal"), ("LSU", "Louisiana State"), ("Mississippi", "Ole Miss"), ("Miami", "Miami (FL)", "Miami Florida"), ("BYU", "Brigham Young"), ("TCU", "Texas Christian"),
          ("SMU", "Southern Methodist"), ("UConn", "Connecticut"), ("Pittsburgh", "Pitt"), ("UCF", "Central Florida"), ("UAB", "Ala-Birmingham", "Alabama Birmingham"), ("Boston College", "Boston Col."),
          ("California", "Cal", "Cal Berkeley"), ("NC State", "North Carolina St.", "North Carolina State"), ("North Carolina", "UNC"), ("UTSA", "Texas-San Antonio"), ("UNLV", "Nevada Las Vegas"),
          ("VCU", "Virginia Commonwealth"), ("Penn State", "Penn St."), ("Miss. Valley St.", "Mississippi Valley State"), ("Virginia Tech", "VT"), ("Florida State", "Florida St.", "FSU"), ("Ohio State", "Ohio St.", "OSU"),
          ("UMass", "Massachusetts"), ("St. John's", "St Johns"), ("Southern Miss", "Southern Mississippi"), ("Central State (OH)", "Central State"), ("Queens (Canada)", "Queens"), ("Kutztown (PA)", "Kutztown"),
          ("Northwestern St. (LA)", "Northwestern State"), ("UL Monroe", "Louisiana Monroe"), ("Texas A&M", "Texas A and M", "Texas AM", "TAMU"), ("North Carolina A&T", "NC A&T")]
LAND = {"United States": ["USA", "US", "America", "United States of America"], "South Korea": ["Korea", "Korea Republic"], "Ivory Coast": ["Côte d'Ivoire"], "Netherlands": ["Holland", "The Netherlands"], "Republic of Ireland": ["Ireland"],
        "Czech Republic": ["Czechia"], "Turkey": ["Türkiye"], "Soviet Union": ["USSR"], "Germany": ["West Germany"], "United Arab Emirates": ["UAE"], "Bosnia and Herzegovina": ["Bosnia", "Bosnia & Herzegovina"], "DR Congo": ["Zaire", "Congo", "Congo DR", "Democratic Republic of the Congo"],
        "Cape Verde": ["Cabo Verde"], "Trinidad and Tobago": ["Trinidad"], "Dutch East Indies": ["Indonesia"], "Curaçao": ["Curacao"], "North Korea": ["Korea DPR"], "Serbia and Montenegro": ["Serbia Montenegro"]}


def college(bank, name, fame=0):
    group = next((g for g in SCHOOL if name in g), None)
    shown = group[0] if group else name[:-4] + " State" if name.endswith(" St.") else name
    return bank.entity(f"u:{shown}", shown, group[1:] if group else (), fame)


PARTS = set("de da do dos das di del della der den van von ten ter el al bin la le st. st".split())


def first_last(names):
    """First name, surname and initials as shown, without Jr. and the like. Frenkie de Jong is F.J. and F.D."""
    out = {}
    for p, n in names.items():
        w = [x for x in n.split() if not re.fullmatch(r"(Jr|Sr|II|III|IV|V)\.?", x)]
        if len(w) > 1:
            i = next((i for i, x in enumerate(w[1:-1], 1) if x.lower() in PARTS), len(w) - 1)  # de Jong, van Persie
            out[p] = (w[0], " ".join(w[i:]), w[0][0].upper() + w[-1][0].upper(), w[0][0].upper() + w[i][0].upper())
    return pd.DataFrame.from_dict(out, orient="index", columns=["first", "last", "ini", "ini2"])


an = lambda t: "an" if t[0] in "AEIO" or t in ("LSU", "NC State", "SMU", "UNLV", "LA Clippers") else "a"
cut = lambda d, a, b: d[(d.season >= a) & (d.season <= (b or 9999))]
upto = lambda d: f"{d.day} {d:%B %Y}"
num = lambda v: f"{int(v):,}" if float(v).is_integer() else f"{v:g}"


# ============================================================================ NFL
def build_nfl():
    N = D / "nfl"
    games = pd.read_csv(N / "games.csv", low_memory=False)
    gt = games.set_index("game_id").game_type
    played_to = pd.to_datetime(games[games.home_score.notna()].gameday.max())
    NOW = 2026  # season in progress
    w = pd.concat([pd.read_csv(N / f"stats_player_week_{y}.csv", low_memory=False) for y in range(1999, 2027)])
    w = w[w.player_id.notna()].copy()
    w["kind"] = w.game_id.map(gt)
    missing = set(games[(games.season == NOW) & games.home_score.notna()].game_id) - set(w[w.season == NOW].game_id)
    assert not missing, f"NFL {NOW}: finished games without player stats {missing}"
    pl = pd.read_csv(N / "players.csv", low_memory=False)
    draft = pd.read_csv(N / "draft_picks.csv")
    draft["pid"] = [g if isinstance(g, str) else f"d{s}-{p}" for g, s, p in zip(draft.gsis_id, draft.season, draft.pick)]
    names = dict(zip(draft.pid, draft.pfr_player_name)) | dict(zip(pl.gsis_id, pl.display_name))
    for p, n in zip(w.player_id, w.player_display_name):
        names.setdefault(p, n)
    alias = {}
    for p, a, b in zip(pl.gsis_id, pl.common_first_name, pl.last_name):
        if isinstance(a, str) and isinstance(b, str) and f"{a} {b}" != names[p]:
            alias.setdefault(p, []).append(f"{a} {b}")
    for p, n in zip(draft.pid, draft.pfr_player_name):
        if n != names[p] and n not in alias.get(p, []):
            alias.setdefault(p, []).append(n)
    last_name = dict(zip(pl.gsis_id, pl.last_name))

    tot = w.groupby("player_id")[["passing_yards", "rushing_yards", "receiving_yards", "passing_tds", "rushing_tds", "receiving_tds", "def_sacks", "def_interceptions"]].sum()
    val = tot.passing_yards / 20 + (tot.rushing_yards + tot.receiving_yards) / 9 + 8 * (tot.passing_tds + tot.rushing_tds + tot.receiving_tds) + 6 * tot.def_sacks + 8 * tot.def_interceptions
    end = w.groupby("player_id").season.max()
    d1 = draft.drop_duplicates("pid").set_index("pid")
    dv = d1.w_av.fillna(0) * 12 + d1.probowls.fillna(0) * 120 + d1.allpro.fillna(0) * 150 + d1.position.isin(["QB", "RB", "WR", "TE"]) * d1.w_av.fillna(0) * 8
    fame = pd.concat([val, dv], axis=1).max(axis=1)
    year = pd.concat([end, d1.season + 6], axis=1).max(axis=1)
    fame = (np.log1p(fame.clip(lower=0)) * (1 - (2026 - year).clip(0, 40) / 130)).to_dict()

    nfl = Bank("nfl", names, fame, alias)
    TEAM = dict(ARI="Arizona Cardinals", ATL="Atlanta Falcons", BAL="Baltimore Ravens", BUF="Buffalo Bills", CAR="Carolina Panthers", CHI="Chicago Bears",
                CIN="Cincinnati Bengals", CLE="Cleveland Browns", DAL="Dallas Cowboys", DEN="Denver Broncos", DET="Detroit Lions", GB="Green Bay Packers",
                HOU="Houston Texans", IND="Indianapolis Colts", JAX="Jacksonville Jaguars", KC="Kansas City Chiefs", LA="Los Angeles Rams", LAC="Los Angeles Chargers",
                LV="Las Vegas Raiders", MIA="Miami Dolphins", MIN="Minnesota Vikings", NE="New England Patriots", NO="New Orleans Saints", NYG="New York Giants",
                NYJ="New York Jets", OAK="Oakland Raiders", PHI="Philadelphia Eagles", PIT="Pittsburgh Steelers", SD="San Diego Chargers", SEA="Seattle Seahawks",
                SF="San Francisco 49ers", STL="St. Louis Rams", TB="Tampa Bay Buccaneers", TEN="Tennessee Titans", WAS="Washington")
    # Stats files use today's code in every season. Put the name of the time back.
    w["club"] = w.team
    for now, old, moved in (("LA", "STL", 2016), ("LAC", "SD", 2017), ("LV", "OAK", 2020)):
        w.loc[(w.team == now) & (w.season < moved), "club"] = old
    # Moved teams get only the years they played under that name; None means no limit.
    YEARS = dict(STL=(2001, 2015), SD=(2001, 2016), OAK=(2001, 2019), LA=(2016, None), LAC=(2017, None), LV=(2020, None))
    reg = w[(w.kind == "REG") & (w.season >= 2001)].rename(columns={"player_id": "pid"})
    po = w[w.kind != "REG"].rename(columns={"player_id": "pid"})
    ROUND = dict(WC="Wild Card", DIV="Divisional", CON="Conference Championship", SB="Super Bowl")


    def when(r):
        return f"Week {int(r.week)} {int(r.season)}" if r.kind == "REG" else f"{ROUND[r.kind]}, {int(r.season)} season"


    # Every touchdown, however scored. Checked against the final scores below.
    w["td"] = w[["rushing_tds", "receiving_tds", "special_teams_tds", "def_tds", "fumble_recovery_tds"]].fillna(0).sum(axis=1)
    # The weekly file has no row for Otis Amey's 75-yard punt return touchdown (play-by-play, Week 1, 2005).
    row = w[(w.game_id == "2005_01_STL_SF") & (w.team == "SF")].iloc[:1].copy()
    row[row.select_dtypes("number").columns.difference(["season", "week"])] = 0
    row["player_id"], row["player_display_name"], row["td"], row["special_teams_tds"] = "00-0023042", "Otis Amey", 1, 1
    assert names["00-0023042"] == "Otis Amey" and not ((w.game_id == "2005_01_STL_SF") & (w.player_id == "00-0023042")).any()
    w = pd.concat([w, row], ignore_index=True)
    f0 = lambda *k: w[list(k)].fillna(0).sum(axis=1)
    pts = (6 * w.td + f0("pat_made") + 3 * f0("fg_made") + 2 * f0("rushing_2pt_conversions", "receiving_2pt_conversions", "def_safeties")).groupby([w.game_id, w.team]).sum()
    real = pd.concat([games.set_index(["game_id", games[f"{x}_team"].replace({"STL": "LA", "SD": "LAC", "OAK": "LV"})])[f"{x}_score"] for x in ("home", "away")]).dropna()
    real = real[[int(g[:4]) >= 2001 for g, _ in real.index]]
    gap = real - pts.reindex(real.index).fillna(0)
    print("NFL team scores since 2001:", len(real), "| not explained by touchdowns, kicks and conversions:", gap[gap != 0].value_counts().to_dict())
    assert (gap.abs() < 6).all(), gap[gap.abs() >= 6]  # what is left is safeties with no player named

    ERAS = [(2001, None, "since 2001", 3), (2020, None, f"in the 2020s (2020 to {NOW} seasons)", 3), (2010, 2019, "in the 2010s (2010 to 2019 seasons)", 3), (2001, 2009, "in the 2000s (2001 to 2009 seasons)", 3)]
    PERAS = [(1999, None, "since the 1999 season", 3), (2020, None, f"in the 2020s (2020 to {int(w[w.kind != 'REG'].season.max())} seasons)", 3), (2010, 2019, "in the 2010s (2010 to 2019 seasons)", 3), (2000, 2009, "in the 2000s (2000 to 2009 seasons)", 3)]
    allg = w[w.season >= 2001].rename(columns={"player_id": "pid"})
    po = w[w.kind != "REG"].rename(columns={"player_id": "pid"})  # again, now with every touchdown
    BOTH, RT, PT = "Regular season or playoffs.", "Regular season only.", "Playoff games only, including the Super Bowl."
    TDT = "Any kind of touchdown counts, except throwing one."
    # Only feats a fan would talk about. Each is asked for all years and for each decade.
    GAME = [("passing_yards", "threw for {}+ yards", "yards", [400, 500]), ("passing_tds", "threw {}+ touchdown passes", "touchdown passes", [5, 6]),
            ("rushing_yards", "ran for {}+ yards", "yards", [200, 150]), ("td", "scored {}+ touchdowns", "touchdowns", [4, 3]),
            ("receptions", "caught {}+ passes", "catches", [15]), ("receiving_yards", "had {}+ receiving yards", "yards", [200, 250]),
            ("def_sacks", "had {}+ sacks", "sacks", [4]), ("def_interceptions", "made {}+ interceptions", "interceptions", [3])]
    BIG = [("passing_yards", "threw for {}+ yards", "yards", [400, 300]), ("passing_tds", "threw {}+ touchdown passes", "touchdown passes", [4]), ("rushing_yards", "ran for {}+ yards", "yards", [150, 100]),
           ("receiving_yards", "had {}+ receiving yards", "yards", [150, 100]), ("td", "scored {}+ touchdowns", "touchdowns", [3])]
    pr_ = lambda c, u: lambda r: f"{num(r[c])} {u}, {when(r)}"
    for rows_, where, tag, tip, spans in ((GAME, "an NFL game", "game_", BOTH, ERAS), (BIG, "an NFL playoff game", "playoff_", PT, PERAS)):
        for col, text, unit, marks in rows_:
            for v in marks:
                for a, b, words, wt in spans:
                    hit = cut((allg if tag == "game_" else po).loc[lambda d: d[col] >= v], a, b)
                    nfl.add(tag + col, f"Name a player who {text.format(v)} in {where} {words}", hit, pr_(col, unit), tip + (" " + TDT if col == "td" else ""), weight=wt, order=col)
    for a, b, words, wt in PERAS:
        sb_ = cut(po[po.kind == "SB"], a, b)
        nfl.add("superbowl", f"Name a player who scored a touchdown in a Super Bowl {words}", sb_[sb_.td >= 1], lambda r: f"{TEAM[r.club]}, {int(r.season)} season", TDT, weight=wt, unit="Super Bowls")
        nfl.add("superbowl", f"Name a player who caught a pass in a Super Bowl {words}", sb_[sb_.receptions >= 1], lambda r: f"{TEAM[r.club]}, {int(r.season)} season", "", weight=wt, unit="Super Bowls")
        nfl.add("playoff_td", f"Name a player who scored a touchdown in an NFL playoff game {words}", cut(po[po.td >= 1], a, b), lambda r: f"{TEAM[r.club]}, {when(r)}", PT + " " + TDT, weight=wt, unit="games")
    for c, nm in TEAM.items():
        if c in YEARS:
            continue
        mine = allg[allg.club == c]
        for col, text, unit, v in (("rushing_yards", "ran for 100+ yards", "yards", 100), ("receiving_yards", "had 100+ receiving yards", "yards", 100), ("passing_yards", "threw for 300+ yards", "yards", 300)):
            nfl.add("team_game", f"Name a player who {text} in a game for {'the ' if c != 'WAS' else ''}{nm} since 2001", mine[mine[col] >= v], pr_(col, unit), BOTH, team=nm, order=col, unit="games")

    sea = reg.groupby(["pid", "season"])[["passing_yards", "passing_tds", "rushing_yards", "rushing_tds", "receptions", "receiving_yards", "receiving_tds", "def_sacks", "def_interceptions"]].sum().reset_index()
    SEASON = [("passing_yards", "threw for {}+ yards", "yards", [4000, 5000]), ("passing_tds", "threw {}+ touchdown passes", "touchdown passes", [40, 30]),
              ("rushing_yards", "ran for {}+ yards", "yards", [1000, 1500, 2000]), ("rushing_tds", "ran in {}+ touchdowns", "touchdowns", [15]),
              ("receptions", "caught {}+ passes", "catches", [100]), ("receiving_yards", "had {}+ receiving yards", "yards", [1000, 1500]),
              ("receiving_tds", "caught {}+ touchdown passes", "touchdown catches", [15, 10]), ("def_sacks", "had {}+ sacks", "sacks", [15, 20]), ("def_interceptions", "made {}+ interceptions", "interceptions", [8])]
    for col, text, unit, marks in SEASON:
        for v in marks:
            for a, b, words, wt in ERAS:
                nfl.add("season_" + col.split("_")[0], f"Name a player who {text.format(f'{v:,}')} in an NFL season {words}", cut(sea[sea[col] >= v], a, b), lambda r, c=col, u=unit: f"{num(r[c])} {u} in {int(r.season)}", RT, weight=wt, order=col)
    for text, m, pr in [
        ("threw a touchdown and caught one", (allg.passing_tds >= 1) & (allg.receiving_tds >= 1), lambda r: f"threw {num(r.passing_tds)}, caught {num(r.receiving_tds)}, {when(r)}"),
        ("ran in a touchdown and caught one", (allg.rushing_tds >= 1) & (allg.receiving_tds >= 1), lambda r: f"ran in {num(r.rushing_tds)}, caught {num(r.receiving_tds)}, {when(r)}"),
        ("threw for 100+ yards and ran for 100+ yards", (allg.passing_yards >= 100) & (allg.rushing_yards >= 100), lambda r: f"{num(r.passing_yards)} passing, {num(r.rushing_yards)} rushing, {when(r)}")]:
        for a, b, words, wt in ERAS:
            nfl.add("combined", f"Name a player who {text} in the same NFL game {words}", cut(allg[m], a, b), pr, BOTH, weight=wt)

    DT = "Supplemental drafts do not count."
    PK = lambda r: f"Round {int(r['round'])}, pick {int(r.pick)}, {int(r.season)}"
    SCH = lambda c: (c[:-4] + " State" if c.endswith(" St.") else c).replace(" (FL)", "")
    DTEAM = dict(ATL=1980, BUF=1980, CAR=1995, CHI=1980, CIN=1980, CLE=1980, DAL=1980, DEN=1980, DET=1980, GNB=1980, HOU=2002, IND=1984, JAX=1995, KAN=1980, MIA=1980, MIN=1980,
                 NWE=1980, NOR=1980, NYG=1980, NYJ=1980, PHI=1980, PIT=1980, SEA=1980, SFO=1980, TAM=1980, WAS=1980, BAL=1996)
    DN = dict(GNB="GB", KAN="KC", NWE="NE", NOR="NO", SFO="SF", TAM="TB")
    DE = [(1980, None, "since 1980", 3), (1980, 1989, "in the 1980s", 2), (1990, 1999, "in the 1990s", 2), (2000, 2009, "in the 2000s", 3), (2010, 2019, "in the 2010s", 3), (2020, None, f"in the 2020s, up to {int(draft.season.max())}", 3)]
    r1 = draft[draft["round"] == 1]
    for a, b, words, wt in DE:
        nfl.add("draft_top", f"Name a No. 1 pick in the NFL draft {words}", cut(draft[draft.pick == 1], a, b), PK, DT, weight=wt)
        nfl.add("draft_top", f"Name a top-five pick in the NFL draft {words}", cut(draft[draft.pick <= 5], a, b), PK, DT, weight=wt)
        for p, nm in dict(QB="quarterback", RB="running back", WR="wide receiver", TE="tight end").items():
            nfl.add("draft_position", f"Name a {nm} picked in the first round of the NFL draft {words}", cut(r1[r1.position == p], a, b), PK, DT, weight=wt)
        for c in draft.college.value_counts().head(40).index:
            nfl.add("draft_college", f"Name a first-round NFL draft pick from {SCH(c)} {words}", cut(r1[r1.college == c], a, b), PK, DT)
        for c, start in DTEAM.items():
            nm = TEAM[DN.get(c, c)]
            if start > a:
                if a != 1980 or b:
                    continue
            s = max(a, start)
            nfl.add("draft_team", f"Name a first-round pick of {'the ' if c != 'WAS' else ''}{nm} {'since ' + str(s) if a == 1980 and not b else words}", cut(r1[r1.team == c], s, b), PK, DT, team=nm)

    # ---------------------------------------------------------------- Quarterbacks, coaches and teams
    done = games[games.home_score.notna()]
    side = lambda a, b: done[["game_id", "season", "week", "game_type", f"{a}_team", f"{b}_team", f"{a}_qb_id", f"{b}_qb_id", f"{a}_qb_name", f"{b}_qb_name", f"{a}_coach", f"{b}_coach", f"{a}_score", f"{b}_score"]].set_axis(
        ["game_id", "season", "week", "kind", "club", "opp", "qb", "oqb", "qbn", "oqbn", "coach", "ocoach", "pts", "opts"], axis=1)
    T = pd.concat([side("home", "away"), side("away", "home")], ignore_index=True).sort_values(["season", "week"])
    assert not T[["qb", "coach"]].isna().any().any() and T.qb.isin(names).all()
    # Two men called Jim Mora have coached. The father's last job was with the Colts.
    for c in ("coach", "ocoach"):
        T[c] = [("Jim Mora Sr." if t == "IND" else "Jim Mora Jr.") if n == "Jim Mora" else n for n, t in zip(T[c], T.club if c == "coach" else T.opp)]
    last = {c: n for c, n in TEAM.items()}
    FR = {"STL": "LA", "SD": "LAC", "OAK": "LV"}
    OLD = {"LA": ["St. Louis Rams", "LA Rams", "LA"], "LAC": ["San Diego Chargers", "LA Chargers", "LA"], "LV": ["Oakland Raiders"], "WAS": ["Washington", "Washington Redskins", "Washington Football Team", "Redskins"], "SF": ["Niners", "San Fran"], "NE": ["Pats"], "TB": ["Bucs", "Tampa"], "JAX": ["Jags"], "PHI": ["Philly"], "ARI": ["Cards"], "MIN": ["Vikes"], "MIA": ["Fins"]}
    T["won"], T["fr"], T["ofr"] = T.pts > T.opts, T.club.replace(FR), T.opp.replace(FR)
    big = T[T.kind != "REG"].groupby("fr").size()
    for c in sorted(T.fr.unique()):
        nm = "Washington Commanders" if c == "WAS" else TEAM[c]
        nfl.entity(f"t:{c}", nm, OLD.get(c, []) + [nm.rsplit(" ", 1)[0]], int(big.get(c, 0)))
    spell = T.groupby("coach").agg(n=("game_id", "size"), y=("season", "max"), p=("kind", lambda k: (k != "REG").sum()))
    for c, x in spell.iterrows():
        nfl.entity(f"c:{c}", c, ["Jim Mora"] if c.startswith("Jim Mora") else [], (x.n + 6 * x.p) * (1 - (2026 - x.y) / 40))
    who = lambda c: "Washington" if c == "WAS" else f"the {TEAM[c]}"
    nick = lambda c: "Washington" if c == "WAS" else "the " + TEAM[c].rsplit(" ", 1)[1]
    span = lambda a, b: f"{a}" if a == b else f"{a} to {b}"
    C, QB = T.assign(pid="c:" + T.coach), T.assign(pid=T.qb)
    QT, CT = "Starting quarterbacks only. Regular season or playoffs.", "Interim coaches count."
    TT = "A moved or renamed team counts as one team."
    since = lambda c: f"since {YEARS[c][0]}" if c in ("LA", "LAC", "LV") else f"from 1999 to {YEARS[c][1]}" if c in YEARS else "since 1999"
    DEC = [(2020, None, "in the 2020s"), (2010, 2019, "in the 2010s"), (2000, 2009, "in the 2000s")]
    at = lambda r: f"{TEAM[r.club]}, {r.season}"
    v_ = lambda r: f"{TEAM[r.club]} beat {TEAM[r.opp]}, {'Week ' + str(r.week) if r.kind == 'REG' else ROUND[r.kind]}, {r.season}"
    for c in TEAM:
        q, k = QB[QB.club == c], C[C.club == c]
        nfl.add("qb_team", f"Name a quarterback who has started a game for {who(c)} {since(c)}", q, at, QT, team=TEAM[c], weight=2, unit="starts")
        nfl.add("coach_team", f"Name a head coach of {who(c)} {since(c)}", k, at, CT, team=TEAM[c], weight=2, unit="games")
        for a, b, words in DEC:
            f, l = YEARS.get(c, (1999, None))
            if (f > a and c not in FR) or (l or 9999) < (b or 9999):  # another name for part of the decade
                continue
            nfl.add("qb_team", f"Name a quarterback who started a game for {who(c)} {words}", cut(q, a, b), at, QT, team=TEAM[c], unit="starts")
    for c in sorted(T.fr.unique()):
        nfl.add("qb_beat", f"Name a quarterback who has beaten {who(c)} in the playoffs since the 1999 season", QB[(QB.ofr == c) & QB.won & (QB.kind != "REG")], v_, "Starting quarterbacks only. A moved or renamed team counts as one team.", team=TEAM[c])
        nfl.add("coach_beat", f"Name a head coach who has beaten {who(c)} in the playoffs since the 1999 season", C[(C.ofr == c) & C.won & (C.kind != "REG")], v_, "A moved or renamed team counts as one team.", team=TEAM[c])
        nfl.add("which_team_beat", f"Name a team that has knocked {who(c)} out of the playoffs since the 1999 season", T[(T.ofr == c) & T.won & (T.kind != "REG")].assign(pid=lambda d: "t:" + d.fr), v_, TT, team=TEAM[c], noun="team")
    stars = QB.groupby("pid").size().sort_values(ascending=False)
    for q in stars.index[:70]:
        mine, nm = QB[QB.pid == q], names[q]
        nfl.add("which_team", f"Name a team {nm} has started for at quarterback since 1999", mine.assign(pid="t:" + mine.fr), lambda r: f"{r.season}" + (f", as the {TEAM[r.club]}" if r.club in FR else ""), TT, noun="team", mix=.3, unit="starts", weight=2)
        lost = T[(T.oqb == q) & T.won]
        nfl.add("qb_beat", f"Name a quarterback who has beaten {nm} since 1999", lost.assign(pid=lost.qb), v_, QT, team=nm, unit="wins")
        nfl.add("which_team_beat", f"Name a team that has beaten {nm} in the playoffs since the 1999 season", lost[lost.kind != "REG"].assign(pid=lambda d: "t:" + d.fr), v_, "He was the starting quarterback of the losing team. ".replace("He was", f"{nm} was") + TT, team=nm, noun="team", weight=2)
    for q in stars.index[70:]:
        mine = QB[QB.pid == q]
        nfl.add("which_team", f"Name a team {names[q]} has started for at quarterback since 1999", mine.assign(pid="t:" + mine.fr), lambda r: f"{r.season}" + (f", as the {TEAM[r.club]}" if r.club in FR else ""), TT, noun="team", mix=.3, unit="starts")
    for c in spell.sort_values("n", ascending=False).index[:40]:
        lost = T[(T.ocoach == c) & T.won & (T.kind != "REG")]
        nfl.add("coach_beat", f"Name a head coach who has beaten {c} in the playoffs since the 1999 season", lost.assign(pid="c:" + lost.coach), v_, "Playoff games only.", team=c)
        nfl.add("qb_beat", f"Name a quarterback who has beaten {c} in the playoffs since the 1999 season", lost.assign(pid=lost.qb), v_, f"Starting quarterbacks against a team coached by {c}.", team=c)
        mine = QB[QB.coach == c]
        nfl.add("qb_playoff", f"Name a quarterback who has started a game for {c} since 1999", mine, at, QT + f" {c} was the head coach.", team=c, unit="starts")
    nq, nc = QB.groupby("pid").fr.nunique(), C.groupby("pid").fr.nunique()
    allof = lambda D, kind: {p: ", ".join(dict.fromkeys(TEAM[c] for c in g.club)) for p, g in D.groupby("pid")}
    qclubs, cclubs = allof(QB, 0), allof(C, 0)
    for v in (3, 4, 5, 6):
        nfl.add("qb_teams", f"Name a quarterback who has started games for {v}+ teams since 1999", QB[QB.pid.isin(nq[nq >= v].index)], lambda r: qclubs[r.pid], QT + " A moved team counts as one team.", weight=3, unit="")
    for v in (2, 3):
        nfl.add("coach_teams", f"Name someone who has been head coach of {v}+ NFL teams since 1999", C[C.pid.isin(nc[nc >= v].index)], lambda r: cclubs[r.pid], CT + " A moved team counts as one team.", weight=3, unit="")
    QP = [(1999, None, "since the 1999 season"), *((a, b, w + f" ({a} to {b or 2025} seasons)") for a, b, w in DEC)]
    first = set(draft[draft["round"] == 1].pid)
    for a, b, words in QP:
        for D_, noun_, tm, tip in ((QB, "quarterback", "qb_playoff", "Starting quarterbacks only."), (C, "head coach", "coach_playoff", CT)):
            X = cut(D_[D_.kind != "REG"], a, b)
            did = "started" if tm == "qb_playoff" else "coached"
            nfl.add(tm, f"Name a {noun_} who has {did} a playoff game {words}", X, at, tip, weight=3, unit="games")
            nfl.add(tm, f"Name a {noun_} who has won a playoff game {words}", X[X.won], v_, tip, weight=3, unit="wins")
            nfl.add(tm, f"Name a {noun_} who lost a playoff game {words}", X[~X.won], lambda r: f"{TEAM[r.club]} lost to {TEAM[r.opp]}, {r.season}", tip, weight=1, unit="losses")
            nfl.add("superbowl", f"Name a {noun_} who has {did} {'in ' if did == 'coached' else ''}a Super Bowl {words}", X[X.kind == "SB"], at, tip, weight=3)
            nfl.add("superbowl", f"Name a {noun_} who has won a Super Bowl {words}", X[(X.kind == "SB") & X.won], v_, tip, weight=3)
            nfl.add("superbowl", f"Name a {noun_} who has lost a Super Bowl {words}", X[(X.kind == "SB") & ~X.won], lambda r: f"{TEAM[r.club]} lost to {TEAM[r.opp]}, {r.season}", tip, weight=2)
        for k, w2 in (("SB", "a Super Bowl"), ("CON", "a conference championship game")):
            X = cut(T[T.kind == k], a, b).assign(pid=lambda d: "t:" + d.fr)
            nfl.add("which_team_won", f"Name a team that has played in {w2} {words}", X, lambda r: f"{r.season} season", TT, noun="team", mix=.4, weight=3)
            nfl.add("which_team_won", f"Name a team that has won {w2} {words}", X[X.won], lambda r: f"{r.season} season", TT, noun="team", mix=.4, weight=3)
            nfl.add("which_team_won", f"Name a team that has lost {w2} {words}", X[~X.won], lambda r: f"{r.season} season", TT, noun="team", mix=.4, weight=2)
        X = cut(QB[(QB.kind != "REG") & ~QB.pid.isin(first)], a, b)
        nfl.add("qb_not_first", f"Name a quarterback who won a playoff game without being a first-round pick {words}", X[X.won], v_, "Starting quarterbacks only.", weight=2, unit="wins")
        nfl.add("coach_era", f"Name someone who {'has been' if a == 1999 else 'was'} an NFL head coach {words}", cut(C, a, b), at, CT, weight=3, unit="games")
    pairs = [(a, b) for a in TEAM for b in TEAM if a < b and a not in FR and b not in FR and FR.get(a, a) != FR.get(b, b)]
    clubs_q = QB.groupby("club").pid.agg(set)
    for a, b in pairs:
        both = clubs_q[a] & clubs_q[b]
        nfl.add("qb_both", f"Name a quarterback who has started for both {nick(a)} and {nick(b)} since 1999", QB[QB.pid.isin(both) & QB.club.isin([a, b])], lambda r: qclubs[r.pid], QT, team=TEAM[a], unit="")
    # What a player did for a team, without the numbers
    al = allg
    did_for = lambda r: f"{TEAM[r.club]}, {int(r.season)}"
    ACT = [("scored a touchdown", al.td >= 1), ("caught a pass", al.receptions >= 1), ("thrown a touchdown pass", al.passing_tds >= 1), ("made an interception", al.def_interceptions >= 1)]
    AT_ = BOTH
    for text, m in ACT:
        X = al[m]
        sets = X.groupby("club").pid.agg(set)
        for a, b in pairs:
            both = sets.get(a, set()) & sets.get(b, set())
            if len(both) >= MIN:
                nfl.add("team_both", f"Name a player who has {text} for both {nick(a)} and {nick(b)} since 2001", X[X.pid.isin(both) & X.club.isin([a, b])], did_for, AT_, team=TEAM[a], unit="games")
        for c in TEAM:
            if c in YEARS:
                continue
            for a, b, words, wt in ERAS:
                if text == "scored a touchdown" or a in (2010, 2020):
                    nfl.add("team_td", f"Name a player who {text.replace('thrown', 'threw') if a != 2001 or b else 'has ' + text} for {who(c)} {words}", cut(X[X.club == c], a, b), did_for, AT_, team=TEAM[c], weight=2 if text == "scored a touchdown" and not b else 1, unit="games")
        n = X.groupby("pid").team.nunique()
        for v in (4, 5, 6, 7):
            nfl.add("team_many", f"Name a player who has {text} for {v}+ teams since 2001", X[X.pid.isin(n[n >= v].index)], lambda r: f"last for {TEAM[r.club]}, {int(r.season)}", AT_ + " A moved team counts as one team.", weight=2, order="season", unit="games")
    # Teammates: caught a pass in a game this quarterback started for the same team
    MQ = "{} must have been the starting quarterback that day."
    got = al[al.receptions >= 1].merge(T[T.season >= 2001].assign(team=lambda d: d.fr)[["game_id", "team", "qb", "coach"]], on=["game_id", "team"])
    assert len(got) == (al.receptions >= 1).sum()
    for i, q in enumerate(stars.index[:100]):
        X = got[(got.qb == q) & (got.pid != q)]
        nfl.add("mate", f"Name a player who has caught a pass on a {names[q]} team since 2001", X, did_for, MQ.format(names[q]), team=names[q], weight=2, unit="games")
        for a, b, words, wt in ERAS[1:]:
            if i < 40 and len(X) and (X.season.min() < a or X.season.max() > (b or 9999)):
                nfl.add("mate_era", f"Name a player who caught a pass on a {names[q]} team {words}", cut(X, a, b), did_for, MQ.format(names[q]), team=names[q], unit="games")
    scored = al[al.td >= 1].merge(T.assign(team=T.fr)[["game_id", "team", "coach"]], on=["game_id", "team"])
    for c in spell.sort_values("n", ascending=False).index[:45]:
        nfl.add("coach_td", f"Name a player who has scored a touchdown for a {c} team since 2001", scored[scored.coach == c], did_for, f"{c} must have been the head coach that day. " + TDT, team=c, unit="games")
    # Names
    X = al[al.td >= 1].join(first_last(nfl.names), on="pid")
    for col, text in (("last", "with the surname {}"), ("ini", "with the initials {}")):
        pool = X.groupby(col).pid.nunique()
        for v in pool[(pool >= 5) & (pool <= 60)].sort_values(ascending=False).index[:45 if col == "last" else 60]:
            nm = v if col == "last" else f"{v[0]}.{v[1]}."
            nfl.add("surname_is" if col == "last" else "initials", f"Name an NFL player {text.format(nm)} who has scored a touchdown since 2001", X[(X[col] == v) | (X.ini2 == v)], did_for, TDT + " Type the full name.", unit="games")
    X = QB.join(first_last(nfl.names), on="pid")
    pool = X.groupby("first").pid.nunique()
    for v in pool[pool >= 5].index:
        nfl.add("first_name", f"Name an NFL starting quarterback called {v} since 1999", X[X["first"] == v], at, "Must have started a game. Type the full name.", weight=2, unit="starts")
    # Draft: the wider picture
    dr = draft.copy()
    dr["school"] = [college(nfl, c, 0) if isinstance(c, str) else None for c in dr.college]
    for u, n in dr[dr["round"] == 1].school.value_counts().items():
        nfl.fame[u] = int(n)
    DF = {**{c: DN.get(c, c) for c in DTEAM}, "RAM": "LA", "RAI": "LV", "SDG": "LAC", "PHO": "ARI", "CRD": "ARI", "ARI": "ARI", "OTI": "TEN", "TEN": "TEN", "OAK": "LV", "STL": "LA", "LAR": "LA", "LVR": "LV", "LAC": "LAC", "SD": "LAC", "BOS": "NE", "CLT": "IND", "RAV": "BAL", "HTX": "HOU"}
    dr["fr"] = dr.team.map(DF)
    # Houston before 1997 was the Oilers, now Tennessee.
    dr.loc[(dr.team == "HOU") & (dr.season < 2002), "fr"] = "TEN"
    # Before their moves, St. Louis meant the Cardinals and Baltimore meant the Colts.
    dr.loc[(dr.team == "STL") & (dr.season < 1988), "fr"] = "ARI"
    dr.loc[(dr.team == "BAL") & (dr.season < 1984), "fr"] = "IND"
    assert dr.fr.notna().all(), dr[dr.fr.isna()].team.unique()
    late = dr[dr["round"] > 1]
    for a, b, words, wt in DE:
        X = cut(dr, a, b)
        f1 = X[X["round"] == 1]
        nfl.add("which_college", f"Name a college that had a No. 1 pick in the NFL draft {words}", X[X.pick == 1].assign(pid=lambda d: d.school), lambda r: f"{r.pfr_player_name}, {r.season}", "" + DT, noun="college", weight=wt)
        nfl.add("which_college", f"Name a college that had a top-five pick in the NFL draft {words}", X[X.pick <= 5].assign(pid=lambda d: d.school), lambda r: f"{r.pfr_player_name}, {r.season}", "" + DT, noun="college", weight=wt)
        nfl.add("which_team_draft", f"Name a team that had a No. 1 pick in the NFL draft {words}", X[X.pick == 1].assign(pid=lambda d: "t:" + d.fr), lambda r: f"{r.pfr_player_name}, {r.season}", TT + " " + DT, noun="team", mix=.3, weight=wt)
        for p, nm in dict(QB="quarterback", RB="running back", WR="wide receiver", TE="tight end").items():
            Y = f1[f1.position == p]
            nfl.add("which_college", f"Name a college that had a {nm} drafted in the first round of the NFL draft {words}", Y.assign(pid=Y.school), lambda r: f"{r.pfr_player_name}, {r.season}", "" + DT, noun="college", weight=wt)
            nfl.add("which_team_draft", f"Name a team that drafted a {nm} in the first round of the NFL draft {words}", Y.assign(pid="t:" + Y.fr), lambda r: f"{r.pfr_player_name}, {r.season}", TT + " " + DT, noun="team", mix=.3, weight=wt)
        H = X[X.hof == True]
        nfl.add("draft_hof", f"Name a Pro Football Hall of Famer who was drafted {words}", H, PK, DT, weight=wt)
        nfl.add("draft_hof", f"Name a Pro Football Hall of Famer who was drafted after the first round {words}", H[H["round"] > 1], PK, DT, weight=wt)
    cur = dr[dr.fr.isin(TEAM)]
    for c in sorted(cur.fr.unique()):
        s0 = {"BAL": 1996, "CAR": 1995, "JAX": 1995, "HOU": 2002, "CLE": 1980}.get(c, 1980)
        X = cur[(cur.fr == c) & (cur.season >= s0)]
        note = " Drafts by the same team in an earlier city or under an earlier name count." if c in ("LA", "LAC", "LV", "ARI", "TEN", "IND") else ""
        nfl.add("draft_qb", f"Name a quarterback drafted by {who(c)} since {s0}", X[X.position == "QB"], PK, DT + note, team=TEAM[c], weight=2)
        nfl.add("which_college_team", f"Name a college {who(c)} have drafted from in the first round since {s0}", X[X["round"] == 1].assign(pid=lambda d: d.school), lambda r: f"{r.pfr_player_name}, {r.season}", "" + DT + note, team=TEAM[c], noun="college")
    nfl.save()


# ============================================================================ NBA
def build_nba():
    b = pd.concat([pd.read_csv(f, low_memory=False) for f in sorted(glob.glob(str(D / "nba" / "player_box_*.csv")))], ignore_index=True)
    STATS_ = ["points", "rebounds", "assists", "steals", "blocks", "three_point_field_goals_made"]
    b = b[b.season >= 1997]
    real = b.groupby("team_id").game_id.nunique().loc[lambda s: s > 150].index
    b = b[b.team_id.isin(real) & b.opponent_team_id.isin(real)].copy()
    # Some box score rows have no player and no stats. The play-by-play of the same game names the player, so
    # rebuild the row from it. The score check below proves the result.
    known = b.dropna(subset=["athlete_id"]).drop_duplicates("athlete_id", keep="last").set_index("athlete_id").athlete_display_name
    # Seasons 1996-97 to 2020-21: whole games the box scores lack or get wrong come from fill_nba.py.
    fill = pd.read_csv(D / "nba" / "nba_fill.csv")
    have = set(zip(fill.game_id, fill.athlete_id))
    extra = [(g, p) in have for g, p in zip(b.game_id, b.athlete_id)]
    b.loc[b.game_id.isin(fill.game_id), STATS_] = 0  # players the play-by-play never names keep their appearance only
    right = fill.drop_duplicates(["game_id", "team_id"]).set_index(["game_id", "team_id"]).team_score  # the league's own score
    b["team_score"] = [right.get((g, t), x) for g, t, x in zip(b.game_id, b.team_id, b.team_score)]
    b = pd.concat([b[~pd.Series(extra, index=b.index)], fill], ignore_index=True)
    for y in b[b.athlete_id.isna() & (b.season >= 2022)].season.unique():
        pbp = pd.read_csv(D / "nba" / f"play_by_play_{y}.csv", low_memory=False)
        for i, row in b[b.athlete_id.isna() & (b.season == y)].iterrows():
            g = pbp[pbp.game_id == row.game_id]
            box = b[(b.game_id == row.game_id) & (b.team_id == row.team_id) & b.athlete_id.notna()]
            who = set(g[(g.team_id == row.team_id) & g.athlete_id_1.notna()].athlete_id_1) - set(b[b.game_id == row.game_id].athlete_id)
            who = {p for p in who if p in known.index}
            if not who:  # never on the court
                continue
            assert len(who) == 1, (row.game_id, who)
            p = who.pop()
            me = g[g.athlete_id_1 == p]
            made = me[me.scoring_play.astype(str).str.lower().isin(["true", "1", "1.0"])]
            got = dict(athlete_id=p, athlete_display_name=known[p], did_not_play=0, points=made.score_value.sum(), three_point_field_goals_made=(made.score_value == 3).sum(),
                       rebounds=me.type_text.str.contains("Rebound").sum(), assists=(g.assist_player_id == p).sum(), steals=(g.steal_player_id == p).sum(), blocks=(g.block_player_id == p).sum(),
                       minutes=max(1, 240 - box.minutes.sum()))
            for k, v in got.items():
                b.loc[i, k] = v
    b = b[b.athlete_id.notna()].copy()
    # The NBA Cup final is not a regular season game. The schedule marks it.
    sch = pd.concat([pd.read_csv(f) for f in glob.glob(str(D / "nba" / "nba_schedule_*.csv"))])
    cup = set(sch[sch.notes_headline.fillna("").str.fullmatch(r"NBA (Cup|In-Season Tournament) Championship")].game_id)
    assert len(cup) == 4, cup
    b = b[~b.game_id.isin(cup)]
    b["team_display_name"] = b.team_display_name.replace({"Los Angeles Clippers": "LA Clippers"}).str.replace(r"^NO/Oklahoma City\s+Hornets$", "New Orleans Hornets", regex=True)
    c = b.groupby(["season", "season_type", "game_id", "team_id"]).agg(p=("points", "sum"), t=("team_score", "first")).reset_index()
    c = c[c.season_type.isin([2, 3])]
    GAMES = {1999: 725, 2012: 990, 2013: 1229, 2020: 1059, 2021: 1080, 2027: 477} | {y: 1189 for y in (1997, 1998, 2000, 2001, 2002, 2003, 2004)}
    n = c.groupby(["season", "season_type"]).game_id.nunique()
    for y in range(1997, 2028):
        assert n[y, 2] == GAMES.get(y, 1230) or (y == 2027 and n[y, 2] >= 477), (y, n[y, 2])
    off = c[c.p != c.t]
    print("NBA games from 1996-97:", int(n.sum()), "| team totals that differ from the players' points:", len(off), "| playoff games by year:", {y: int(n[y, 3]) for y in range(1997, 2027)})
    assert len(off) == 0, off
    b["pid"] = b.athlete_id.astype(int)
    names = b.drop_duplicates("pid", keep="last").set_index("pid").athlete_display_name.to_dict()
    # The source has two IDs for each of these players.
    for n in ("Daryl Macon", "Isaiah Canaan", "Trevon Scott", "Wayne Selden", "Corey Brewer", "Greg Monroe", "Henry Ellenson", "John Jenkins", "Ken Johnson", "Mitchell Creek", "Ray Spalding", "Tahjere McCall"):
        ids = [p for p, x in names.items() if x == n]
        b.loc[b.pid.isin(ids), "pid"] = ids[0]
        for p in ids[1:]:
            del names[p]
    b["pra"] = 0
    t = b.groupby("pid").agg(p=("points", "sum"), s=("season", "max"))
    fame = (np.log1p(t.p + 1.5 * b[b.season_type == 3].groupby("pid").points.sum().reindex(t.index).fillna(0)) * (1 - (2027 - t.s).clip(0, 30) / 90)).to_dict()
    nba = Bank("nba", names, fame, shift=1)
    Y = lambda y: f"{y - 1}-{str(y)[2:]}"
    # Day numbers count from 1 January 1970.
    b["day"] = pd.to_datetime(b.game_date, unit="D")
    dt = lambda r: f"{r.day.day} {r.day:%b %Y}"
    P = b[(b.season_type == 3) & b.season.between(1997, 2026)].copy()
    R = b[(b.season_type == 2) & b.season.between(1997, 2027)].copy()
    last = P.sort_values("day").groupby("season").tail(1)[["season", "game_id"]]
    fin = {}
    for y, g in last.itertuples(index=False):
        fin[y] = set(P[P.game_id == g].team_id)
    F = P[[tm in fin[y] and op in fin[y] for tm, op, y in zip(P.team_id, P.opponent_team_id, P.season)]].copy()
    sides = F.drop_duplicates(["game_id", "team_id"]).merge(F.drop_duplicates(["game_id", "team_id"])[["game_id", "team_id", "team_score"]], left_on=["game_id", "opponent_team_id"], right_on=["game_id", "team_id"])
    wins = sides[sides.team_score_x > sides.team_score_y].groupby(["season", "team_id_x"]).size()
    champ = {y: g.idxmax()[1] for y, g in wins.groupby(level=0)}
    print("NBA champions derived:", {Y(y): P[P.team_id == c].team_abbreviation.iloc[0] for y, c in champ.items()}, "wins", {y: int(g.max()) for y, g in wins.groupby(level=0)})
    PTIP, BTIP = "Play-in games do not count.", "Regular season or playoffs. Play-in games and NBA Cup finals do not count."
    NOTE = " A renamed or moved team counts only under the name it had then."
    MOVED = {"New Jersey Nets", "Brooklyn Nets", "Charlotte Hornets", "Charlotte Bobcats", "New Orleans Hornets", "New Orleans Pelicans", "Seattle SuperSonics", "Oklahoma City Thunder", "Memphis Grizzlies", "Vancouver Grizzlies", "Washington Bullets", "Washington Wizards"}
    note = lambda *t: NOTE if MOVED & set(t) else ""
    PE = [(1997, 2026, "since 1996-97", 3), (2021, 2026, "in the 2020s (2020-21 to 2025-26)", 3), (2011, 2020, "in the 2010s (2010-11 to 2019-20)", 3), (2001, 2010, "in the 2000s (2000-01 to 2009-10)", 3), (1997, 2000, "in the late 1990s (1996-97 to 1999-00)", 2)]
    RE = [(a, 2027 if z == 2026 else z, t.replace("2025-26", "2026-27"), k) for a, z, t, k in PE]
    code = b.drop_duplicates(["team_id", "season"], keep="last").set_index(["team_id", "season"]).team_abbreviation
    for df in (P, R, F):
        df["opp"] = [code[t, y] for t, y in zip(df.opponent_team_id, df.season)]
    # Only feats a fan would talk about, in short words. True: asked for each decade too.
    ALL = pd.concat([P, R])
    GAME = [("points", "scored {}+ points", "points", [50, 40, 60, 70], True), ("rebounds", "grabbed {}+ rebounds", "rebounds", [25, 20], True), ("assists", "had {}+ assists", "assists", [20, 15], True),
            ("three_point_field_goals_made", "made {}+ threes", "threes", [10, 9], True), ("blocks", "had {}+ blocks", "blocks", [10], False), ("steals", "had {}+ steals", "steals", [9], False)]
    PLAYOFF = [("points", "scored {}+ points", "points", [50, 40], True), ("rebounds", "grabbed {}+ rebounds", "rebounds", [20], True), ("assists", "had {}+ assists", "assists", [15], True), ("three_point_field_goals_made", "made {}+ threes", "threes", [8], True)]
    FINALS = [("points", "scored {}+ points", "points", [40, 30], True), ("rebounds", "grabbed {}+ rebounds", "rebounds", [15], False), ("assists", "had {}+ assists", "assists", [10], False)]
    line = lambda c, u: lambda r: f"{num(r[c])} {u} v {r.opp}, {dt(r)}"
    for tag, df, where, tip, spans, rows_ in (("game_", ALL, "an NBA game", BTIP, RE, GAME), ("playoff_", P, "an NBA playoff game", PTIP, PE, PLAYOFF), ("finals_", F, "an NBA Finals game", "", PE, FINALS)):
        for col, text, unit, marks, decades in rows_:
            for v in marks:
                for a, z, words, wt in spans if decades else spans[:1]:
                    nba.add(tag + col, f"Name a player who {text.format(v)} in {where} {words}", cut(df[df[col] >= v], a, z), line(col, unit), tip, weight=wt, order=col)
    for tm, g in ALL.groupby("team_display_name"):
        for col, text, unit, v in (("points", "scored 40+ points", "points", 40), ("points", "scored 50+ points", "points", 50), ("rebounds", "grabbed 20+ rebounds", "rebounds", 20)):
            nba.add("team_game", f"Name a player who {text} in a game for the {tm} since 1996-97", g[g[col] >= v], line(col, unit), BTIP + note(tm), team=tm, order=col)
    line3 = lambda r: f"{num(r.points)} points, {num(r.rebounds)} rebounds, {num(r.assists)} assists v {r.opp}, {dt(r)}"
    for tag, df, where, tip, spans in (("combined", ALL, "an NBA game", BTIP, RE), ("combined", P, "an NBA playoff game", PTIP, PE), ("combined", F, "an NBA Finals game", "", PE)):
        big = (df[["points", "rebounds", "assists"]] >= 10).all(axis=1)
        for a, z, words, wt in spans:
            nba.add(tag, f"Name a player who had a triple-double in {where} {words}", cut(df[big], a, z), line3, "10+ points, rebounds and assists. " + tip, weight=wt, order="points")
            nba.add(tag, f"Name a player who had a 40-point triple-double in {where} {words}", cut(df[big & (df.points >= 40)], a, z), line3, tip, weight=wt, order="points")
            nba.add(tag, f"Name a player who had 20+ points and 20+ rebounds in {where} {words}", cut(df[(df.points >= 20) & (df.rebounds >= 20)], a, z), line3, tip, weight=wt, order="points")
    five = ALL[(ALL[["points", "rebounds", "assists", "steals", "blocks"]] >= 5).all(axis=1)]
    nba.add("combined", "Name a player who had a 5x5 game since 1996-97", five, lambda r: f"{num(r.points)} points, {num(r.rebounds)} rebounds, {num(r.assists)} assists, {num(r.steals)} steals, {num(r.blocks)} blocks v {r.opp}, {dt(r)}", "5+ points, rebounds, assists, steals and blocks in one NBA game. " + BTIP, weight=3, order="points")
    # "Played" needs a recorded appearance: minutes, or for rows the source leaves unclear, a mention in the play-by-play.
    seen = pd.read_csv(D / "nba" / "nba_seen.csv")
    shown = set(seen[seen.played == 1][["game_id", "athlete_id"]].itertuples(index=False, name=None))
    doubt = b[b.minutes.isna() & (b.did_not_play == 0) & (b.season > 2021)]
    for y in doubt.season.unique():
        g = pd.read_csv(D / "nba" / f"play_by_play_{y}.csv", low_memory=False)
        for c_ in ("athlete_id_1", "assist_player_id", "steal_player_id", "block_player_id"):
            shown |= set(g.loc[g.game_id.isin(doubt.game_id) & g[c_].notna(), ["game_id", c_]].itertuples(index=False, name=None))
    for df in (P, R):
        df["on"] = df.minutes.notna() | pd.Series([(g, p) in shown for g, p in zip(df.game_id, df.athlete_id)], index=df.index)


    def played(template, text, keep, proof, tip, team=None, weight=1):
        nba.add(template, text, P[P.on & keep(P)].sort_values("day"), proof, tip, team=team, weight=weight, unit="games")


    TIP = "Must have got on the court."
    pp = lambda r: f"{r.team_display_name}, {int(r.season)} playoffs"
    for tm in sorted(P.team_display_name.unique()):
        for a, z, words, wt in PE:
            played("played_team", f"Name a player who played for the {tm} in the playoffs {words}", lambda d: (d.team_display_name == tm) & d.season.between(a, z), pp, TIP + note(tm), team=tm)
    isfin = lambda d: pd.Series([tm in fin[y] and op in fin[y] for tm, op, y in zip(d.team_id, d.opponent_team_id, d.season)], index=d.index, dtype=bool)
    iswin = lambda d: isfin(d) & pd.Series([champ[y] == tm for tm, y in zip(d.team_id, d.season)], index=d.index, dtype=bool)
    fp = lambda r: f"{r.team_display_name}, {int(r.season)} Finals"
    for a, z, words, wt in PE:
        played("finals", f"Name a player who played in the NBA Finals {words}", lambda d: isfin(d) & d.season.between(a, z), fp, TIP, weight=wt)
        played("finals", f"Name a player who won an NBA title {words}", lambda d: iswin(d) & d.season.between(a, z), fp, "Must have played in the Finals series.", weight=wt)
    gp = R[R.minutes > 0].groupby(["pid", "season"]).agg(g=("game_id", "nunique"), points=("points", "sum"), rebounds=("rebounds", "sum"), assists=("assists", "sum")).reset_index()
    gp = gp[gp.g >= 40]
    for c in ("points", "rebounds", "assists"):
        gp[c] = gp[c] / gp.g
    avg = lambda *k: lambda r: ", ".join(f"{r[c]:.1f} {c}" for c in k) + f" a game in {Y(int(r.season))}"
    for text, m, k, decades in (("30+ points", gp.points >= 30, ("points",), False), ("25+ points", gp.points >= 25, ("points",), True), ("10+ assists", gp.assists >= 10, ("assists",), False),
                                ("a double-double", (gp.points >= 10) & ((gp.rebounds >= 10) | (gp.assists >= 10)), ("points", "rebounds", "assists"), True)):
        for a, z, words, wt in RE if decades else RE[:1]:
            nba.add("season_average", f"Name a player who averaged {text} for an NBA season {words}", cut(gp[m], a, z), avg(*k), "Regular season, at least 40 games.", weight=2, order=k[0], unit="seasons")

    # ---------------------------------------------------------------- Teams, team-mates, draft, colleges, birthplaces, names
    A = pd.concat([P[P.on], R[R.on]])[["pid", "season", "season_type", "game_id", "team_id", "opponent_team_id", "team_display_name", "opp", "day", "points"]].sort_values("day")
    A["club"] = A.team_display_name
    assert A.club.nunique() == 36 and (A.club.value_counts() > 800).all(), A.club.value_counts()
    AGE = [(a, 2027 if z == 2026 else z, t.replace("2025-26", "2026-27"), k) for a, z, t, k in PE]
    ATIP = "Regular season or playoffs. Must have got on the court."
    stint = lambda r: f"{r.club}, {Y(int(r.season))}"
    for tm in sorted(A.club.unique()):
        X = A[A.club == tm]
        lo, hi = X.season.min(), X.season.max()
        for a, z, words, wt in AGE:
            if a == 1997 and z == 2027 or (lo <= a and hi >= z):
                nba.add("played_team", f"Name a player who {'has played' if z == 2027 else 'played'} for the {tm} {words if (lo, hi) == (1997, 2027) or a != 1997 or z != 2027 else f'from {Y(lo)} to {Y(hi)}' if hi < 2027 else f'since {Y(lo)}'}", cut(X, a, z), stint, ATIP + note(tm), team=tm, unit="games")
    has = A.groupby("club").pid.agg(set)
    short = lambda t: t if t in MOVED - {"Seattle SuperSonics", "Oklahoma City Thunder"} else "Trail Blazers" if "Blazers" in t else t.rsplit(" ", 1)[1]
    for i, a in enumerate(has.index):
        for z in has.index[i + 1:]:
            both = has[a] & has[z]
            if {a, z} <= MOVED and {a, z} in ({"New Jersey Nets", "Brooklyn Nets"}, {"Charlotte Hornets", "Charlotte Bobcats"}, {"New Orleans Hornets", "New Orleans Pelicans"}, {"Vancouver Grizzlies", "Memphis Grizzlies"}, {"Washington Bullets", "Washington Wizards"}):
                continue
            nba.add("played_both", f"Name a player who has played for both the {short(a)} and the {short(z)} since 1996-97", A[A.pid.isin(both) & A.club.isin([a, z])], stint, ATIP + note(a, z), team=a, unit="games")
    # As answers, a renamed team is one team. Seattle and Oklahoma City stay apart.
    ONE = {"Washington Bullets": "Washington Wizards", "New Jersey Nets": "Brooklyn Nets", "Vancouver Grizzlies": "Memphis Grizzlies", "Charlotte Bobcats": "Charlotte Hornets", "New Orleans Hornets": "New Orleans Pelicans"}
    NICKS = {"Philadelphia 76ers": ["Sixers", "Philly"], "Cleveland Cavaliers": ["Cavs"], "Dallas Mavericks": ["Mavs"], "Minnesota Timberwolves": ["Wolves", "T-Wolves"], "Portland Trail Blazers": ["Blazers", "Portland"], "LA Clippers": ["Los Angeles Clippers", "Clips", "Los Angeles"],
             "Los Angeles Lakers": ["LA Lakers", "LA"], "Oklahoma City Thunder": ["OKC", "OKC Thunder"], "Golden State Warriors": ["GSW", "Dubs"], "Memphis Grizzlies": ["Grizz"], "Seattle SuperSonics": ["Sonics", "Seattle Sonics"], "Brooklyn Nets": ["New Jersey"], "Washington Wizards": ["Wiz"], "Milwaukee Bucks": []}
    A["one"] = A.club.replace(ONE)
    runs = A[A.season_type == 3].groupby("one").game_id.nunique()
    for tm in sorted(A.one.unique()):
        city = tm.rsplit(" ", 1)[0]
        nba.entity(f"t:{tm}", tm, [k for k, v in ONE.items() if v == tm] + NICKS.get(tm, []) + [city], int(runs.get(tm, 0)))
    NT = "A renamed team counts as one team, but Seattle and Oklahoma City are separate."
    fame_ = pd.Series(nba.fame)
    fame_ = fame_[[not str(p).startswith("t:") for p in fame_.index]].astype(float).sort_values(ascending=False)
    nt = A.groupby("pid").one.nunique()
    clubs = {p: ", ".join(dict.fromkeys(g)) for p, g in A.groupby("pid").club}
    early = set(A[A.season == 1997].pid)
    many = [p for p in fame_.index if nt.get(p, 0) >= MIN]
    for p in many[:150]:
        mine = A[A.pid == p]
        nba.add("which_team", f"Name a team {nba.names[p]} has played for" + (" since 1996-97" if p in early else ""), mine.assign(pid="t:" + mine.one), lambda r: Y(int(r.season)) + (f", as the {r.club}" if r.club != r.one else ""), NT, noun="team", mix=.3, unit="games")
    for v in (6, 7, 8, 9, 10):
        X = A[A.pid.isin(nt[nt >= v].index)].drop_duplicates("pid", keep="last")
        nba.add("team_many", f"Name a player who has played for {v}+ NBA teams since 1996-97", X, lambda r: f"{nt[r.pid]} teams, last {r.club}", ATIP + " A renamed team counts as one team, but Seattle and Oklahoma City are separate.", weight=3)
    key = A[["game_id", "team_id", "pid"]]
    MT = "Both must have played in the same game for the same team."
    withs = {}
    for n_, p in enumerate(fame_.index[:110]):
        mine = A.loc[A.pid == p, ["game_id", "team_id"]]
        X = A.merge(mine, on=["game_id", "team_id"])
        X, nm = X[X.pid != p], nba.names[p]
        if n_ < 45:
            withs[p] = X.drop_duplicates("pid").set_index("pid")[["club", "season"]]
        nba.add("mate", f"Name an NBA teammate of {nm}" + (" since 1996-97" if p in early else ""), X, stint, MT, team=nm, weight=2, unit="games together")
        if n_ < 60:
            for a, z, words, wt in AGE[1:4]:
                if X.season.min() < a or X.season.max() > z:
                    nba.add("mate_era", f"Name an NBA teammate of {nm} {words}", cut(X, a, z), stint, MT, team=nm, unit="games together")
    for i, p in enumerate(withs):
        for q in list(withs)[i + 1:]:
            both = withs[p].index.intersection(withs[q].index).difference([p, q])
            if len(both) >= 8:
                say = lambda r, p=p, q=q: "; ".join(f"with {nba.names[x]}, {withs[x].club[r.pid]}, {Y(int(withs[x].season[r.pid]))}" for x in (p, q))
                nba.add("mate_both", f"Name a player who has been a teammate of both {nba.names[p]} and {nba.names[q]} since 1996-97", A[A.pid.isin(both)].drop_duplicates("pid"), say, "They do not have to be teammates at the same time. " + MT, team=nba.names[p])
    # Finals and titles by team, across the years
    F_ = P[P.on & isfin(P)].copy()
    F_["won"], F_["club"] = iswin(F_), F_.team_display_name
    for tm in sorted(F_.club.unique()):
        X = F_[F_.club == tm]
        nba.add("finals_team", f"Name a player who has played for the {tm} in the NBA Finals since 1996-97", X, fp, TIP + note(tm), team=tm, weight=2, unit="games")
        nba.add("title_team", f"Name a player who has won an NBA title with the {tm} since 1996-97", X[X.won], fp, "Must have played in the Finals series." + note(tm), team=tm, weight=2, unit="games")
    for a, z, words, wt in PE:
        nba.add("finals_lost", f"Name a player who lost in the NBA Finals {words}", cut(F_[~F_.won], a, z), fp, TIP, weight=wt, unit="games")
        X = cut(F_, a, z)
        for text, Z in (("played in the NBA Finals", X), ("won the NBA title", X[X.won]), ("lost in the NBA Finals", X[~X.won])):
            nba.add("which_team_won", f"Name a team that has {text} {words}", Z.drop_duplicates(["season", "team_id"]).assign(pid=lambda d: "t:" + d.club.replace(ONE)), lambda r: f"{int(r.season)}", NT, noun="team", mix=.4, weight=3)
    yrs = F_[F_.won].groupby("pid").season.nunique()
    for v in (2, 3, 4):
        nba.add("titles_many", f"Name a player who has won {v}+ NBA titles since 1996-97", F_[F_.won & F_.pid.isin(yrs[yrs >= v].index)].drop_duplicates(["pid", "season"]), fp, "Must have played in the Finals series each time.", weight=3, unit="titles")
    X = F_[F_.won]
    two = X.assign(o=X.club.replace(ONE)).groupby("pid").o.nunique()
    nba.add("titles_many", "Name a player who has won NBA titles with 2+ teams since 1996-97", X[X.pid.isin(two[two >= 2].index)].drop_duplicates(["pid", "season"]), fp, "Must have played in the Finals series each time.", weight=3, unit="titles")
    ff = F_.groupby("pid").season.nunique()
    for v in (3, 4, 5):
        nba.add("titles_many", f"Name a player who has played in {v}+ NBA Finals since 1996-97", F_[F_.pid.isin(ff[ff >= v].index)].drop_duplicates(["pid", "season"]), fp, TIP, weight=3, unit="Finals")
    for p in [p for p in fame_.index if p in set(F_.pid)][:45]:
        mine = F_[F_.pid == p]
        X = F_[[(g, o) in set(zip(mine.game_id, mine.team_id)) for g, o in zip(F_.game_id, F_.opponent_team_id)]] if len(mine) else F_[:0]
        nba.add("finals_versus", f"Name a player who has played against {nba.names[p]} in the NBA Finals since 1996-97", X, fp, "Both played in the same Finals game.", team=nba.names[p], unit="games")
    # Playoff series: the team with more wins went through
    S_ = P.drop_duplicates(["game_id", "team_id"])[["season", "game_id", "team_id", "opponent_team_id", "team_score", "team_display_name"]]
    S_ = S_.merge(S_[["game_id", "team_id", "team_score", "team_display_name"]], left_on=["game_id", "opponent_team_id"], right_on=["game_id", "team_id"], suffixes=("", "_o"))
    ser = S_.assign(w=S_.team_score > S_.team_score_o).groupby(["season", "team_display_name", "team_display_name_o"]).w.agg(["sum", "size"]).reset_index()
    ser["l"] = ser["size"] - ser["sum"]
    ser = ser[ser["sum"] > ser.l]
    assert (ser.groupby("season").size() == 15).all() and ser["sum"].isin([3, 4]).all(), ser.groupby("season").size().to_dict()
    ser["a"], ser["o"] = ser.team_display_name.replace(ONE), ser.team_display_name_o.replace(ONE)
    for tm in sorted(ser.o.unique()):
        X = ser[ser.o == tm]
        nba.add("which_team_beat", f"Name a team that has knocked the {tm} out of the playoffs since 1996-97", X.assign(pid="t:" + X.a), lambda r: f"{int(r.season)}, {int(r['sum'])}-{int(r.l)}", NT, team=tm, noun="team", mix=.5, weight=2)
    # Draft since 2003. A pick is linked to the player's own number by draft year and pick, then checked by name.
    core = pd.read_csv(D / "nba" / "core.csv").sort_values("file_year")
    same = {p: names_[0] for names_ in b.dropna(subset=["athlete_id"]).groupby("athlete_id").pid.unique().items() for p, names_ in [(names_[0], names_[1])]}
    core["pid"] = [same.get(p) for p in core.athlete_id]
    info = core[core.pid.notna()].groupby("pid").agg({c: "last" for c in ("birth_state", "birth_country", "college_id", "draft_year", "draft_selection")})
    dr = pd.read_csv(D / "nba" / "draft.csv")
    dr = dr[dr.athlete_display_name.notna()].copy()
    dr["athlete_display_name"] = [" ".join(html.unescape(n).split()) for n in dr.athlete_display_name]
    dr["team_display_name"] = dr.team_display_name.str.replace(r"^NO/Oklahoma City\s+Hornets$", "New Orleans Hornets", regex=True).replace({"Los Angeles Clippers": "LA Clippers"})
    assert set(dr.team_display_name) <= set(A.club), set(dr.team_display_name) - set(A.club)
    flat = lambda t: re.sub(r"(jr|sr|iii|ii|iv)$", "", re.sub("[^a-z]", "", unicodedata.normalize("NFD", t.lower())))
    slot = {(int(y), int(k)): int(p) for p, y, k in info[info.draft_selection.notna()][["draft_year", "draft_selection"]].itertuples(name=None)}
    byname = {}
    for p, n in nba.names.items():
        byname.setdefault(flat(n), []).append(p)
    pids, odd = [], []
    debut = A.groupby("pid").season.min()
    for r in dr.itertuples():
        nm = r.athlete_display_name
        p = slot.get((r.season, r.overall_pick))
        near = [q for q in byname.get(flat(nm), []) if q in debut.index and debut[q] > r.season - 1]
        if p is not None and flat(nba.names[p]) != flat(nm) and flat(nm)[-4:] != flat(nba.names[p])[-4:]:
            odd.append((r.season, r.overall_pick, nm, nba.names[p]))  # same pick, new name: Enes Kanter is Enes Freedom
        p = p if p is not None else near[0] if len(near) == 1 else nba.entity(f"d{r.season}-{r.overall_pick}", nm)
        if isinstance(p, int) and nba.names[p] != nm and nm not in nba.alias.get(p, []):
            nba.alias.setdefault(p, []).append(nm)
        pids.append(p)
    dr["pid"] = pids
    print("NBA draft picks", len(dr), "| linked to a player", sum(isinstance(p, int) for p in pids), "| played under another name:", odd[:12])
    DRP = lambda r: f"Pick {int(r.overall_pick)}, {int(r.season)}, {r.team_display_name}"
    DRT = "The team is the one that made the pick, even if the player was traded that night."
    DR = [(2003, 2026, "since 2003", 3), (2020, 2026, "in the 2020s, up to 2026", 3), (2010, 2019, "in the 2010s", 3), (2003, 2009, "in the 2000s (2003 to 2009)", 3)]
    dr["season_"], dr["season"] = dr.season, dr.season + 1  # so that the era works like the seasons do
    DRP = lambda r: f"Pick {int(r.overall_pick)}, {int(r.season_)}, {r.team_display_name}"
    for a, z, words, wt in DR:
        X = dr[dr.season_.between(a, z)]
        for v, text in ((1, "No. 1"), (3, "top-three"), (5, "top-five"), (10, "top-10")):
            nba.add("draft_top", f"Name a {text} pick in the NBA draft {words}", X[X.overall_pick <= v], DRP, DRT, weight=wt)
        for tm, g in X.groupby("team_display_name"):
            nba.add("draft_team", f"Name a player drafted by the {tm} {words}", g, DRP, DRT + note(tm), team=tm)
        named = X[X.college_name.notna()]
        for c, g in named.groupby("college_name"):
            nba.add("draft_college", f"Name an NBA draft pick from {c} {words}", g, DRP, DRT)
        for v, text in ((1, "No. 1"), (5, "top-five"), (3, "top-three")):
            Z = named[named.overall_pick <= v]
            nba.add("which_college", f"Name a college that had a {text} pick in the NBA draft {words}", Z.assign(pid=[college(nba, c) for c in Z.college_name]), lambda r: f"{r.athlete_display_name}, {int(r.season_)}", "", noun="college", weight=wt)
        Z = X[X.overall_pick <= 3]
        nba.add("which_team_draft", f"Name a team that had a top-three pick in the NBA draft {words}", Z.assign(pid="t:" + Z.team_display_name.replace(ONE)), lambda r: f"{r.athlete_display_name}, {int(r.season_)}", NT + " Draft-night trades do not count.", noun="team", mix=.3, weight=wt)
    for c, n in dr[dr["round"] == 1].college_name.value_counts().items():
        nba.fame[college(nba, c)] = int(n)
    # Colleges: the last one a player went to. Names come from the draft file.
    school = dr.dropna(subset=["college_id"]).drop_duplicates("college_id").set_index("college_id").college_name
    U = A.join(info, on="pid")
    U["school"] = U.college_id.map(school)
    UT = "If a player went to more than one college, the last one counts. " + ATIP
    nu = U.dropna(subset=["school"]).groupby("school").pid.nunique().sort_values(ascending=False)
    for rank_, c in enumerate(nu.index[:60]):
        X = U[U.school == c]
        nba.add("college", f"Name an NBA player who went to {c} since 1996-97", X, stint, UT, weight=2, unit="games")
        for a, z, words, wt in AGE[1:4] if rank_ < 15 else []:
            nba.add("college", f"Name {an(c)} {c} player who was in the NBA {words}", cut(X, a, z), stint, UT, unit="games")
    top = set(nu.index[:6])
    for (tm, c), X in U[U.school.isin(top)].groupby(["club", "school"]):
        nba.add("college_team", f"Name {an(c)} {c} player who has played for the {tm} since 1996-97", X, stint, UT + note(tm), team=tm, unit="games")
    # Birthplaces: Wikidata's place, in the country it belongs to today, checked against ESPN's.
    wd = pd.read_csv(D / "nba" / "birthplaces.csv", dtype=str).drop_duplicates("id").set_index("id")
    TODAY = {"United States": "United States", "People's Republic of China": "China", "Republic of Ireland": "Ireland", "The Bahamas": "Bahamas", "Türkiye": "Turkey", "USA": "United States", "England": "United Kingdom", "Scotland": "United Kingdom",
             "Kingdom of the Netherlands": "Netherlands", "Bosnia & Herzegovina": "Bosnia and Herzegovina", "West Germany": "Germany", "United States Virgin Islands": "US Virgin Islands", "Virgin Islands": "US Virgin Islands"}
    # Wikidata mistakes a town of the same name abroad for these three, and neither source names a country for the rest.
    KNOWN = {"Matt Carroll": "United States", "Bobby Jackson": "United States", "Kendall Gill": "United States", "Luca Vildoza": "Argentina", "Alex Antetokounmpo": "Greece", "Malcolm Cazalon": "France", **dict.fromkeys(("Andy Panko", "Etan Thomas", "Trey McKinney-Jones", "Trey Johnson", "Mike McDonald", "Stanton Kidd", "Vernon Macklin", "Ryan Robertson"), "United States")}
    STATES = set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split())
    ids, land, place, lost_ = {}, {}, {}, []
    for e, p in same.items():
        ids.setdefault(p, []).append(str(int(e)))
    for p in set(A.pid):
        got = next((wd.loc[e] for e in ids[p] if e in wd.index and isinstance(wd.loc[e].country, str)), None)
        espn = info.birth_country.get(p) or ("USA" if info.birth_state.get(p) in STATES else None)
        c = KNOWN.get(nba.names[p]) or (got.country if got is not None else espn)
        if c == "United States" and espn in ("Puerto Rico", "Virgin Islands"):
            c = espn
        if not isinstance(c, str):
            lost_.append(nba.names[p])
            continue
        land[p], place[p] = TODAY.get(c, c), got.place if got is not None and isinstance(got.place, str) and nba.names[p] not in KNOWN else None
    assert not lost_, f"no birthplace: {lost_}"
    U["land"] = U.pid.map(land)
    born = lambda r: (f"{place[r.pid]}, " if place[r.pid] else "") + f"played for {r.club}, {Y(int(r.season))}"
    BT = "Where they were born, in today's countries, not who they play for. " + ATIP
    abroad = U[U.land != "United States"]
    print("NBA birthplaces:", abroad.groupby("land").pid.nunique().sort_values(ascending=False).head(25).to_dict())
    NAMES = {"Netherlands": "the Netherlands", "United Kingdom": "the United Kingdom", "Bahamas": "the Bahamas", "Dominican Republic": "the Dominican Republic", "Czech Republic": "the Czech Republic", "Democratic Republic of the Congo": "DR Congo"}
    for c, X in abroad.groupby("land"):
        nba.add("born", f"Name an NBA player born in {NAMES.get(c, c)} since 1996-97", X, born, BT, weight=3, unit="games")
        for a, z, words, wt in AGE[1:4]:
            nba.add("born", f"Name a player born in {NAMES.get(c, c)} who played in the NBA {words}", cut(X, a, z), born, BT, unit="games")
    for tm, X in abroad.groupby("club"):
        nba.add("born_team", f"Name {an(tm)} {tm} player born outside the United States since 1996-97", X, lambda r: f"born in {NAMES.get(r.land, r.land)}, {Y(int(r.season))}", BT + " Puerto Rico and the US Virgin Islands count as outside." + note(tm), team=tm, unit="games")
    # Names
    X = A.join(first_last(nba.names), on="pid")
    for col, tm, text, top_, wt in (("last", "surname_is", "with the surname {}", 45, 1), ("first", "first_name", "called {}", 45, 1), ("ini", "initials", "with the initials {}", 60, 1)):
        n = X.groupby(col).pid.nunique()
        for v in n[(n >= MIN) & (n <= 70)].sort_values(ascending=False).index[:top_]:
            shown_ = f"{v[0]}.{v[1]}." if col == "ini" else v
            tip = ATIP + (" Type the full name." if col == "first" else " Type the full name.")
            nba.add(tm, f"Name an NBA player {text.format(shown_)} since 1996-97", X[(X[col] == v) | (X.ini2 == v)], stint, tip, unit="games")
    nba.save()


# ============================================================================ Football: men's World Cup, 1930 to 2026
def build_football():
    W = D / "worldcup" / "data-csv"
    men = lambda f: (lambda d: d[d.tournament_name.str.contains("Men's")])(pd.read_csv(W / f"{f}.csv", low_memory=False)).rename(columns={"player_id": "pid"})
    people = pd.read_csv(W / "players.csv")
    people = people[people.female == 0]
    full = lambda g, f: f if g == "not applicable" else g if f == "not applicable" else f"{g} {f}"
    names = {p: full(g, f) for p, g, f in zip(people.player_id, people.given_name, people.family_name)}
    goals, apps = men("goals"), men("player_appearances")
    apps["season_"] = apps.tournament_id.str[-4:].astype(int)
    # 2026 comes from openfootball: line-ups, substitutions and goals for all 104 matches, squads with dates of birth.
    squash = lambda t: re.sub("[^a-z]", "", "".join(c for c in unicodedata.normalize("NFD", t.lower().translate(str.maketrans({"ø": "o", "ð": "d", "đ": "d", "ł": "l", "ı": "i", "ß": "ss", "æ": "ae", "œ": "oe", "ə": "e", "þ": "th"}))) if not unicodedata.combining(c)))
    words_ = lambda t: {squash(x) for x in re.split(r"[\s\-]+", t)} - {""}
    V = D / "worldcup.json" / "2026"
    CN = {"Cabo Verde": "Cape Verde", "Congo DR": "DR Congo", "Côte d'Ivoire": "Ivory Coast", "USA": "United States"}
    squad, born, told, SQ26 = {}, {}, set(), []
    for p, d in zip(people.player_id, people.birth_date):
        born.setdefault(d, []).append(p)
    linked = 0
    for t in json.loads((V / "worldcup.squads.json").read_text()):
        for x in t["players"]:
            nm, w26 = x["name"], words_(x["name"])
            # Same birthday and a shared name: the player is already in the 1930 to 2022 list.
            old = [p for p in born.get(x["date_of_birth"], []) if w26 & words_(names[p]) or squash(nm) in squash(names[p])]
            assert len(old) <= 1, (nm, old)
            p = old[0] if old else f"26-{t['fifa_code']}-{x['number']}"
            linked += len(old)
            if not old:
                names[p] = nm
            squad.setdefault(t["name"], []).append((p, nm, w26))
            SQ26.append(dict(season=2026, team_name=t["name"], pid=p, position_code=x["pos"]))


    def find(team, nm):
        """The squad player a match report means. Reports drop accents and sometimes a middle name."""
        a, c = squash(nm), words_(nm)
        tests = (lambda n, w: squash(n) == a, lambda n, w: w == c, lambda n, w: c < w or w < c, lambda n, w: len(c & w) >= 2, lambda n, w: a in squash(n) or squash(n) in a,
                 # One shared name, and the other names start alike: Maxi and Maximiliano.
                 lambda n, w: bool(c & w) and any(x.startswith(y[:3]) or y.startswith(x[:3]) for x in c - w for y in w - c),
                 # The surname alone, when only one player in the squad has it.
                 lambda n, w: squash(nm.split()[-1]) == squash(n.split()[-1]))
        for test in tests:
            hit = {p for p, n, w in squad[team] if test(n, w)}
            if len(hit) == 1:
                if test in tests[-2:] and (team, nm) not in told:
                    told.add((team, nm))
                    print("  short form:", team, nm, "is", [n for p, n, _ in squad[team] if p in hit][0])
                return hit.pop()
        close = sorted(((difflib.SequenceMatcher(None, a, squash(n)).ratio(), n, p) for p, n, _ in squad[team]), reverse=True)
        if close[0][0] > .75 and close[0][0] - close[1][0] > .1:
            print("  spelling:", nm, "is", close[0][1], round(close[0][0], 2)) if (team, nm) not in told else None
            told.add((team, nm))
            return close[0][2]
        # A late call-up the squad file misses. Someone who played for this team before keeps their number.
        old = set(apps[(apps.team_name == team) & (apps.season_ >= 2010)].pid)
        old = [p for p in old if words_(names[p]) == c] or [p for p, y in zip(people.player_id, people.birth_date) if str(y)[:4] >= "1984" and str(y)[:4] < "3" and words_(names[p]) == c]
        p = old[0] if len(old) == 1 else f"26-{a}"
        names.setdefault(p, nm.title())
        squad[team].append((p, names[p], words_(names[p])))
        print("  not in squad file:", team, names[p], p)
        return p


    ST = {"Round of 32": "round of 32", "Round of 16": "round of 16", "Quarter-final": "quarter-finals", "Semi-final": "semi-finals", "Bronze final": "third-place match", "Final": "final"}
    G26, A26, ON26, PK26, RED26, M26 = [], [], [], [], [], []
    for i, m in enumerate(json.loads((V / "worldcup-full.json").read_text())["matches"]):
        tm = [CN.get(m[k], m[k]) for k in ("team1", "team2")]
        base = dict(tournament_id="WC-2026", match_id=f"M-2026-{i + 1:03d}", match_name=f"{tm[0]} vs {tm[1]}", match_date=m["date"], stage_name=ST.get(m["round"], "group stage"))
        assert base["stage_name"] != "group stage" or m["round"].startswith("First Stage"), m["round"]
        score = m["score"].get("et") or m["score"]["ft"]
        for k in (0, 1):
            gl = m.get(f"goals{k + 1}", [])
            assert len(gl) == score[k], m
            for g in gl:
                own = bool(g.get("owngoal"))
                mins = str(g["minute"]).split("+")
                G26.append(base | dict(goal_id=f"G26-{len(G26)}", pid=find(tm[1 - k if own else k], g["name"]), team_name=tm[k], player_team_name=tm[1 - k if own else k], own_goal=int(own),
                                       penalty=int(bool(g.get("penalty"))), minute_label="'+".join(mins) + "'", match_period="extra time" if int(mins[0]) > 90 else "normal time"))
            on = [x["name"] for x in m["lineup"][k]["starter"]]
            assert len(on) == 11, m
            ON26 += [base | dict(pid=find(tm[k], x["on"]), team_name=tm[k]) for x in m["lineup"][k].get("subs", [])]
            # Matches with no "bookings" at all had no cards: the file never has an empty list.
            RED26 += [base | dict(pid=find(tm[k], x["name"]), team_name=tm[k]) for x in m.get("bookings", [[], []])[k] if x["type"] in ("R", "Y/R")]
            A26 += [base | dict(pid=find(tm[k], n), team_name=tm[k]) for n in on + [x["on"] for x in m["lineup"][k].get("subs", [])]]
        pens = m["score"].get("p")
        M26.append(dict(season=2026, stage=base["stage_name"], a=tm[0], b=tm[1], sa=score[0], sb=score[1], pens=int(bool(pens)), w=tm[int((pens or score)[1] > (pens or score)[0])] if score[0] != score[1] or pens else None))
        # Kicks alternate, and the running score shows which side the first scorer kicked for.
        if pens:
            run, side0 = [0, 0], None
            for j, x in enumerate(m["penalties"]):
                if "score" in x:
                    k = 0 if x["score"][0] > run[0] else 1
                    assert side0 in (None, (k + j) % 2), m["penalties"]
                    side0, run = (k + j) % 2, x["score"]
            assert run == pens
            PK26 += [base | dict(pid=find(tm[(side0 + j) % 2], x["name"]), team_name=tm[(side0 + j) % 2], converted=int("score" in x)) for j, x in enumerate(m["penalties"])]
    A26 = pd.DataFrame(A26).drop_duplicates(["match_id", "pid"])
    print("World Cup 2026:", A26.match_id.nunique(), "matches,", len(G26), "goals,", A26.pid.nunique(), "players used,", linked, "squad players matched to earlier World Cups")
    goals, apps = pd.concat([goals, pd.DataFrame(G26)], ignore_index=True), pd.concat([apps, A26], ignore_index=True)
    every = goals
    goals = goals[goals.own_goal == 0].copy()
    goals["season"] = goals.tournament_id.str[-4:].astype(int)
    apps["season"] = apps.tournament_id.str[-4:].astype(int)
    one = lambda s: s.replace({"West Germany": "Germany", "Zaire": "DR Congo"})
    goals["side"], apps["side"] = one(goals.player_team_name), one(apps.team_name)
    goals["opp"] = [h if t == a else a for t, (h, a) in zip(goals.team_name, goals.match_name.str.split(" vs ", n=1))]
    g1 = goals.groupby("pid").agg(n=("goal_id", "size"), y=("season", "max"))
    a1 = apps.groupby("pid").agg(n=("match_id", "nunique"), y=("season", "max"))
    big = {"Brazil", "Argentina", "Germany", "France", "England", "Italy", "Spain", "Netherlands", "Portugal"}
    yr = pd.concat([g1.y, a1.y], axis=1).max(axis=1)
    nat = pd.concat([goals, apps]).drop_duplicates("pid").set_index("pid").side
    fame = (3 * g1.n).add(a1.n, fill_value=0) * (1 - (2026 - yr) / 130)
    fame = (np.log1p(fame.fillna(0)) + nat.isin(big).reindex(fame.index) * .5).to_dict()
    fb = Bank("football", names, fame)
    GT = "Men's World Cups. Own goals and shootout goals do not count."
    AT = "Men's World Cups. Must have got on the pitch."
    the = lambda c: f"the {c}" if c in ("Netherlands", "United States", "Soviet Union", "Republic of Ireland", "Czech Republic", "United Arab Emirates") else c
    ger = lambda c: " West Germany counts as Germany." if c == "Germany" else " Zaire counts as DR Congo." if c == "DR Congo" else ""
    pg = lambda r: f"v {r.opp}, {r.season}, {r.minute_label}"
    FE = [(1930, 2026, "up to 2026", 3), (2020, 2026, "in the 2020s (2022 and 2026)", 3), (2010, 2018, "in the 2010s (2010, 2014 and 2018)", 3), (2000, 2006, "in the 2000s (2002 and 2006)", 3), (1990, 1998, "in the 1990s (1990, 1994 and 1998)", 2),
          (1982, 1986, "in the 1980s (1982 and 1986)", 2), (1970, 1978, "in the 1970s (1970, 1974 and 1978)", 1), (1930, 1966, "before 1970 (1930 to 1966)", 1)]
    pm = goals.groupby(["pid", "match_id"]).agg(n=("goal_id", "size"), season=("season", "first"), opp=("opp", "first"), side=("side", "first")).reset_index()
    pt = goals.groupby(["pid", "season"]).agg(n=("goal_id", "size"), side=("side", "first")).reset_index()
    pc = goals.groupby("pid").agg(n=("goal_id", "size"), side=("side", "last"), a=("season", "min"), season=("season", "max")).reset_index()
    KO = {"round of 32", "semi-finals", "final", "round of 16", "quarter-finals", "third-place match"}
    for a, z, words, wt in FE:
        fb.add("match_hat_trick", f"Name a player who scored a World Cup hat-trick {words}", cut(pm[pm.n >= 3], a, z), lambda r: f"{r.n} goals v {r.opp}, {r.season}", GT, weight=wt, order="n")
        fb.add("match_brace", f"Name a player who scored 2+ goals in a World Cup match {words}", cut(pm[pm.n >= 2], a, z), lambda r: f"{r.n} goals v {r.opp}, {r.season}", GT, weight=wt, order="n")
        for v in (5, 3):
            fb.add("tournament_goals", f"Name a player who scored {v}+ goals at one World Cup {words}", cut(pt[pt.n >= v], a, z), lambda r: f"{r.n} goals in {r.season} for {r.side}", GT, weight=wt, order="n")
        fb.add("final_goal", f"Name a player who scored in a World Cup final {words}", cut(goals[goals.stage_name == "final"], a, z), pg, GT + " 1950 had no final match.", weight=wt)
        fb.add("semi_goal", f"Name a player who scored in a World Cup semi-final {words}", cut(goals[goals.stage_name == "semi-finals"], a, z), pg, GT, weight=wt)
        fb.add("knockout_goal", f"Name a player who scored in a World Cup knockout match {words}", cut(goals[goals.stage_name.isin(KO)], a, z), pg, GT + " The third-place match counts.", weight=wt)
        fb.add("penalty_goal", f"Name a player who scored a penalty in a World Cup match {words}", cut(goals[goals.penalty == 1], a, z), pg, GT, weight=wt)
        fb.add("late_goal", f"Name a player who scored in extra time of a World Cup match {words}", cut(goals[goals.match_period.str.contains("extra time")], a, z), pg, GT, weight=wt)
    for v in (5, 10):
        fb.add("career_goals", f"Name a player who has scored {v}+ World Cup goals, up to 2026", pc[pc.n >= v], lambda r: f"{r.n} goals for {r.side}, {r.a} to {r.season}" if r.a != r.season else f"{r.n} goals for {r.side} in {r.season}", GT, weight=3, order="n")
    two = goals.groupby("pid").season.nunique()
    for v in (3, 4):
        ids = two[two >= v].index
        fb.add("career_goals", f"Name a player who has scored at {v}+ World Cups, up to 2026", pc[pc.pid.isin(ids)], lambda r: f"{r.n} goals for {r.side}, {r.a} to {r.season}", GT, weight=3, order="n")
    for c in sorted(goals.side.unique()):
        G = goals[goals.side == c]
        for a, z, words, wt in FE[1:]:
            fb.add("country_goal", f"Name a player who scored for {the(c)} at the World Cup {words}", cut(G, a, z), pg, GT + ger(c), team=c)
            fb.add("country_played", f"Name a player who played for {the(c)} at the World Cup {words}", cut(apps[apps.side == c], a, z), lambda r: f"{r.match_name}, {r.season}", AT + ger(c), team=c) if a >= 1970 else None
        fb.add("country_goal", f"Name a player who scored for {the(c)} at the World Cup, up to 2026", G, pg, GT + ger(c), team=c, weight=2)
        fb.add("country_knockout", f"Name a player who scored for {the(c)} in a World Cup knockout match, up to 2026", G[G.stage_name.isin(KO)], pg, GT + ger(c) + " The third-place match counts.", team=c)
        fb.add("against_country", f"Name a player who scored against {the(c)} at the World Cup, up to 2026", goals[one(goals.opp) == c], pg, GT + ger(c), team=c)
    ap = apps[apps.stage_name == "final"]
    for a, z, words, wt in [(1970, 2026, "since 1970", 3)] + FE[1:-1]:
        fb.add("final_played", f"Name a player who played in a World Cup final {words}", cut(ap, a, z), lambda r: f"{r.match_name}, {r.season}", AT, weight=wt)
    # ---------------------------------------------------------------- Finals, shootouts, cards, keepers, managers, countries
    for c, x in ap.groupby("side"):
        fb.add("final_team", f"Name a player who has played for {the(c)} in a World Cup final since 1970", x, lambda r: f"{r.season} final, {r.match_name.replace(' vs ', ' v ')}", AT + ger(c), team=c, weight=2)
    subs = men("substitutions")
    subs = subs[subs.coming_on == 1][["tournament_id", "match_id", "match_name", "stage_name", "team_name", "pid"]]
    on = pd.concat([subs, pd.DataFrame(ON26)], ignore_index=True).assign(season=lambda d: d.tournament_id.str[-4:].astype(int), side=lambda d: one(d.team_name))
    SINCE = [(1970, 2026, "since 1970", 3)] + FE[1:7]
    kicks = men("penalty_kicks")[["tournament_id", "match_id", "match_name", "stage_name", "team_name", "pid", "converted"]]
    kicks = pd.concat([kicks, pd.DataFrame(PK26)], ignore_index=True).assign(season=lambda d: d.tournament_id.str[-4:].astype(int), side=lambda d: one(d.team_name))
    off_ = men("bookings")
    off_ = pd.concat([off_[off_.sending_off == 1][["tournament_id", "match_id", "match_name", "stage_name", "team_name", "pid"]], pd.DataFrame(RED26)], ignore_index=True).assign(season=lambda d: d.tournament_id.str[-4:].astype(int), side=lambda d: one(d.team_name))
    own = every[every.own_goal == 1].assign(season=lambda d: d.tournament_id.str[-4:].astype(int), side=lambda d: one(d.player_team_name))
    print("World Cup shootouts:", kicks.match_id.nunique(), "| kicks", len(kicks), "| sent off", len(off_), "| own goals", len(own), "| 2026:", len(PK26), "kicks,", len(RED26), "sent off,", int((own.season == 2026).sum()), "own goals")
    mm = lambda r: f"for {r.side}, {r.match_name.replace(' vs ', ' v ')}, {r.season}"
    for a, z, words, wt in SINCE:
        span = f"at the World Cup {words}"
        fb.add("final_bench", f"Name a player who came off the bench in a World Cup final {words}", cut(on[on.stage_name == "final"], a, z), mm, "Substitutes who got on the pitch. Men's World Cups only.", weight=wt)
        fb.add("sent_off", f"Name a player who was sent off {span}", cut(off_, a, z), mm, "Men's World Cups. Straight reds and second yellows both count.", weight=wt)
    for a, z, words, wt in [(1982, 2026, "up to 2026", 3)] + FE[1:6]:
        fb.add("shootout_miss", f"Name a player who missed in a World Cup penalty shootout {words}", cut(kicks[kicks.converted == 0], a, z), mm, "Men's World Cups. Saved penalties count as misses.", weight=wt)
        fb.add("shootout_goal", f"Name a player who scored in a World Cup penalty shootout {words}", cut(kicks[kicks.converted == 1], a, z), mm, "Men's World Cups. The first shootout was in 1982.", weight=wt)
    for a, z, words, wt in FE:
        fb.add("own_goal", f"Name a player who scored an own goal at the World Cup {words}" if words != "up to 2026" else "Name a player who has scored an own goal at the World Cup, up to 2026", cut(own, a, z), mm, "Men's World Cups only.", weight=wt)
    for c in sorted(apps.side.unique()):
        fb.add("shootout_goal", f"Name a player who has taken a penalty for {the(c)} in a World Cup shootout", kicks[kicks.side == c], lambda r: f"{'scored' if r.converted else 'missed'}, {r.match_name.replace(' vs ', ' v ')}, {r.season}", "Men's World Cups up to 2026. Scored or missed." + ger(c), team=c, weight=2)
        fb.add("sent_off", f"Name a player who has been sent off for {the(c)} at the World Cup since 1970", off_[off_.side == c], mm, "Men's World Cups. Straight reds and second yellows both count." + ger(c), team=c)
    old = men("squads").assign(season=lambda d: d.tournament_id.str[-4:].astype(int))
    sq = pd.concat([old[["season", "team_name", "pid", "position_code"]], pd.DataFrame(SQ26)], ignore_index=True).assign(side=lambda d: one(d.team_name))
    # Teammates: picked in the same squad
    star = pd.Series(fame).loc[lambda q: [not str(p).startswith(("c:", "n:")) for p in q.index]].sort_values(ascending=False)
    for p in star.index[:140]:
        X = sq.merge(sq.loc[sq.pid == p, ["season", "side"]].drop_duplicates(), on=["season", "side"])
        fb.add("mate", f"Name a World Cup teammate of {fb.names[p]}", X[X.pid != p].drop_duplicates(["pid", "season"]), lambda r: f"{r.side}, {r.season}", "Picked in the same World Cup squad, even if they did not play.", team=fb.names[p], weight=2, unit="World Cups")
    keep = apps.merge(sq[["season", "pid", "position_code"]].drop_duplicates(["season", "pid"]).rename(columns={"position_code": "pos"}), on=["season", "pid"], how="left")
    print("World Cup appearances with no squad position:", int(keep.pos.isna().sum()))
    keep = keep[keep.pos == "GK"]
    for a, z, words, wt in SINCE:
        fb.add("country_keeper", f"Name a goalkeeper who played at the World Cup {words}", cut(keep, a, z), mm, AT, weight=wt, unit="games")
    ns = sq.groupby("pid").season.nunique()
    for v in (4, 5, 3):
        X = sq[sq.pid.isin(ns[ns >= v].index)].sort_values("season")
        yrs_ = X.groupby("pid").season.agg(lambda q: ", ".join(map(str, sorted(set(q)))))
        fb.add("squads_many", f"Name a player who has been to {v}+ World Cups, up to 2026", X.drop_duplicates("pid"), lambda r: f"{r.side}, {yrs_[r.pid]}", "Men's World Cups. Being in the squad is enough.", weight=3)
        for c, x in X.groupby("side"):
            fb.add("squads_many", f"Name a player who has been to {v}+ World Cups with {the(c)}, up to 2026", x.drop_duplicates("pid"), lambda r: yrs_[r.pid], "Men's World Cups. Being in the squad is enough." + ger(c), team=c)
    for c in sorted(apps.side.unique()):
        fb.add("country_keeper", f"Name a goalkeeper who has played for {the(c)} at the World Cup since 1970", keep[keep.side == c], mm, AT + ger(c), team=c, unit="games")
        X = on[on.side == c]
        for a, z, words, wt in FE[1:4]:
            fb.add("country_keeper", f"Name a player who came off the bench for {the(c)} at the World Cup {words}", cut(X, a, z), mm, "Substitutes who got on the pitch. Men's World Cups only." + ger(c), team=c, unit="games")
    # Managers. The 2026 files do not name them, so nothing here reaches 2026.
    mg = men("manager_appearances").assign(season=lambda d: d.tournament_id.str[-4:].astype(int), side=lambda d: one(d.team_name))
    mg["who"] = [full(g, f) for g, f in zip(mg.given_name, mg.family_name)]
    fm = mg.groupby("manager_id").agg(n=("match_id", "nunique"), y=("season", "max"), w=("who", "first"), big=("side", lambda q: q.isin(big).any()))
    for i_, x in fm.iterrows():
        fb.entity(f"c:{i_}", x.w, (), (x.n + 4 * x.big) * (1 - (2026 - x.y) / 130))
    mg["pid"] = "c:" + mg.manager_id
    MT, ma_ = "Men's World Cups up to 2022. Must have managed at least one match.", lambda r: f"{r.side}, {r.season}"
    for c, x in mg.groupby("side"):
        fb.add("manager_country", f"Name a manager who took {the(c)} to a World Cup, up to 2022", x, ma_, MT + ger(c), team=c, weight=2, unit="games")
    ko_m = mg[mg.stage_name.isin(["semi-finals", "final"])]
    for a, z, words, wt in [(1930, 2022, "up to 2022", 3)] + FE[2:-1]:
        fb.add("manager_era", f"Name a manager at a World Cup {words}" if a != 1930 else "Name a manager who has taken 2+ countries to the World Cup, up to 2022", cut(mg, a, z) if a != 1930 else mg[mg.groupby("pid").side.transform("nunique") >= 2], ma_, MT, weight=wt, unit="games")
        fb.add("manager_era", f"Name a manager who took a team to a World Cup semi-final {words}", cut(ko_m[ko_m.stage_name == "semi-finals"], a, z), ma_, MT + " 1950, 1974, 1978 and 1982 had other formats; only matches called semi-finals count.".replace("1982 had", "1982 had") if a < 1980 else MT, weight=wt)
        fb.add("manager_era", f"Name a manager who took a team to a World Cup final {words}", cut(ko_m[ko_m.stage_name == "final"], a, z), ma_, MT + (" 1950 had no final match." if a < 1950 else ""), weight=wt)
    # Countries as answers
    mt = men("matches")
    mt = mt[mt.replayed == 0]
    rows = [dict(season=int(r.tournament_id[-4:]), stage=r.stage_name, a=r.home_team_name, b=r.away_team_name, w=r.home_team_name if r.home_team_win else r.away_team_name if r.away_team_win else None, pens=r.penalty_shootout, sa=r.home_team_score, sb=r.away_team_score) for r in mt.itertuples()]
    M = pd.DataFrame(rows + M26)
    assert (M.season == 2026).sum() == 104 and (M[(M.season == 2026) & M.stage.isin(KO)].w.notna()).all()
    X = pd.concat([M.assign(t=M.a, o=M.b, gf=M.sa, ga=M.sb), M.assign(t=M.b, o=M.a, gf=M.sb, ga=M.sa)], ignore_index=True)
    X["t"], X["o"], X["w"] = one(X.t), one(X.o), one(X.w.fillna(""))
    X["won"], X["lost"] = X.w == X.t, (X.w == X.o)
    n = X.groupby("t").size()
    for c in sorted(X.t.unique()):
        fb.entity(f"n:{c}", c, LAND.get(c, []), int(n[c]))
    X["pid"] = "n:" + X.t
    CT = "Men's World Cups. West Germany counts as Germany, and Zaire as DR Congo."
    cw = lambda r: f"v {r.o}, {r.season}"
    SH = " A shootout win counts as a win."
    top4 = men("tournament_standings").assign(season=lambda d: d.tournament_id.str[-4:].astype(int))[["season", "team_name", "position"]]
    f26, t26 = [M[(M.season == 2026) & (M.stage == k)].iloc[0] for k in ("final", "third-place match")]
    top4 = pd.concat([top4, pd.DataFrame([dict(season=2026, team_name=t, position=k) for k, t in ((1, f26.w), (2, f26.a if f26.w == f26.b else f26.b), (3, t26.w), (4, t26.a if t26.w == t26.b else t26.b))])], ignore_index=True)
    assert top4.groupby("season").size().eq(4).all()
    top4["pid"] = "n:" + one(top4.team_name)
    pl_ = {1: "winners", 2: "runners-up", 3: "third", 4: "fourth"}
    hosts = men("host_countries").assign(season=lambda d: d.tournament_id.str[-4:].astype(int))[["season", "team_name"]]
    cc = {x["cc"] for x in json.loads((V / "worldcup.stadiums.json").read_text())["stadiums"]}
    assert cc == {"us", "mx", "ca"}, cc
    hosts = pd.concat([hosts, pd.DataFrame(dict(season=2026, team_name=["United States", "Mexico", "Canada"]))])
    CK = dict(noun="country", mix=.5)
    fb.add("which_country", "Name a country that has hosted the World Cup, up to 2026", hosts.assign(pid="n:" + one(hosts.team_name)), lambda r: f"{r.season}", CT, weight=3, **CK)
    for a, z, words, wt in FE:
        Y, T4 = cut(X, a, z), cut(top4, a, z)
        has_ = "has " if words == "up to 2026" else ""
        fb.add("which_country_era", f"Name a country that {has_}played at the World Cup {words}", Y, cw, CT, weight=wt, unit="games", **CK)
        fb.add("which_country_era", f"Name a country that {has_ or ''}won a match at the World Cup {words}", Y[Y.won], cw, CT + SH, weight=wt, unit="wins", **CK)
        fb.add("which_country", f"Name a country that {has_}made the top four at a World Cup {words}", T4, lambda r: f"{pl_[r.position]}, {r.season}", CT, weight=wt, **CK)
        fb.add("which_country", f"Name a country that {has_}made the top two at a World Cup {words}", T4[T4.position <= 2], lambda r: f"{pl_[r.position]}, {r.season}", CT, weight=wt, **CK)
        fb.add("which_country", f"Name a country that {has_}played in a World Cup quarter-final {words}", Y[Y.stage == "quarter-finals"], cw, CT + " Only matches called quarter-finals count.", weight=wt, **CK)
        fb.add("which_country", f"Name a country that {has_}lost a World Cup penalty shootout {words}", Y[(Y.pens == 1) & Y.lost], cw, CT, weight=wt, **CK)
        fb.add("which_country", f"Name a country that {has_}won a World Cup penalty shootout {words}", Y[(Y.pens == 1) & Y.won], cw, CT, weight=wt, **CK)
        if a >= 1970:
            ever = set(Y[Y.won].t)
            fb.add("which_country", f"Name a country that played at the World Cup {words} without winning a match", Y[~Y.t.isin(ever)], cw, CT + SH, weight=wt, unit="games", **CK)
    fb.add("which_country", "Name a country that has never won a match at the World Cup, up to 2026", X[~X.t.isin(X[X.won].t)], cw, CT + " It must have played at one." + SH, weight=3, unit="games", **CK)
    cups = X.groupby("t").season.nunique()
    fb.add("which_country", "Name a country that has played at only one World Cup, up to 2026", X[X.t.isin(cups[cups == 1].index)], lambda r: f"{r.season}", CT, weight=3, unit="games", **CK)
    for v in (10, 8, 5):
        fb.add("which_country", f"Name a country that has played at {v}+ World Cups, up to 2026", X[X.t.isin(cups[cups >= v].index)].drop_duplicates(["pid", "season"]), lambda r: f"first in {r.season}", CT, weight=2, unit="World Cups", **CK)
    conf = pd.read_csv(W / "teams.csv").set_index("team_name").confederation_code.to_dict()
    for t in json.loads((V / "worldcup.teams.json").read_text()):
        c = CN.get(t["name"], t["name"])
        conf.setdefault(c if c in cups else {"Czechia": "Czech Republic", "Türkiye": "Turkey", "Bosnia & Herzegovina": "Bosnia and Herzegovina", "Korea Republic": "South Korea"}.get(c, c), t["confed"])
    assert set(X.t) <= set(conf), set(X.t) - set(conf)
    WHERE = {"CAF": "African", "AFC": "Asian", "CONCACAF": "North or Central American", "CONMEBOL": "South American"}
    for k, nm in WHERE.items():
        for a, z, words, wt in FE[:4]:
            Y = cut(X[X.t.map(conf) == k], a, z)
            fb.add("which_country_era", f"Name a{'n' if nm[0] == 'A' else ''} {nm} country that has played at the World Cup {words}", Y, cw, CT + (" Caribbean countries count." if k == "CONCACAF" else "") + f" The country must belong to {k}.", weight=2, unit="games", **CK)
        fb.add("which_country_era", f"Name a{'n' if nm[0] == 'A' else ''} {nm} country that has played in a World Cup knockout match, up to 2026", X[(X.t.map(conf) == k) & X.stage.isin(KO)], cw, CT + (" Caribbean countries count." if k == "CONCACAF" else "") + f" The country must belong to {k}.", weight=2, unit="games", **CK)
    for c in sorted(X.t.unique()):
        Y = X[X.o == c]
        g_ = " West Germany's matches count." if c == "Germany" else ""
        fb.add("which_country_beat", f"Name a country that has beaten {the(c)} at the World Cup, up to 2026", Y[Y.won], lambda r: f"{r.season}, {r.stage}", CT + SH + g_, team=c, weight=2, unit="wins", **CK)
        fb.add("which_country_beat", f"Name a country that has lost to {the(c)} at the World Cup, up to 2026", Y[Y.lost], lambda r: f"{r.season}, {r.stage}", CT + g_, team=c, unit="losses", **CK)
        fb.add("which_country_beat", f"Name a country that has knocked {the(c)} out of a World Cup, up to 2026", Y[Y.won & Y.stage.isin(KO - {"third-place match"})], lambda r: f"{r.season}, {r.stage}", CT + " Knockout matches only, shootouts included." + g_, team=c, weight=2, **CK)
    # Names
    Z = apps.join(first_last(fb.names), on="pid")
    for col, tm, text, top_ in (("last", "surname_is", "with the surname {}", 40), ("first", "first_name", "called {}", 50), ("ini", "initials", "with the initials {}", 30)):
        k = Z.groupby(col).pid.nunique()
        for v in k[(k >= MIN) & (k <= 70)].sort_values(ascending=False).index[:top_]:
            shown_ = f"{v[0]}.{v[1]}." if col == "ini" else v
            fb.add(tm, f"Name a World Cup player {text.format(shown_)} since 1970", Z[(Z[col] == v) | (Z.ini2 == v)], mm, AT + " Type the full name.", unit="games")
    fb.save()


if __name__ == "__main__":
    jobs = [Process(target=f, name=n) for n, f in (("nfl", build_nfl), ("nba", build_nba), ("football", build_football)) if len(sys.argv) < 4 or n in sys.argv[3:]]
    for j in jobs:
        j.start()
    for j in jobs:
        j.join()
    sys.exit(any(j.exitcode for j in jobs))
