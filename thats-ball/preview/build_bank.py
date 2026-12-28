"""Builds the preview's question bank from the seasons coverage.json marks ready.

Every answer list is the full result of a query. Lists are never cut: a question with too many or
too few answers is dropped instead. Usage: python3 -I build_bank.py <data dir> <out dir> [nfl] [nba] [football]
"""
import difflib
import glob
import hashlib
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
MIN, MAX, PER_TEMPLATE = 5, 300, 110
rng = random.Random(7)


class Row(dict):
    __getattr__ = dict.__getitem__


class Bank:
    def __init__(self, sport, names, fame, alias=None, shift=0):
        self.shift = shift  # NBA seasons are numbered by the year they end, but belong to the decade they start in
        self.sport, self.fame, self.alias = sport, fame, alias or {}
        self.names = {p: n for p, n in names.items() if isinstance(n, str) and n.strip()}
        self.q, self.hashes = {}, set()

    def add(self, template, text, ev, proof, tip="", team=None, weight=1, order=None, unit="times"):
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
        # Obviousness: mostly fame, partly how often the player did this.
        f = np.array([self.fame.get(p, 0) for p in times.index], float)
        rank = lambda v: pd.Series(v).rank(pct=True).to_numpy()
        score = 0.75 * rank(f) + 0.25 * rank(times.to_numpy()) + 1e-6 * f
        ranked = [times.index[i] for i in np.argsort(-score, kind="stable")]
        rows = []
        for i, p in enumerate(ranked):
            x = (i + 0.5) / n
            rows.append([p, 4 if i == n - 1 else 0 if x < .15 else 1 if x < .45 else 2 if x < .75 else 3, int(times[p])])

        def finish():  # the proofs, worked out only for questions that are kept
            best = (ev.sort_values(order, ascending=False, kind="stable") if order else ev).drop_duplicates("pid")
            why = {r["pid"]: proof(Row(r)) for r in best.to_dict("records")}
            return [[p, t, why[p] + (f" ({k} {unit})" if k > 1 else "")] for p, t, k in rows]

        qid = hashlib.sha1(f"{self.sport}|{text}".encode()).hexdigest()[:10]
        # Era: a decade when every qualifying event is in it, "old" when all came before 1980, else none.
        first, final = int(ev.season.min()) - self.shift, int(ev.season.max()) - self.shift
        era = "old" if final < 1980 else f"{final // 10 * 10}s" if first // 10 == final // 10 else ""
        self.q.setdefault(template, []).append(dict(id=qid, e=era, s=self.sport, t=template, q=text, tip=tip, team=team, w=weight, h=key[1][:10], a=finish))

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
            out += (keep + rest)[:max(PER_TEMPLATE, len(keep))]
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


    GAME = [("passing_yards", "passing yards", "yards", [400, 300, 450, 350]), ("passing_tds", "touchdown passes", "touchdown passes", [5, 4, 6, 3]),
            ("rushing_yards", "rushing yards", "yards", [200, 150, 100, 175]), ("rushing_tds", "rushing touchdowns", "touchdowns", [3, 4, 2]),
            ("receptions", "catches", "catches", [12, 15, 10]), ("receiving_yards", "receiving yards", "yards", [200, 150, 250, 100]),
            ("receiving_tds", "receiving touchdowns", "touchdowns", [3, 4, 2]), ("def_sacks", "sacks", "sacks", [4, 3, 2]),
            ("def_interceptions", "interceptions on defence", "interceptions", [3, 2]), ("fg_made", "field goals", "field goals", [6, 5]),
            ("passing_interceptions", "interceptions thrown", "interceptions thrown", [5, 4])]
    ERAS = [(2001, None, "since 2001", 3), (2020, None, f"in the 2020s (2020 to {NOW} seasons)", 3), (2010, 2019, "in the 2010s (2010 to 2019 seasons)", 3), (2001, 2009, "in the 2000s (2001 to 2009 seasons)", 3)]
    PERAS = [(1999, None, "since the 1999 season", 3), (2020, None, f"in the 2020s (2020 to {int(w[w.kind != 'REG'].season.max())} seasons)", 3), (2010, 2019, "in the 2010s (2010 to 2019 seasons)", 3), (2000, 2009, "in the 2000s (2000 to 2009 seasons)", 3)]
    RT, PT = f"Regular season only. Playoffs do not count. Includes games up to {upto(played_to)}.", "Playoff games only, including the Super Bowl."
    for col, label, unit, marks in GAME:
        pr = lambda r, c=col, u=unit: f"{num(r[c])} {u}, {when(r)}"
        for v in marks:
            hit = reg.loc[reg[col] >= v, ["pid", "season", "week", "kind", "club", "opponent_team", col]]
            for a, b, words, wt in ERAS:
                nfl.add("game_" + col, f"Name a player with {v}+ {label} in a regular season game, {words}", cut(hit, a, b), pr, RT, weight=wt, order=col)
            for a, b, words, wt in PERAS:
                nfl.add("playoff_" + col.split("_")[0], f"Name a player with {v}+ {label} in a playoff game {words}", cut(po[po[col] >= v], a, b), pr, PT, weight=wt, order=col)
            for c, nm in TEAM.items():
                the_ = "the " if c != "WAS" else ""
                for a, b, words, wt in ERAS:
                    first, final = YEARS.get(c, (2001, None))
                    if (first > a and a != 2001) or (final and b and final < b):
                        continue  # the team did not carry this name for the whole era
                    if a == 2001 and not b:
                        a, b = first, final
                        words = f"{a} to {b} seasons" if b else f"since {a}"
                    nfl.add("team_game", f"Name a player with {v}+ {label} in a regular season game for {the_}{nm}, {words}", cut(hit[hit.club == c], a, b), pr, RT, team=nm, order=col)
                    if c not in YEARS:
                        nfl.add("versus_game", f"Name a player with {v}+ {label} in a regular season game against {the_}{nm}, {words}", cut(hit[hit.opponent_team == c], a, b), pr, RT, team=nm, order=col)

    cols = [c for c, *_ in GAME]
    sea = reg.groupby(["pid", "season"])[cols].sum().reset_index()
    SEASON = [("passing_yards", "passing yards", "yards", [4000, 5000, 4500, 3000]), ("passing_tds", "touchdown passes", "touchdown passes", [40, 30, 35]),
              ("rushing_yards", "rushing yards", "yards", [1500, 1000, 1250, 2000]), ("rushing_tds", "rushing touchdowns", "touchdowns", [15, 10]),
              ("receptions", "catches", "catches", [100, 120, 80]), ("receiving_yards", "receiving yards", "yards", [1500, 1000, 1250]),
              ("receiving_tds", "receiving touchdowns", "touchdowns", [15, 10, 12]), ("def_sacks", "sacks", "sacks", [15, 10, 20]),
              ("def_interceptions", "interceptions on defence", "interceptions", [8, 7, 6, 5])]
    for col, label, unit, marks in SEASON:
        pr = lambda r, c=col, u=unit: f"{num(r[c])} {u} in {int(r.season)}"
        for v in marks:
            hit = sea[sea[col] >= v]
            for a, b, words, wt in ERAS:
                nfl.add("season_" + col.split("_")[0], f"Name a player with {v:,}+ {label} in one regular season, {words}", cut(hit, a, b), pr, RT, weight=wt, order=col)
            for y in range(2001, NOW + 1):
                nfl.add("one_season", f"Name a player with {v:,}+ {label} in the {y} regular season" + (" so far" if y == NOW else ""), hit[hit.season == y], pr, RT, order=col)
            for L in "ABCDEGHJKLMPRSTW":
                nfl.add("surname", f"Name a player whose surname starts with {L} with {v:,}+ {label} in one regular season since 2001", hit[hit.pid.map(last_name).fillna("").str.startswith(L)], pr, RT, order=col)
    for text, m, pr in [
        ("300+ passing yards and 50+ rushing yards", (reg.passing_yards >= 300) & (reg.rushing_yards >= 50), lambda r: f"{num(r.passing_yards)} passing, {num(r.rushing_yards)} rushing, {when(r)}"),
        ("100+ rushing yards and 50+ receiving yards", (reg.rushing_yards >= 100) & (reg.receiving_yards >= 50), lambda r: f"{num(r.rushing_yards)} rushing, {num(r.receiving_yards)} receiving, {when(r)}"),
        ("a rushing touchdown and 2+ receiving touchdowns", (reg.rushing_tds >= 1) & (reg.receiving_tds >= 2), lambda r: f"{num(r.rushing_tds)} rushing and {num(r.receiving_tds)} receiving touchdowns, {when(r)}"),
        ("a touchdown pass and a receiving touchdown", (reg.passing_tds >= 1) & (reg.receiving_tds >= 1), lambda r: f"threw {num(r.passing_tds)}, caught {num(r.receiving_tds)}, {when(r)}"),
        ("100+ passing yards and 100+ rushing yards", (reg.passing_yards >= 100) & (reg.rushing_yards >= 100), lambda r: f"{num(r.passing_yards)} passing, {num(r.rushing_yards)} rushing, {when(r)}"),
        ("a sack and an interception", (reg.def_sacks >= 1) & (reg.def_interceptions >= 1), lambda r: f"{num(r.def_sacks)} sacks, {num(r.def_interceptions)} interceptions, {when(r)}")]:
        for a, b, words, wt in ERAS:
            nfl.add("combined", f"Name a player with {text} in the same regular season game, {words}", cut(reg[m], a, b), pr, RT, weight=wt)

    DT = "Draft picks only. Supplemental drafts are not included."
    PK = lambda r: f"Round {int(r['round'])}, pick {int(r.pick)}, {int(r.season)}"
    SCH = lambda c: c.replace(" St.", " State") if c.endswith(" St.") else c
    DTEAM = dict(ATL=1980, BUF=1980, CAR=1995, CHI=1980, CIN=1980, CLE=1980, DAL=1980, DEN=1980, DET=1980, GNB=1980, HOU=2002, IND=1984, JAX=1995, KAN=1980, MIA=1980, MIN=1980,
                 NWE=1980, NOR=1980, NYG=1980, NYJ=1980, PHI=1980, PIT=1980, SEA=1980, SFO=1980, TAM=1980, WAS=1980, BAL=1996)
    DN = dict(GNB="GB", KAN="KC", NWE="NE", NOR="NO", SFO="SF", TAM="TB")
    DE = [(1980, None, "since 1980", 3), (1980, 1989, "in the 1980s", 2), (1990, 1999, "in the 1990s", 2), (2000, 2009, "in the 2000s", 3), (2010, 2019, "in the 2010s", 3), (2020, None, f"in the 2020s, up to {int(draft.season.max())}", 3)]
    r1 = draft[draft["round"] == 1]
    for a, b, words, wt in DE:
        nfl.add("draft_top", f"Name a player picked first overall in the NFL draft {words}", cut(draft[draft.pick == 1], a, b), PK, DT, weight=wt)
        nfl.add("draft_top", f"Name a player picked in the top five of the NFL draft {words}", cut(draft[draft.pick <= 5], a, b), PK, DT, weight=wt)
        for p, nm in dict(QB="quarterback", RB="running back", WR="wide receiver", TE="tight end").items():
            nfl.add("draft_position", f"Name a {nm} drafted in the first round {words}", cut(r1[r1.position == p], a, b), PK, DT, weight=wt)
        for c in draft.college.value_counts().head(40).index:
            nfl.add("draft_college", f"Name a player drafted in the first round out of {SCH(c)} {words}", cut(r1[r1.college == c], a, b), PK, DT)
        for c, start in DTEAM.items():
            nm = TEAM[DN.get(c, c)]
            if start > a:
                if a != 1980 or b:
                    continue
            s = max(a, start)
            nfl.add("draft_team", f"Name a player drafted in the first round by {'the ' if c != 'WAS' else ''}{nm} {'since ' + str(s) if a == 1980 and not b else words}", cut(r1[r1.team == c], s, b), PK, DT, team=nm)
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
    b["team_display_name"] = b.team_display_name.replace({"Los Angeles Clippers": "LA Clippers"})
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
    PTIP, RTIP = "Playoff games only. Play-in games do not count.", f"Regular season only. NBA Cup finals do not count. Includes games up to {upto(R.day.max())}."
    STAT = [("points", "points", [50, 40, 45, 30, 55, 60]), ("rebounds", "rebounds", [20, 15]), ("assists", "assists", [15, 10, 12]), ("steals", "steals", [5, 6, 4]),
            ("blocks", "blocks", [5, 6, 4]), ("three_point_field_goals_made", "three-pointers made", [8, 7, 6, 10])]
    NOTE = " A renamed or moved team counts only under the name it had then."
    PE = [(1997, 2026, "since 1996-97", 3), (2021, 2026, "in the 2020s (2020-21 to 2025-26)", 3), (2011, 2020, "in the 2010s (2010-11 to 2019-20)", 3), (2001, 2010, "in the 2000s (2000-01 to 2009-10)", 3), (1997, 2000, "in the late 1990s (1996-97 to 1999-00)", 2)]
    RE = [(a, 2027 if z == 2026 else z, t.replace("2025-26", "2026-27"), k) for a, z, t, k in PE]
    code = b.drop_duplicates(["team_id", "season"], keep="last").set_index(["team_id", "season"]).team_abbreviation
    for df in (P, R, F):
        df["opp"] = [code[t, y] for t, y in zip(df.opponent_team_id, df.season)]
    for col, label, marks in STAT:
        pr = lambda r, c=col, u=label.replace(" made", ""): f"{num(r[c])} {u} v {r.opp}, {dt(r)}"
        for v in marks:
            for a, z, words, wt in PE:
                nba.add("playoff_" + col, f"Name a player with {v}+ {label} in an NBA playoff game {words}", cut(P[P[col] >= v], a, z), pr, PTIP, weight=wt, order=col)
                nba.add("finals_game", f"Name a player with {v}+ {label} in an NBA Finals game {words}", cut(F[F[col] >= v], a, z), pr, "NBA Finals games only.", weight=wt, order=col)
                for tm, g in cut(P[P[col] >= v], a, z).groupby("team_display_name"):
                    nba.add("playoff_team", f"Name a player with {v}+ {label} in a playoff game for the {tm} {words}", g, pr, PTIP + NOTE, team=tm, order=col)
            for a, z, words, wt in RE:
                nba.add("regular_" + col, f"Name a player with {v}+ {label} in a regular season game {words}", cut(R[R[col] >= v], a, z), pr, RTIP, weight=wt, order=col)
                for tm, g in cut(R[R[col] >= v], a, z).groupby("team_display_name"):
                    nba.add("regular_team", f"Name a player with {v}+ {label} in a regular season game for the {tm} {words}", g, pr, RTIP + NOTE, team=tm, order=col)
            for y in range(1997, 2028):
                nba.add("one_playoffs", f"Name a player with {v}+ {label} in a game in the {y} NBA playoffs", P[(P[col] >= v) & (P.season == y)], pr, PTIP, order=col)
                nba.add("one_regular", f"Name a player with {v}+ {label} in a regular season game in {Y(y)}" + (" so far" if y == 2027 else ""), R[(R[col] >= v) & (R.season == y)], pr, RTIP, order=col)
    for v in (20, 25, 35):
        for a, z, words, wt in PE:
            nba.add("finals_game", f"Name a player with {v}+ points in an NBA Finals game {words}", cut(F[F.points >= v], a, z), lambda r: f"{num(r.points)} points v {r.opp}, {dt(r)}", "NBA Finals games only.", weight=wt, order="points")
    line3 = lambda r: f"{num(r.points)} points, {num(r.rebounds)} rebounds, {num(r.assists)} assists v {r.opp}, {dt(r)}"
    for df, where, tip in [(cut(P, a, z), f"an NBA playoff game {t}", PTIP) for a, z, t, _ in PE] + [(cut(R, a, z), f"a regular season game {t}", RTIP) for a, z, t, _ in RE]:
        big = (df[["points", "rebounds", "assists"]] >= 10).all(axis=1)
        for text, m in (("a triple-double of points, rebounds and assists", big), ("30+ points, 10+ rebounds and 10+ assists", big & (df.points >= 30)), ("20+ points and 20+ rebounds", (df.points >= 20) & (df.rebounds >= 20)),
                        ("30+ points and 15+ rebounds", (df.points >= 30) & (df.rebounds >= 15)), ("40+ points and 10+ assists", (df.points >= 40) & (df.assists >= 10))):
            nba.add("combined", f"Name a player with {text} in {where}", df[m], line3, tip, weight=2, order="points")
    # "Played" needs a recorded appearance. Rows with no minutes at all are unclear, so questions that touch one are skipped.
    sure, unsure = P[P.minutes.notna()], P[P.minutes.isna() & (P.did_not_play == 0)]


    def played(template, text, keep, proof, tip, team=None, weight=1):
        a, u = sure[keep(sure)], unsure[keep(unsure)]
        if set(u.pid) <= set(a.pid):
            nba.add(template, text, a.sort_values("day"), proof, tip, team=team, weight=weight, unit="games")


    TIP = "Played means at least one appearance in a game, not just being on the bench."
    pp = lambda r: f"{r.team_display_name}, {int(r.season)} playoffs"
    for tm in sorted(P.team_display_name.unique()):
        for a, z, words, wt in PE:
            played("played_team", f"Name a player who played for the {tm} in the playoffs {words}", lambda d: (d.team_display_name == tm) & d.season.between(a, z), pp, TIP + NOTE, team=tm)
    isfin = lambda d: pd.Series([tm in fin[y] and op in fin[y] for tm, op, y in zip(d.team_id, d.opponent_team_id, d.season)], index=d.index, dtype=bool)
    iswin = lambda d: isfin(d) & pd.Series([champ[y] == tm for tm, y in zip(d.team_id, d.season)], index=d.index, dtype=bool)
    fp = lambda r: f"{r.team_display_name}, {int(r.season)} Finals"
    for a, z, words, wt in PE:
        played("finals", f"Name a player who played in the NBA Finals {words}", lambda d: isfin(d) & d.season.between(a, z), fp, TIP, weight=wt)
        played("finals", f"Name a player who played in an NBA Finals for the winning team {words}", lambda d: iswin(d) & d.season.between(a, z), fp, TIP, weight=wt)
    for y in range(1997, 2027):
        # Name both teams, champions first, so the prompt says who was playing.
        tms = P[(P.season == y) & P.team_id.isin(fin[y])].drop_duplicates("team_id").set_index("team_id").team_display_name
        pair = [tms[champ[y]]] + [tms[t] for t in tms.index if t != champ[y]]
        played("finals", f"Name a player who played in the {y} NBA Finals, {pair[0]} v {pair[1]}", lambda d: isfin(d) & (d.season == y), fp, TIP, weight=2)
        for tm in pair:
            played("finals_team", f"Name a player who played for the {tm} in the {y} NBA Finals", lambda d: isfin(d) & (d.season == y) & (d.team_display_name == tm), fp, TIP, team=tm, weight=2)
    gp = R[R.minutes > 0].groupby(["pid", "season"]).agg(g=("game_id", "nunique"), **{c: (c, "sum") for c, *_ in STAT}).reset_index()
    for col, label, marks in (("points", "points", [20, 25, 15]), ("rebounds", "rebounds", [10, 8]), ("assists", "assists", [7, 5, 8]), ("blocks", "blocks", [1.5, 2]), ("steals", "steals", [1.5])):
        for v in marks:
            x = gp[(gp.g >= 40) & (gp[col] / gp.g >= v)].assign(avg=lambda d: d[col] / d.g)
            pr = lambda r, u=label: f"{r.avg:.1f} {u} a game in {Y(int(r.season))}"
            for a, z, words, wt in PE:
                nba.add("season_average", f"Name a player who averaged {v}+ {label} in a regular season {words}", cut(x, a, z), pr, "At least 40 games played in the season.", weight=wt, order="avg")
            for y in range(1997, 2027):
                nba.add("season_average", f"Name a player who averaged {v}+ {label} in the {Y(y)} regular season", x[x.season == y], pr, "At least 40 games played in the season.", order="avg")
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
    squad, born, told = {}, {}, set()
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
    G26, A26 = [], []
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
            A26 += [base | dict(pid=find(tm[k], n), team_name=tm[k]) for n in on + [x["on"] for x in m["lineup"][k].get("subs", [])]]
    A26 = pd.DataFrame(A26).drop_duplicates(["match_id", "pid"])
    print("World Cup 2026:", A26.match_id.nunique(), "matches,", len(G26), "goals,", A26.pid.nunique(), "players used,", linked, "squad players matched to earlier World Cups")
    goals, apps = pd.concat([goals, pd.DataFrame(G26)], ignore_index=True), pd.concat([apps, A26], ignore_index=True)
    goals = goals[goals.own_goal == 0].copy()
    goals["season"] = goals.tournament_id.str[-4:].astype(int)
    apps["season"] = apps.tournament_id.str[-4:].astype(int)
    one = lambda s: s.replace({"West Germany": "Germany"})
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
    GT = "Men's World Cups up to 2026. Own goals and shootout goals do not count."
    AT = "Men's World Cups only. Played means at least one appearance in a match."
    the = lambda c: f"the {c}" if c in ("Netherlands", "United States", "Soviet Union", "Republic of Ireland", "Czech Republic", "United Arab Emirates") else c
    ger = lambda c: " West Germany counts as Germany." if c == "Germany" else ""
    pg = lambda r: f"v {r.opp}, {r.season}, {r.minute_label}"
    FE = [(1930, 2026, "up to 2026", 3), (2020, 2026, "in the 2020s (2022 and 2026)", 3), (2010, 2018, "in the 2010s (2010, 2014 and 2018)", 3), (2000, 2006, "in the 2000s (2002 and 2006)", 3), (1990, 1998, "in the 1990s (1990, 1994 and 1998)", 2),
          (1982, 1986, "in the 1980s (1982 and 1986)", 2), (1970, 1978, "in the 1970s (1970, 1974 and 1978)", 1), (1930, 1966, "from 1930 to 1966", 1)]
    pm = goals.groupby(["pid", "match_id"]).agg(n=("goal_id", "size"), season=("season", "first"), opp=("opp", "first"), side=("side", "first")).reset_index()
    pt = goals.groupby(["pid", "season"]).agg(n=("goal_id", "size"), side=("side", "first")).reset_index()
    pc = goals.groupby("pid").agg(n=("goal_id", "size"), side=("side", "last"), a=("season", "min"), season=("season", "max")).reset_index()
    KO = {"round of 32", "semi-finals", "final", "round of 16", "quarter-finals", "third-place match"}
    for a, z, words, wt in FE:
        span = f"at the World Cup {words}" if words != "up to 2026" else "at the World Cup, up to 2026"
        fb.add("match_hat_trick", f"Name a player who scored 3+ goals in a match {span}", cut(pm[pm.n >= 3], a, z), lambda r: f"{r.n} goals v {r.opp}, {r.season}", GT, weight=wt, order="n")
        fb.add("match_brace", f"Name a player who scored 2+ goals in a match {span}", cut(pm[pm.n >= 2], a, z), lambda r: f"{r.n} goals v {r.opp}, {r.season}", GT, weight=wt, order="n")
        for v in (5, 4, 6, 3):
            fb.add("tournament_goals", f"Name a player who scored {v}+ goals in a single World Cup {words}", cut(pt[pt.n >= v], a, z), lambda r: f"{r.n} goals in {r.season} for {r.side}", GT, weight=wt, order="n")
        fb.add("final_goal", f"Name a player who scored in a World Cup final {words}", cut(goals[goals.stage_name == "final"], a, z), pg, GT + " 1950 had no final match.", weight=wt)
        fb.add("semi_goal", f"Name a player who scored in a World Cup semi-final {words}", cut(goals[goals.stage_name == "semi-finals"], a, z), pg, GT, weight=wt)
        fb.add("knockout_goal", f"Name a player who scored in a World Cup knockout match {words}", cut(goals[goals.stage_name.isin(KO)], a, z), pg, GT + " The third-place match counts.", weight=wt)
        fb.add("penalty_goal", f"Name a player who scored a penalty in a World Cup match {words}", cut(goals[goals.penalty == 1], a, z), pg, GT, weight=wt)
        fb.add("late_goal", f"Name a player who scored in extra time of a World Cup match {words}", cut(goals[goals.match_period.str.contains("extra time")], a, z), pg, GT, weight=wt)
    for v in (5, 6, 8, 10):
        fb.add("career_goals", f"Name a player with {v}+ World Cup goals in their career, up to 2026", pc[pc.n >= v], lambda r: f"{r.n} goals for {r.side}, {r.a} to {r.season}" if r.a != r.season else f"{r.n} goals for {r.side} in {r.season}", GT, weight=3, order="n")
    two = goals.groupby("pid").season.nunique()
    for v in (3, 4):
        ids = two[two >= v].index
        fb.add("career_goals", f"Name a player who scored at {v} or more different World Cups, up to 2026", pc[pc.pid.isin(ids)], lambda r: f"{r.n} goals for {r.side}, {r.a} to {r.season}", GT, weight=3, order="n")
    for c in sorted(goals.side.unique()):
        G = goals[goals.side == c]
        for a, z, words, wt in FE[1:]:
            fb.add("country_goal", f"Name a player who scored for {the(c)} at the World Cup {words}", cut(G, a, z), pg, GT + ger(c), team=c)
            fb.add("country_played", f"Name a player who played for {the(c)} at the World Cup {words}", cut(apps[apps.side == c], a, z), lambda r: f"{r.match_name}, {r.season}", AT + ger(c), team=c) if a >= 1970 else None
        fb.add("country_goal", f"Name a player who scored for {the(c)} at the World Cup, up to 2026", G, pg, GT + ger(c), team=c, weight=2)
        fb.add("country_knockout", f"Name a player who scored for {the(c)} in a World Cup knockout match, up to 2026", G[G.stage_name.isin(KO)], pg, GT + ger(c) + " The third-place match counts.", team=c)
        fb.add("against_country", f"Name a player who scored against {the(c)} at the World Cup, up to 2026", goals[one(goals.opp) == c], pg, GT + ger(c), team=c)
    for y in sorted(goals.season.unique()):
        fb.add("year_goal", f"Name a player who scored at the {y} World Cup", goals[goals.season == y], pg, GT, weight=2 if y > 1990 else 1)
    for (c, y), g in apps.groupby(["side", "season"]):
        fb.add("country_year", f"Name a player who played for {the(c)} at the {y} World Cup", g, lambda r: f"{r.match_name}, {r.match_date[:4]}", AT + ger(c), team=c)
    ap = apps[apps.stage_name == "final"]
    for a, z, words, wt in [(1970, 2026, "from 1970 to 2026", 3)] + FE[1:-1]:
        fb.add("final_played", f"Name a player who played in a World Cup final {words}", cut(ap, a, z), lambda r: f"{r.match_name}, {r.season}", AT, weight=wt)
    for y, g in ap.groupby("season"):
        fb.add("final_played", f"Name a player who played in the {y} World Cup final, {g.match_name.iloc[0].replace(' vs ', ' v ')}", g, lambda r: f"{r.team_name}, {r.season} final", AT, weight=2)
        for c, x in g.groupby("team_name"):
            fb.add("final_team", f"Name a player who played for {the(c)} in the {y} World Cup final", x, lambda r: f"{r.team_name}, {r.season} final", AT, team=one(pd.Series([c]))[0], weight=2)
    fb.save()


if __name__ == "__main__":
    jobs = [Process(target=f, name=n) for n, f in (("nfl", build_nfl), ("nba", build_nba), ("football", build_football)) if len(sys.argv) < 4 or n in sys.argv[3:]]
    for j in jobs:
        j.start()
    for j in jobs:
        j.join()
    sys.exit(any(j.exitcode for j in jobs))
