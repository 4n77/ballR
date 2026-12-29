"""Builds the preview's question bank from the seasons coverage.json marks ready.

Every answer list is the full result of a query. Lists are never cut: a question with too many or
too few answers is dropped instead. Usage: python3 -I build_bank.py <data dir> <out dir> [nfl] [nba] [football]
"""
import difflib
import glob
import hashlib
import html
import json
import re
import sys
import unicodedata
from multiprocessing import Process
from pathlib import Path

import numpy as np
import pandas as pd

D, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
MIN, MAX = 5, 2500
# What each template is about. The page mixes these, so a dive is not all stat lines. Anything not here is "Big games".
KIND = {k: v for v, ks in {
    "Played for": "played_team played_both team_many team_long one_club position_team position_both height",
    "Teammates": "mate mate_era mate_both mate_star mate_team mate_position",
    "Leaders": "league_leader team_leader team_top career season_average season_passing season_rushing season_receiving season_receptions team_season",
    "All-Stars and awards": "award award_team allstar_ever",
    "Finals and titles": "finals finals_team finals_year title_team title_with finals_versus titles_many superbowl final_played final_team final_bench final_goal",
    "Touchdowns": "team_td team_both playoff_td coach_td game_td playoff_td",
    "Draft": "draft_top draft_position draft_college draft_team draft_qb draft_hof",
    "Quarterbacks": "qb_team qb_beat qb_teams qb_playoff qb_both qb_not_first",
    "Coaches and managers": "coach_team coach_era coach_playoff coach_beat coach_teams manager_country manager_era",
    "Name the team": "which_team which_team_won which_team_draft which_team_beat",
    "Name the country": "which_country which_country_beat which_country_era",
    "Name the college": "which_college which_college_team",
    "Colleges and birthplaces": "college college_team born born_team",
    "Names": "first_name surname_is initials",
    "World Cup squads": "country_played country_keeper country_position country_squad squads_many squads_both",
    "World Cup goals": "country_goal match_hat_trick match_brace tournament_goals career_goals",
    "World Cup moments": "semi_goal penalty_goal late_goal knockout_goal country_knockout against_country shootout_miss shootout_goal sent_off own_goal",
}.items() for k in ks.split()}


# The years a prompt covers sit on their own line under it, so the prompt itself stays short.
SPANS = [(r",? \((since|up to) ((?:19|20)[^)]*)\)", lambda m: f"{m[1].capitalize()} {m[2]}"), (r",? \(((?:19|20)\d\d[^)]*)\)", r"\1"), (r",? since (?:the )?((?:19|20)\d\d(?:-\d\d)?)(?: season)?(?![\d-])", r"Since \1"),
         (r",? up to ((?:19|20)\d\d)", r"Up to \1"), (r",? from ((?:19|20)\d\d(?:-\d\d)?) to ((?:19|20)\d\d(?:-\d\d)?)", r"\1 to \2")]


def split_years(text):
    span = None
    for pat, out in SPANS:
        if m := re.search(pat, text):
            assert not span, text
            span, text = out(m) if callable(out) else m.expand(out), text[:m.start()] + text[m.end():]
    return text, span


# A Utah player could be a Jazz player, so these colleges get their full name in a prompt.
CITY_U = re.compile(r"\b(from|an?) (Arizona|Cincinnati|Colorado|Detroit|Houston|Indiana|Memphis|Miami|Minnesota|New Orleans|Pittsburgh|San Francisco|Tennessee|Utah|Washington)\b(?! State| Tech| \(| St)")


def tier(i, n):
    """How deep the answer in place i of n takes you. The page and the tests use the same rule (matcher.js)."""
    x = (i + 0.5) / n
    return 4 if i == n - 1 else 0 if x < .15 else 1 if x < .45 else 2 if x < .75 else 3


class Row(dict):
    __getattr__ = dict.__getitem__


class Bank:
    def __init__(self, sport, names, fame, alias=None, shift=0):
        self.shift = shift  # NBA seasons are numbered by the year they end, but belong to the decade they start in
        self.sport, self.fame, self.alias = sport, fame, alias or {}
        self.names = {p: " ".join(n.split()) for p, n in names.items() if isinstance(n, str) and n.strip()}
        self.q, self.hashes, self.texts, self.dropped = {}, set(), set(), {}
        self.limits, self.pools, self.past = None, {}, {}

    def renames(self, keys, since):
        """The line that says which former names count, left out when every answer came after the new name."""
        out = []
        for k in keys:
            shown, olds = self.past.get(k, ("", []))
            olds = list(dict.fromkeys(n for n, last in olds if last >= since))[-3:]
            if olds:
                all_ = "the " + olds[0] if len(olds) == 1 else ", ".join(f"the {x}" for x in olds[:-1]) + f" and the {olds[-1]}"
                out.append(f"Formerly {all_}, who count too." if len(keys) == 1 else f"{all_[0].upper()}{all_[1:]} count as {shown}.")
        return " ".join(out)

    def gate(self, known, star, pools=None, renown=None):
        """known, star: how many of the best known people count as known and as stars. pools: how many teams there are."""
        self.limits, self.pools = (known, star), pools or {}
        self.renown = renown or self.fame
        self.group = lambda p: p[0] if isinstance(p, str) and p[1:2] == ":" else ""
        self.place = {}
        groups = {}
        for p in self.names:
            groups.setdefault(self.group(p), []).append(p)
        for g, ps in groups.items():
            for i, p in enumerate(sorted(ps, key=lambda p: -self.renown.get(p, 0))):
                self.place[p] = i / 8 if g == "c" else i  # there are far fewer coaches than players

    def good(self, times, noun):
        """A question has to be one you can blurt an answer to, and not one that nearly every team fits."""
        if noun in self.pools:
            return "most fit" if len(times) > .45 * self.pools[noun] else ""
        if noun or not self.limits:
            return ""
        if times.index[0] not in self.place:  # coaches and the like are added later
            self.gate(*self.limits, self.pools, self.renown)
        spots = [self.place.get(p, 1e9) for p in times.index]
        if sum(s < self.limits[0] for s in spots) < 3 or min(spots) >= self.limits[1]:
            return "too obscure"
        return ""

    def add(self, template, text, ev, proof, tip="", team=None, weight=1, order=None, unit="times", noun=None, mix=.75):
        """ev: one row per qualifying event with a 'pid' column, best event first once sorted by 'order'."""
        if "college" in template:
            text = CITY_U.sub(lambda m: ("from the " if m[1] == "from" else "a ") + f"University of {m[2]}" if m[2] != "Indiana" else f"{m[1]} Indiana University", text)
        if not len(ev):
            return
        times = ev.pid.value_counts()
        n = len(times)
        if not MIN <= n <= MAX:
            return
        key = (template, hashlib.sha1("|".join(sorted(map(str, times.index))).encode()).hexdigest())
        if key in self.hashes:  # same template, same answers: the simpler question was added first
            return
        if int(ev.season.max()) - self.shift < 1990:  # nothing that is only about the 1980s or earlier
            return
        if why_not := self.good(times, noun):
            self.dropped.setdefault((why_not, template), []).append((text, n))
            return
        self.hashes.add(key)
        tip = re.sub(r"\{was:([^}]*)\}", lambda m: self.renames(m[1].split("|"), int(ev.season.min())), tip)
        text, span = split_years(text)
        if span and self.sport == "football":
            span = span.replace("Up to", "1930 to")
        same = text in self.texts  # the same words for another year
        assert (text, span) not in self.texts, text
        self.texts |= {text, (text, span)}
        # Obviousness: mostly fame, partly how often the player did this.
        f = np.array([self.fame.get(p, 0) for p in times.index], float)
        rank = lambda v: pd.Series(v).rank(pct=True).to_numpy()
        score = mix * rank(f) + (1 - mix) * rank(times.to_numpy()) + 1e-6 * f
        ranked = [times.index[i] for i in np.argsort(-score, kind="stable")]
        rows = []
        for i, p in enumerate(ranked):
            rows.append([p, tier(i, n), int(times[p])])

        def finish():  # the proofs
            best = (ev.sort_values(order, ascending=False, kind="stable") if order else ev).drop_duplicates("pid")
            why = {r["pid"]: proof(Row(r)) for r in best.to_dict("records")}
            return [[p, t, why[p] + (f" ({k} {unit})" if k > 1 and unit else "")] for p, t, k in rows]

        qid = hashlib.sha1(f"{self.sport}|{text}{span if same else ''}".encode()).hexdigest()[:10]
        # Era: a decade when every qualifying event is in it, else none.
        first, final = int(ev.season.min()) - self.shift, int(ev.season.max()) - self.shift
        era = f"{final // 10 * 10}s" if first // 10 == final // 10 else ""
        self.q.setdefault(template, []).append(dict(id=qid, e=era, s=self.sport, t=template, q=text, y=span, tip=tip.strip(), team=team, k=KIND.get(template, "Big games"), n=noun, w=weight, h=key[1][:10], a=finish()))

    def entity(self, pid, name, alias=(), fame=0):
        """Something that is not a player: a team, a coach, a country or a college."""
        if pid not in self.names:
            self.names[pid], self.fame[pid] = name.replace("\u2013", "-"), fame
            if alias := [a for a in alias if a != name]:
                self.alias[pid] = alias
        return pid

    def save(self):
        out = []
        for qs in self.q.values():
            out += qs
        ids = {}
        people = []
        # Everyone in the sport is listed, best known first, so spelling help can look at real names and not at the answers.
        who = {"": "player", "c": "coach", "t": "team", "u": "college", "n": "country"}
        kind = lambda p: p[0] if isinstance(p, str) and p[1:2] == ":" and p[0] in who else ""
        groups = {}
        for g, label in who.items():
            mine = sorted((p for p in self.names if kind(p) == g), key=lambda p: -self.fame.get(p, 0))
            if mine:
                groups[label] = [len(people), len(people) + len(mine)]
            for p in mine:
                ids[p] = len(people)
                people.append([self.names[p]] + self.alias.get(p, []))
        for q in out:
            q["a"] = [[ids[p], t, pr] for p, t, pr in q["a"]]
        # The page loads one light index, then only the answer file a question needs.
        line = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
        proofs = [x[2] for q in out for x in q["a"]]
        count = {}
        for x in proofs[::7]:
            for w in re.findall(r"[A-Z][\w.&'-]+(?: [A-Z0-9][\w.&'-]+)+", x):
                count[w] = count.get(w, 0) + 1
        # Long names that come up a lot (team names, mostly) are swapped for one character in the answer files.
        words = sorted(sorted(count, key=lambda w: -count[w] * len(w))[:900], key=lambda w: (-len(w), w))
        code = {w: chr(0xE000 + i) for i, w in enumerate(words)}
        swap = re.compile("|".join(map(re.escape, words)) or "(?!)")
        table = {k: sorted({str(q[k] or "") for q in out}) for k in ("t", "y", "tip", "team", "k", "e", "n")}
        at = {k: {v: i for i, v in enumerate(vs)} for k, vs in table.items()}
        for f in OUT.glob(f"{self.sport}-*.json"):
            f.unlink()
        rows, part, size, n = [], [], 0, 0

        def flush():
            nonlocal part, size, n
            (OUT / f"{self.sport}-a{n}.json").write_text("{\n" + ",\n".join(part) + "\n}\n")
            part, size, n = [], 0, n + 1

        for q in out:
            assert [x[1] for x in q["a"]] == [tier(i, len(q["a"])) for i in range(len(q["a"]))]
            text = f'"{q["id"]}":' + line([[x[0] for x in q["a"]], [swap.sub(lambda m: code[m[0]], x[2]) for x in q["a"]]])
            if part and size + len(text.encode()) > 260_000:
                flush()
            rows.append([q["id"], q["q"], q["h"][:8], q["w"], n, len(q["a"])] + [at[k][str(q[k] or "")] for k in table])
            part.append(text)
            size += len(text.encode())
        flush()
        (OUT / f"{self.sport}-people.json").write_text("[\n" + ",\n".join(map(line, people)) + "\n]\n")
        (OUT / f"{self.sport}-index.json").write_text(line(dict(words=words, groups=groups, **table))[:-1] + ',"q":[\n' + ",\n".join(map(line, rows)) + "\n]}\n")
        print(self.sport, "answer files", n)
        print(self.sport, "questions", len(out), "templates", len(self.q), "generated", sum(map(len, self.q.values())), "people", len(people))
        print("  eras", pd.Series([q["e"] or "all time" for q in out]).value_counts().to_dict())
        for t, qs in self.q.items():
            print("  ", t, len(qs), "|", qs[0]["q"])
        for (why, t), xs in sorted(self.dropped.items()):
            print("   dropped,", why, "|", t, len(xs), "|", xs[len(xs) // 2])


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


an = lambda t: "an" if t[0] in "AEIO" or t in ("LSU", "NC State", "N.C. State", "SMU", "UNLV", "LA Clippers") else "a"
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
                SF="San Francisco 49ers", STL="St. Louis Rams", TB="Tampa Bay Buccaneers", TEN="Tennessee Titans", WAS="Washington Commanders")
    # Teams go by today's name. Games under a former name, in any city, count for the same team.
    PAST = {"LA": [("Los Angeles Rams", 1994), ("St. Louis Rams", 2015)], "LAC": [("San Diego Chargers", 2016)], "LV": [("Oakland Raiders", 1981), ("Los Angeles Raiders", 1994), ("Oakland Raiders", 2019)], "TEN": [("Houston Oilers", 1996), ("Tennessee Oilers", 1998)],
            "ARI": [("St. Louis Cardinals", 1987), ("Phoenix Cardinals", 1993)], "IND": [("Baltimore Colts", 1983)], "NE": [("Boston Patriots", 1970)], "WAS": [("Washington", 2021)]}
    FRS = sorted(c for c in TEAM if c not in ("OAK", "SD", "STL"))
    then = lambda c, y: next((n for n, last in PAST.get(c, []) if y <= last), TEAM[c])
    was = lambda *cs: "{was:" + "|".join(cs) + "}"
    who = nick = lambda c: "the " + TEAM[c].rsplit(" ", 1)[1]
    # Stats files use today's code in every season. Put the name of the time back.
    w["club"] = w.team
    for now, old, moved in (("LA", "STL", 2016), ("LAC", "SD", 2017), ("LV", "OAK", 2020)):
        w.loc[(w.team == now) & (w.season < moved), "club"] = old
    w["fr"], w["ofr"] = w.team, w.opponent_team.replace({"STL": "LA", "SD": "LAC", "OAK": "LV"})
    assert set(w.fr.dropna()) == set(FRS) == set(w.ofr.dropna()), set(w.ofr.dropna()) ^ set(FRS)
    nfl.past = {c: (who(c), [(n, y) for n, y in x if n not in ("Los Angeles Rams", "Washington")]) for c, x in PAST.items()}
    reg = w[(w.kind == "REG") & (w.season >= 2001)].rename(columns={"player_id": "pid"})
    po = w[w.kind != "REG"].rename(columns={"player_id": "pid"})
    ROUND = dict(WC="Wild Card", DIV="Divisional", CON="Conference Championship", SB="Super Bowl")


    def when(r):
        return f"Week {int(r.week)} {int(r.season)}" if r.kind == "REG" else f"{ROUND[r.kind]}, {int(r.season)} season"


    stop = {**year.to_dict(), **{p: g for p, g in end.items()}}
    # For the check on whether a question is answerable, players from the 1990s keep nearly all of their name.
    def regate():
        full_ = lambda p: nfl.fame[p] / max(1 - min(max(2026 - stop.get(p, 2026), 0), 40) / 130, .1) * (1 - min(max(2026 - stop.get(p, 2026), 0), 60) / 260)
        nfl.gate(known=1200, star=400, pools=dict(team=32), renown={p: full_(p) if not str(p).startswith(("c:", "t:", "u:")) else nfl.fame[p] for p in nfl.fame})

    regate()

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
    sea = reg.groupby(["pid", "season"])[["passing_yards", "passing_tds", "rushing_yards", "rushing_tds", "receptions", "receiving_yards", "receiving_tds", "def_sacks", "def_interceptions"]].sum().reset_index()
    for text, m, pr in [
        ("threw a touchdown and caught one", (allg.passing_tds >= 1) & (allg.receiving_tds >= 1), lambda r: f"threw {num(r.passing_tds)}, caught {num(r.receiving_tds)}, {when(r)}"),
        ("ran in a touchdown and caught one", (allg.rushing_tds >= 1) & (allg.receiving_tds >= 1), lambda r: f"ran in {num(r.rushing_tds)}, caught {num(r.receiving_tds)}, {when(r)}"),
        ("threw for 100+ yards and ran for 100+ yards", (allg.passing_yards >= 100) & (allg.rushing_yards >= 100), lambda r: f"{num(r.passing_yards)} passing, {num(r.rushing_yards)} rushing, {when(r)}")]:
        for a, b, words, wt in ERAS:
            nfl.add("combined", f"Name a player who {text} in the same NFL game {words}", cut(allg[m], a, b), pr, BOTH, weight=wt)

    DT = "Supplemental drafts do not count."
    PK = lambda r: f"Round {int(r['round'])}, pick {int(r.pick)}, {int(r.season)}"
    SCH = lambda c: (c[:-4] + " State" if c.endswith(" St.") else c).replace(" (FL)", "")
    DN = dict(GNB="GB", KAN="KC", NWE="NE", NOR="NO", SFO="SF", TAM="TB", RAM="LA", RAI="LV", SDG="LAC", PHO="ARI", CRD="ARI", OTI="TEN", OAK="LV", STL="LA", LAR="LA", LVR="LV", SD="LAC", BOS="NE", CLT="IND", RAV="BAL", HTX="HOU")
    START = {"BAL": 1996, "CAR": 1995, "JAX": 1995, "HOU": 2002}  # first draft
    DE = [(1980, None, "since 1980", 3), (1990, 1999, "in the 1990s", 3), (2000, 2009, "in the 2000s", 3), (2010, 2019, "in the 2010s", 3), (2020, None, f"in the 2020s, up to {int(draft.season.max())}", 3)]
    r1 = draft[draft["round"] == 1]
    for a, b, words, wt in DE:
        nfl.add("draft_top", f"Name a No. 1 pick in the NFL draft {words}", cut(draft[draft.pick == 1], a, b), PK, DT, weight=wt)
        nfl.add("draft_top", f"Name a top-five pick in the NFL draft {words}", cut(draft[draft.pick <= 5], a, b), PK, DT, weight=wt)
        for p, nm in dict(QB="quarterback", RB="running back", WR="wide receiver", TE="tight end").items():
            nfl.add("draft_position", f"Name a {nm} picked in the first round of the NFL draft {words}", cut(r1[r1.position == p], a, b), PK, DT, weight=wt)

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
    T["club"], T["opp"] = T.club.replace({"RAI": "OAK"}), T.opp.replace({"RAI": "OAK"})
    T["won"], T["fr"], T["ofr"] = T.pts > T.opts, T.club.replace(FR), T.opp.replace(FR)
    big = T[T.kind != "REG"].groupby("fr").size()
    for c in sorted(T.fr.unique()):
        nm = TEAM[c]
        nfl.entity(f"t:{c}", nm, OLD.get(c, []) + [nm.rsplit(" ", 1)[0]], int(big.get(c, 0)))
    spell = T.groupby("coach").agg(n=("game_id", "size"), y=("season", "max"), p=("kind", lambda k: (k != "REG").sum()))
    for c, x in spell.iterrows():
        nfl.entity(f"c:{c}", c, ["Jim Mora"] if c.startswith("Jim Mora") else [], (x.n + 6 * x.p) * (1 - (2026 - x.y) / 40))
    span = lambda a, b: f"{a}" if a == b else f"{a} to {b}"
    C, QB = T.assign(pid="c:" + T.coach), T.assign(pid=T.qb)
    QT, CT = "Starting quarterbacks only. Regular season or playoffs.", "Interim coaches count."
    TT = "A moved or renamed team counts as one team."
    DEC = [(2020, None, "in the 2020s"), (2010, 2019, "in the 2010s"), (2000, 2009, "in the 2000s")]
    at = lambda r: f"{TEAM[r.club]}, {r.season}"
    v_ = lambda r: f"{TEAM[r.club]} beat {TEAM[r.opp]}, {'Week ' + str(r.week) if r.kind == 'REG' else ROUND[r.kind]}, {r.season}"
    for c in FRS:
        q, k = QB[QB.fr == c], C[C.fr == c]
        nfl.add("qb_team", f"Name a quarterback who has started a game for {who(c)} since 1999", q, at, was(c) + " " + QT, team=c, weight=2, unit="starts")
        nfl.add("coach_team", f"Name a head coach of {who(c)} since 1999", k, at, was(c) + " " + CT, team=c, weight=2, unit="games")
        for a, b, words in DEC:
            nfl.add("qb_team", f"Name a quarterback who started a game for {who(c)} {words}", cut(q, a, b), at, was(c) + " " + QT, team=c, unit="starts")
    for c in sorted(T.fr.unique()):
        nfl.add("qb_beat", f"Name a quarterback who has beaten {who(c)} in the playoffs since the 1999 season", QB[(QB.ofr == c) & QB.won & (QB.kind != "REG")], v_, was(c) + " Starting quarterbacks only.", team=c)
        nfl.add("coach_beat", f"Name a head coach who has beaten {who(c)} in the playoffs since the 1999 season", C[(C.ofr == c) & C.won & (C.kind != "REG")], v_, was(c), team=c)
        nfl.add("which_team_beat", f"Name a team that has knocked {who(c)} out of the playoffs since the 1999 season", T[(T.ofr == c) & T.won & (T.kind != "REG")].assign(pid=lambda d: "t:" + d.fr), v_, was(c) + " " + TT, team=c, noun="team")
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
    pairs = [(a, b) for i, a in enumerate(FRS) for b in FRS[i + 1:]]
    clubs_q = QB.groupby("fr").pid.agg(set)
    for a, b in pairs:
        both = clubs_q[a] & clubs_q[b]
        nfl.add("qb_both", f"Name a quarterback who has started for both {who(a)} and {who(b)} since 1999", QB[QB.pid.isin(both) & QB.fr.isin([a, b])], lambda r: qclubs[r.pid], was(a, b) + " " + QT, team=a, unit="")
    # What a player did for a team, without the numbers
    al = allg
    did_for = lambda r: f"{TEAM[r.club]}, {int(r.season)}"
    ACT = [("scored a touchdown", al.td >= 1), ("caught a pass", al.receptions >= 1), ("thrown a touchdown pass", al.passing_tds >= 1), ("made an interception", al.def_interceptions >= 1)]
    AT_ = BOTH
    for text, m in ACT:
        X = al[m]
        sets = X.groupby("fr").pid.agg(set)
        for a, b in pairs:
            both = sets.get(a, set()) & sets.get(b, set())
            if len(both) >= MIN:
                nfl.add("team_both", f"Name a player who has {text} for both {nick(a)} and {nick(b)} since 2001", X[X.pid.isin(both) & X.fr.isin([a, b])], did_for, was(a, b) + " " + AT_, team=a, unit="games")
        for c in FRS:
            for a, b, words, wt in ERAS:
                if text == "scored a touchdown" or a in (2010, 2020):
                    nfl.add("team_td", f"Name a player who {text.replace('thrown', 'threw') if a != 2001 or b else 'has ' + text} for {who(c)} {words}", cut(X[X.fr == c], a, b), did_for, was(c) + " " + AT_, team=c, weight=2 if text == "scored a touchdown" and not b else 1, unit="games")
        n = X.groupby("pid").team.nunique()
        for v in (4, 5, 6, 7):
            nfl.add("team_many", f"Name a player who has {text} for {v}+ teams since 2001", X[X.pid.isin(n[n >= v].index)], lambda r: f"last for {TEAM[r.club]}, {int(r.season)}", AT_ + " A moved team counts as one team.", weight=2, order="season", unit="games")
    # Teammates: caught a pass in a game this quarterback started for the same team
    MQ = "{} must have been the starting quarterback that day."
    got = al[al.receptions >= 1].merge(T[T.season >= 2001].assign(team=lambda d: d.fr)[["game_id", "team", "qb", "coach"]], on=["game_id", "team"])
    assert len(got) == (al.receptions >= 1).sum()
    known_qb = sorted(stars.index[:120], key=lambda q: -nfl.fame[q])[:60]
    for i, q in enumerate(known_qb):
        X = got[(got.qb == q) & (got.pid != q)]
        nfl.add("mate", f"Name a player who has caught a pass on {an(names[q])} {names[q]} team since 2001", X, did_for, MQ.format(names[q]), team=names[q], weight=2, unit="games")
        for a, b, words, wt in ERAS[1:]:
            if i < 30 and len(X) and (X.season.min() < a or X.season.max() > (b or 9999)):
                nfl.add("mate_era", f"Name a player who caught a pass on {an(names[q])} {names[q]} team {words}", cut(X, a, b), did_for, MQ.format(names[q]), team=names[q], unit="games")
    scored = al[al.td >= 1].merge(T.assign(team=T.fr)[["game_id", "team", "coach"]], on=["game_id", "team"])
    for c in spell.sort_values("n", ascending=False).index[:45]:
        nfl.add("coach_td", f"Name a player who has scored a touchdown for {an(c)} {c} team since 2001", scored[scored.coach == c], did_for, f"{c} must have been the head coach that day. " + TDT, team=c, unit="games")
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
    DF = {**{c: c for c in FRS}, **DN, "RAM": "LA", "RAI": "LV", "SDG": "LAC", "PHO": "ARI", "CRD": "ARI", "ARI": "ARI", "OTI": "TEN", "TEN": "TEN", "OAK": "LV", "STL": "LA", "LAR": "LA", "LVR": "LV", "LAC": "LAC", "SD": "LAC", "BOS": "NE", "CLT": "IND", "RAV": "BAL", "HTX": "HOU"}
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
    for c in FRS:
        s0 = START.get(c, 1980)
        X = dr[(dr.fr == c) & (dr.season >= s0) & (dr["round"] == 1)]
        nfl.add("which_college_team", f"Name a college {who(c)} have drafted from in the first round since {s0}", X.assign(pid=X.school), lambda r: f"{r.pfr_player_name}, {r.season}", was(c) + " " + DT, team=c, noun="college")
    # ---------------------------------------------------------------- Rosters since 1990
    fan = pd.read_csv(D / "nfl_kaggle" / "fantasy_data.csv", low_memory=False)
    pfr = {**dict(zip(draft.pfr_player_id, draft.pid)), **dict(zip(pl.pfr_id, pl.gsis_id))}
    flat = lambda n: re.sub("[^a-z]", "", re.sub(r"\b(jr|sr|ii|iii|iv)\b\.?", "", str(n).lower()))
    byname, birth = {}, {}
    for p, n in nfl.names.items():
        byname.setdefault(flat(n), []).append(p)
    for p, n, d_ in zip(pl.gsis_id, pl.display_name, pl.birth_date):
        birth.setdefault((flat(n), d_), p)
    ro = pd.concat([pd.read_csv(N / f"roster_{y}.csv", low_memory=False, usecols=["season", "team", "position", "status", "full_name", "birth_date", "gsis_id"]) for y in range(1990, 2027)])
    CODE = dict(ARZ="ARI", BLT="BAL", CLV="CLE", HST="HOU", SL="LA", STL="LA", RAM="LA", RAI="LV", OAK="LV", PHO="ARI", SD="LAC")
    ro["fr"] = ro.team.replace(CODE)
    ro.loc[(ro.team == "HOU") & (ro.season < 1997), "fr"] = "TEN"
    assert set(ro.fr) == set(FRS), set(ro.fr) ^ set(FRS)

    def who_is(n, d_, y):
        if (flat(n), d_) in birth:
            return birth[flat(n), d_]
        near = [p for p in byname.get(flat(n), []) if str(p).startswith("d") and 1970 < int(p[1:5]) <= y]  # drafted, no other number
        if near:
            return near[-1]
        p = f"r-{flat(n)}-{d_}"
        if p not in nfl.names:
            nfl.names[p] = " ".join(n.split())
        return p

    blank = ro.gsis_id.isna()
    ro["pid"] = ro.gsis_id
    ro.loc[blank, "pid"] = [who_is(n, d_, y) for n, d_, y in zip(ro[blank].full_name, ro[blank].birth_date, ro[blank].season)]
    for p, n in zip(ro.pid, ro.full_name):
        if p not in nfl.names:
            nfl.names[p] = " ".join(n.split())
    # Practice squads and summer cuts are only counted when the player got into a game.
    sn = pd.concat([pd.read_csv(N / f"snap_counts_{y}.csv", usecols=["season", "team", "pfr_player_id"]) for y in range(2013, 2027)]).drop_duplicates()
    sn["pid"], sn["fr"] = sn.pfr_player_id.map(pfr), sn.team.replace(CODE)
    games_ = pd.concat([sn[sn.pid.notna()][["pid", "season", "fr"]], w.rename(columns={"player_id": "pid"})[["pid", "season", "fr"]]]).drop_duplicates()
    ro = ro[~(ro.status.isin(["DEV", "UFA", "RFA"]) | (ro.status.isin(["CUT", "RET"]) & (ro.season >= 2012)))]
    GROUP = dict(QB="QB", RB="RB", FB="RB", HB="RB", WR="WR", TE="TE", OL="OL", T="OL", G="OL", C="OL", OT="OL", OG="OL", DL="DL", DE="DL", DT="DL", NT="DL", LB="LB", OLB="LB", MLB="LB", ILB="LB", DB="DB", CB="DB", S="DB", SS="DB", FS="DB", K="K", P="P", PK="K")
    spots = {}  # every position a player was ever listed at
    for p, x in [*zip(ro.pid, ro.position), *zip(pl.gsis_id, pl.position)]:
        if x in GROUP:
            spots.setdefault(p, set()).add(GROUP[x])
    RO = pd.concat([ro[["pid", "season", "fr"]], games_[games_.season >= 1999]]).drop_duplicates().sort_values("season", kind="stable").reset_index(drop=True)
    print("NFL player games with no team named:", RO[RO.fr.isna()].pid.map(nfl.names).tolist()[:20])
    RO = RO[RO.pid.isin(nfl.names) & RO.fr.notna()]
    print("NFL rosters since 1990:", len(RO), "player seasons,", RO.pid.nunique(), "players, added from games:", len(RO) - len(ro[["pid", "season", "fr"]].drop_duplicates()))
    for p in RO.pid.unique():
        nfl.fame.setdefault(p, 0)
    RE = [(1990, None, "since 1990", 3), (2020, None, "in the 2020s (2020 to 2026 seasons)", 3), (2010, 2019, "in the 2010s (2010 to 2019 seasons)", 3), (2000, 2009, "in the 2000s (2000 to 2009 seasons)", 3), (1990, 1999, "in the 1990s (1990 to 1999 seasons)", 3)]
    ROT = "Being on the roster for the season is enough, even if they never got on the field."
    on_ = lambda r: f"{then(r.fr, r.season)}, {int(r.season)}"
    pf = lambda a, b: "has played" if a == 1990 and not b else "played"
    POS = dict(QB="quarterback", RB="running back", WR="wide receiver", TE="tight end", OL="offensive lineman", DL="defensive lineman", LB="linebacker", DB="cornerback or safety", K="kicker")
    at_pos = {g: RO[RO.pid.isin({p for p, s in spots.items() if g in s})] for g in POS}
    for c in FRS:
        X = RO[RO.fr == c]
        for a, b, words, wt in RE:
            nfl.add("played_team", f"Name a player who {pf(a, b)} for {who(c)} {words}", cut(X, a, b), on_, was(c) + " " + ROT, team=c, weight=3, unit="seasons")
            for g, noun_ in POS.items():
                nfl.add("position_team", f"Name {'an' if g == 'OL' else 'a'} {noun_} who {pf(a, b)} for {who(c)} {words}", cut(at_pos[g][at_pos[g].fr == c], a, b), on_, was(c) + " " + ROT, team=c, weight=2 if g in ("QB", "RB", "WR", "TE") else 1, unit="seasons")
        ny = X.groupby("pid").season.nunique()
        for v in (6, 10):
            nfl.add("team_long", f"Name a player who spent {v}+ seasons with {who(c)} since 1990", X[X.pid.isin(ny[ny >= v].index)], on_, was(c) + " They do not have to be in a row. " + ROT, team=c, weight=2, unit="seasons")
    has = RO.groupby("fr").pid.agg(set)
    has_p = {g: at_pos[g].groupby("fr").pid.agg(set) for g in ("WR", "RB")}
    fpairs = [(a, b) for i, a in enumerate(FRS) for b in FRS[i + 1:]]
    first2 = {}
    for p, c, y in zip(RO.pid, RO.fr, RO.season):
        first2.setdefault(p, {}).setdefault(c, y)
    def both_(a, b):
        return lambda r: "; ".join(f"{then(c, y)}, {y}" for c, y in first2[r.pid].items() if c in (a, b))
    for a, b in fpairs:
        nfl.add("played_both", f"Name a player who has played for both {who(a)} and {who(b)} since 1990", RO[RO.pid.isin(has[a] & has[b]) & RO.fr.isin([a, b])], both_(a, b), was(a, b) + " " + ROT, team=a, weight=2, unit="")
        for g in ("WR", "RB"):
            nfl.add("position_both", f"Name a {POS[g]} who has played for both {who(a)} and {who(b)} since 1990", RO[RO.pid.isin(has_p[g][a] & has_p[g][b]) & RO.fr.isin([a, b])], both_(a, b), was(a, b) + " " + ROT, team=a, unit="")
    nt, ny = RO.groupby("pid").fr.nunique(), RO.groupby("pid").season.nunique()
    clubs_ = {p: ", ".join(TEAM[c] for c in g) for p, g in first2.items()}
    lastrow = RO.drop_duplicates("pid", keep="last")
    for v in (6, 7, 8, 9):
        nfl.add("team_many", f"Name a player who has been with {v}+ NFL teams since 1990", lastrow[lastrow.pid.isin(nt[nt >= v].index)], lambda r: clubs_[r.pid], "A moved or renamed team counts as one team. " + ROT, weight=3, unit="")
    for g, noun_ in dict(QB="quarterback", RB="running back", WR="wide receiver", TE="tight end", LB="linebacker", DB="cornerback or safety").items():
        for v in (4, 5, 6):
            nfl.add("team_many", f"Name a {noun_} who has been with {v}+ NFL teams since 1990", lastrow[lastrow.pid.isin(nt[nt >= v].index) & lastrow.pid.isin(at_pos[g].pid)], lambda r: clubs_[r.pid], "A moved or renamed team counts as one team. " + ROT, weight=2, unit="")
        one_ = lastrow[lastrow.pid.isin(ny[(ny >= 8) & (nt == 1)].index) & lastrow.pid.isin(at_pos[g].pid) & ~lastrow.pid.isin(set(ro[ro.season == 1990].pid))]
        nfl.add("one_club", f"Name a {noun_} who spent 8+ NFL seasons with only one team since 1990", one_, on_, "Players already in the league in 1990 do not count. A moved or renamed team counts as one team.", weight=3, unit="")
    dec = {y: set(RO[RO.season.between(y, y + 9)].pid) for y in (1990, 2000, 2010, 2020)}
    for x, y in ((1990, 2010), (2000, 2020), (1990, 2000), (2000, 2010), (2010, 2020)):
        for g, noun_ in {"": "player", **{k: v for k, v in POS.items() if k in ("QB", "RB", "WR", "TE", "LB", "DB", "K")}}.items():
            X = RO[RO.pid.isin(dec[x] & dec[y])]
            nfl.add("one_club", f"Name a {noun_} who was in the NFL in both the {x}s and the {y}s", X[X.pid.isin(at_pos[g].pid)] if g else X, on_, ROT, weight=3 if y - x == 20 else 2, unit="seasons")

    # Teammates: on the same roster in the same season
    famous = [p for p in sorted(nfl.fame, key=lambda p: -nfl.fame[p]) if p in first2][:230]
    grp = {k: g for k, g in RO.groupby(["fr", "season"])}
    MT = "On the same roster in the same season."
    mates = {}
    for i, p in enumerate(famous):
        nm = nfl.names[p]
        mine = RO[RO.pid == p]
        X = pd.concat([grp[k] for k in zip(mine.fr, mine.season)])
        X = X[X.pid != p].sort_values("season", kind="stable")
        mates[p] = X
        since_ = " since 1990" if p in set(ro[ro.season == 1990].pid) else ""
        nfl.add("mate", f"Name an NFL teammate of {nm}{since_}", X, on_, MT, team=nm, weight=2, unit="seasons")
        for g in ("QB", "RB", "WR", "TE") if i < 200 else ():
            Z = X[X.pid.isin(set(at_pos[g].pid))]
            nfl.add("mate_position", f"Name {'a' if g != 'OL' else 'an'} {POS[g]} who has been a teammate of {nm}{since_}", Z, on_, MT, team=nm, unit="seasons")
        for c, Z in X.groupby("fr"):
            if (mine.fr == c).sum() >= 4 and mine.fr.nunique() > 1:  # long enough for the team to mean something
                nfl.add("mate_team", f"Name a player who was a teammate of {nm} on {who(c)}{since_}", Z, on_, was(c) + " " + MT, team=nm, unit="seasons")
        if mine.fr.nunique() >= MIN:
            nfl.add("which_team", f"Name a team {nm} has been with{since_}", mine.assign(pid="t:" + mine.fr), lambda r: f"{int(r.season)}" + (f", as the {then(r.fr, r.season)}" if then(r.fr, r.season) != TEAM[r.fr] else ""), TT + " " + ROT, noun="team", mix=.3, unit="seasons", weight=2)
    skill = [p for p in famous if spots.get(p, set()) & {"QB", "RB", "WR", "TE"}][:130]
    sets_ = {p: dict(zip(mates[p].pid[::-1], zip(mates[p].fr[::-1], mates[p].season[::-1]))) for p in skill}
    lastp = lastrow.set_index("pid", drop=False)
    pairs2 = sorted(((nfl.fame[p] + nfl.fame[q], p, q) for i, p in enumerate(skill) for q in skill[i + 1:]), key=lambda x: -x[0])
    n_ = 0
    for _, p, q in pairs2:
        both = [x for x in sets_[p].keys() & sets_[q].keys() if x not in (p, q)]
        if 8 <= len(both) <= 60 and not set(mates[p].fr[mates[p].pid == q]):  # never teammates themselves
            say = lambda r, p=p, q=q: "; ".join(f"with {nfl.names[x]}, {then(*sets_[x][r.pid])}, {sets_[x][r.pid][1]}" for x in (p, q))
            nfl.add("mate_both", f"Name a player who has been a teammate of both {nfl.names[p]} and {nfl.names[q]} since 1990", lastp.loc[both].sort_index(), say, MT, team=nfl.names[p], unit="")
            n_ += 1
            if n_ == 400:
                break

    # Super Bowls: who was on the roster
    sbs = T[T.kind == "SB"]
    for won, text, tail in ((True, "was on a Super Bowl-winning team", "won"), (False, "was on a team that lost the Super Bowl", "lost")):
        Z = RO.merge(sbs[sbs.won == won][["season", "fr"]], on=["season", "fr"])
        prf = lambda r, t=tail: f"{then(r.fr, r.season)} {t}, {int(r.season)} season"
        for a, b, words in QP:
            for g, noun_ in {"": "player", "RB": "running back", "WR": "wide receiver", "TE": "tight end", "LB": "linebacker", "DB": "cornerback or safety", "DL": "defensive lineman"}.items():
                if won or not g:
                    nfl.add("title_team", f"Name a {noun_} who {text} {words}", cut(Z[Z.pid.isin(set(at_pos[g].pid))] if g else Z, a, b), prf, ROT, weight=3, unit="times")
        for c, x in Z.groupby("fr"):
            nfl.add("title_team", f"Name a player who was on {'a' if x.season.nunique() > 1 else 'the'} {nick(c)[4:]} team that {tail} the Super Bowl since the 1999 season", x, prf, was(c) + " " + ROT, team=c, weight=2, unit="times")
        k = Z.groupby("pid").season.nunique()
        for v in (2, 3) if won else (2,):
            nfl.add("titles_many", f"Name a player who was on {v}+ Super Bowl-{'winning' if won else 'losing'} teams since the 1999 season", Z[Z.pid.isin(k[k >= v].index)], prf, ROT, weight=3, unit="times")

    # Colleges
    cl = pl[pl.college_name.notna()][["gsis_id", "college_name"]].rename(columns={"gsis_id": "pid"})
    cl["school"] = [college(nfl, c.split(";")[0].strip()) for c in cl.college_name]
    U = RO.merge(cl[["pid", "school"]], on="pid")
    CLT = "If a player went to more than one college, only the main one listed counts. " + ROT
    nu = U.groupby("school").pid.nunique().sort_values(ascending=False)
    for i, u in enumerate(nu.index[:70]):
        X, c = U[U.school == u], nfl.names[u]
        for g, noun_ in dict(QB="quarterback", RB="running back", WR="wide receiver", TE="tight end", DB="cornerback or safety", LB="linebacker").items():
            nfl.add("college", f"Name {an(c)} {c} {noun_} who has played in the NFL since 1990", X[X.pid.isin(set(at_pos[g].pid))], on_, CLT, weight=2 if g in ("QB", "RB", "WR") else 1, unit="seasons")
        for a, b, words, wt in RE[1:] if i < 40 else []:
            nfl.add("college", f"Name {an(c)} {c} player who was in the NFL {words}", cut(X, a, b), on_, CLT, weight=2, unit="seasons")
        for t, x in X.groupby("fr") if i < 24 else []:
            nfl.add("college_team", f"Name {an(c)} {c} player who has played for {who(t)} since 1990", x, on_, was(t) + " " + CLT, team=t, unit="seasons")

    # ---------------------------------------------------------------- Seasons back to 1970, and leaders
    fan = fan[fan.Year < 1999].copy()
    fan["pid"] = [pfr.get(k) if isinstance(pfr.get(k), str) else None for k in fan.Key]
    for i in fan.index[fan.pid.isna()]:
        k = fan.at[i, "Key"]
        fan.at[i, "pid"] = f"pfr-{k}"
        nfl.names.setdefault(f"pfr-{k}", " ".join(str(fan.at[i, "Player"]).replace("*", "").replace("+", "").split()))
    COL = dict(passing_yards="Pass_Yds", passing_tds="Pass_TD", rushing_yards="Rush_Yds", rushing_tds="Rush_TD", receptions="Rec_Rec", receiving_yards="Rec_Yds", receiving_tds="Rec_TD")
    PF = {"GNB": "GB", "KAN": "KC", "NWE": "NE", "BOS": "NE", "NOR": "NO", "SFO": "SF", "TAM": "TB", "SDG": "LAC", "RAM": "LA", "RAI": "LV", "PHO": "ARI", "OAK": "LV", "HOU": "TEN"}
    fan["fr"] = fan.Tm.replace(PF)
    fan.loc[fan.Tm == "STL", "fr"] = ["ARI" if y < 1988 else "LA" for y in fan[fan.Tm == "STL"].Year]
    fan.loc[fan.Tm == "BAL", "fr"] = ["IND" if y < 1984 else "BAL" for y in fan[fan.Tm == "BAL"].Year]
    old_ = fan.rename(columns={v: k for k, v in COL.items()} | {"Year": "season"})[["pid", "season", "fr", *COL]].fillna(0)
    # Eric Dickerson was traded to the Colts during 1987 and ran for 1,011 of his 1,288 yards there.
    i = old_.index[(old_.season == 1987) & (old_.fr == "2TM") & (old_.rushing_yards == 1288)]
    assert len(i) == 1
    by_team = pd.concat([old_, old_.loc[i].assign(fr="IND", rushing_yards=1011, receiving_yards=133)])
    by_team = by_team[by_team.fr.isin(FRS)]
    r9 = w[(w.kind == "REG")].rename(columns={"player_id": "pid"})
    now_ = r9.groupby(["pid", "season"])[[*COL]].sum().reset_index()
    now_t = r9.groupby(["pid", "season", "fr"])[[*COL, "def_sacks", "def_interceptions"]].sum().reset_index()
    SEA, SET = pd.concat([old_[["pid", "season", *COL]], now_], ignore_index=True), pd.concat([by_team, now_t], ignore_index=True)
    for p, g in old_.groupby("pid"):
        v = g.passing_yards.sum() / 20 + (g.rushing_yards.sum() + g.receiving_yards.sum()) / 9 + 8 * (g.passing_tds.sum() + g.rushing_tds.sum() + g.receiving_tds.sum())
        stop[p] = max(stop.get(p, 0), int(g.season.max()))
        nfl.fame[p] = max(nfl.fame.get(p, 0), np.log1p(max(v, 0)) * (1 - min(max(2026 - g.season.max(), 0), 40) / 130))
    regate()
    SE = [(1970, None, "since 1970", 3)] + RE[1:]
    SEASON = [("passing_yards", "threw for {}+ yards", "yards", [3000, 4000, 5000]), ("passing_tds", "threw {}+ touchdown passes", "touchdown passes", [30, 40]), ("rushing_yards", "ran for {}+ yards", "yards", [1000, 1500, 2000]),
              ("rushing_tds", "ran in {}+ touchdowns", "touchdowns", [10, 15]), ("receptions", "caught {}+ passes", "catches", [100]), ("receiving_yards", "had {}+ receiving yards", "yards", [1000, 1500]), ("receiving_tds", "caught {}+ touchdown passes", "touchdown catches", [10, 15])]
    for col, text, unit, marks in SEASON:
        prs = lambda r, c=col, u=unit: f"{num(r[c])} {u} in {int(r.season)}"
        prt = lambda r, c=col, u=unit: f"{num(r[c])} {u} for the {then(r.fr, r.season)}, {int(r.season)}".replace("the Washington,", "Washington,")
        for v in marks:
            for a, b, words, wt in SE:
                nfl.add("season_" + col.split("_")[0], f"Name a player who {text.format(f'{v:,}')} in an NFL season {words}", cut(SEA[SEA[col] >= v], a, b), prs, RT, weight=3, order=col, unit="seasons")
                if v == marks[0]:
                    for c in FRS:
                        nfl.add("team_season", f"Name a player who {text.format(f'{v:,}')} in a season for {who(c)} {words}", cut(SET[(SET[col] >= v) & (SET.fr == c)], a, b), prt, was(c) + " " + RT, team=c, order=col, unit="seasons")
    LEAD = [("passing_yards", "passing yards", "yards", 1970), ("passing_tds", "touchdown passes", "touchdown passes", 1970), ("rushing_yards", "rushing yards", "yards", 1970), ("rushing_tds", "rushing touchdowns", "touchdowns", 1970), ("receptions", "catches", "catches", 1970),
            ("receiving_yards", "receiving yards", "yards", 1970), ("receiving_tds", "touchdown catches", "touchdown catches", 1970), ("def_sacks", "sacks", "sacks", 1999), ("def_interceptions", "interceptions", "interceptions", 1999)]
    whole = r9.groupby(["pid", "season"])[["def_sacks", "def_interceptions"]].sum().reset_index()
    for col, noun_, unit, y0 in LEAD:
        X = (whole if y0 == 1999 else SEA)
        X = X[X.season < NOW].copy()  # nobody has led a season that is still going
        X["place"] = X.groupby("season")[col].rank(ascending=False, method="min")
        prs = lambda r, c=col, u=unit: f"{num(r[c])} {u} in {int(r.season)}"
        ages = [(a, b or 2025, t.replace("1970", str(y0)).replace("2026", "2025"), k) for a, b, t, k in SE if a == 1970 or a >= y0]
        for a, b, words, wt in ages:
            for v, say in ((1, "led the NFL in {}"), (5, "finished top five in the NFL in {}"), (10, "finished top 10 in the NFL in {}")):
                nfl.add("league_leader", f"Name a player who {'has ' if a in (1970, 1999) and v == 1 else ''}{say.format(noun_)} for a season {words}", cut(X[X.place <= v], a, b), prs, RT, weight=3, order=col, unit="seasons")
        Z = now_t[(now_t.season < NOW) & (now_t[col] > 0)]
        Z = Z[Z.groupby(["fr", "season"])[col].transform("max") == Z[col]]
        for c in FRS:
            for a, b, words in [(1999, None, "since 1999"), (2020, 2025, "in the 2020s (2020 to 2025 seasons)"), (2010, 2019, "in the 2010s (2010 to 2019 seasons)"), (2000, 2009, "in the 2000s (2000 to 2009 seasons)")]:
                nfl.add("team_leader", f"Name a player who {'has ' if a == 1999 else ''}led {who(c)} in {noun_} for a season {words}", cut(Z[Z.fr == c], a, b), lambda r, c_=col, u=unit: f"{num(r[c_])} {u} in {int(r.season)}", was(c) + " " + RT, team=c, weight=2, order=col, unit="seasons")
    # Big games, for and against each team
    for col, text, unit, v in (("rushing_yards", "ran for 100+ yards", "yards", 100), ("receiving_yards", "had 100+ receiving yards", "yards", 100), ("passing_yards", "threw for 300+ yards", "yards", 300), ("passing_tds", "threw 3+ touchdown passes", "touchdown passes", 3), ("td", "scored 2+ touchdowns", "touchdowns", 2), ("td", "scored 3+ touchdowns", "touchdowns", 3), ("def_sacks", "had 2+ sacks", "sacks", 2), ("def_interceptions", "made 2+ interceptions", "interceptions", 2)):
        X = allg[allg[col] >= v]
        for c in FRS:
            for a, b, words, wt in ERAS[:1 if col.startswith("def") or (col, v) == ("td", 3) else 4]:
                tip = BOTH + (" " + TDT if col == "td" else "")
                nfl.add("team_game", f"Name a player who {text} in a game for {who(c)} {words}", cut(X[X.fr == c], a, b), pr_(col, unit), was(c) + " " + tip, team=c, order=col, unit="games")
                nfl.add("versus_game", f"Name a player who {text} against {who(c)} {words}", cut(X[X.ofr == c], a, b), lambda r, c_=col, u=unit: f"{num(r[c_])} {u} for the {then(r.fr, r.season)}, {when(r)}".replace("the Washington,", "Washington,"), was(c) + " " + tip, team=c, order=col, unit="games")

    # ---------------------------------------------------------------- Draft, by team and college
    DB_ = [(1980, None, "since 1980", 3), (2020, None, f"in the 2020s, up to {int(draft.season.max())}", 3), (2010, 2019, "in the 2010s", 3), (2000, 2009, "in the 2000s", 3), (1990, 1999, "in the 1990s", 3)]
    PKT = lambda r: f"Round {int(r['round'])}, pick {int(r.pick)}, {int(r.season)}, {then(r.fr, r.season)}"
    PG = {"QB": "QB", "RB": "RB", "FB": "RB", "WR": "WR", "TE": "TE", "OLB": "LB", "ILB": "LB", "LB": "LB", "MLB": "LB", "CB": "DB", "S": "DB", "DB": "DB", "FS": "DB", "SS": "DB", "SAF": "DB"}
    dr["g"] = dr.position.map(PG)
    pb = dr[dr.probowls.fillna(0) > 0]
    PBT = DT + " The Pro Bowl could be with any team."
    for c in FRS:
        s0 = START.get(c, 1980)
        X, B = dr[(dr.fr == c) & (dr.season >= s0)], pb[(pb.fr == c) & (pb.season >= s0)]
        for a, b, words, wt in DB_:
            if a < s0 and a != 1980:
                continue
            words = words.replace("1980", str(s0))
            nfl.add("draft_team", f"Name a first-round pick of {who(c)} {words}", cut(X[X["round"] == 1], a, b), PK, was(c) + " " + DT, team=c, weight=2)
            nfl.add("draft_team", f"Name a player drafted by {who(c)} {words}", cut(X, a, b), PK, was(c) + " Any round. " + DT, team=c, weight=2) if a != 1980 else None
            nfl.add("draft_team", f"Name a Pro Bowler drafted by {who(c)} {words}", cut(B, a, b), PK, was(c) + " " + PBT, team=c, weight=2)
        for g in ("QB", "RB", "WR", "TE", "LB", "DB"):
            nfl.add("draft_position", f"Name a {POS[g]} drafted by {who(c)} since {max(s0, 1990)}", cut(X[X.g == g], 1990, None), PK, was(c) + " Any round. " + DT, team=c)
    for u, X in dr.groupby("school"):
        c = nfl.names[u]
        for a, b, words, wt in DB_:
            nfl.add("draft_college", f"Name a first-round NFL draft pick from {c} {words}", cut(X[X["round"] == 1], a, b), PKT, DT, weight=2)
            nfl.add("draft_college", f"Name a Pro Bowler from {c} who was drafted {words}", cut(X[X.probowls.fillna(0) > 0], a, b), PKT, DT, weight=2)
        for g in ("QB", "RB", "WR", "TE", "LB", "DB"):
            nfl.add("draft_college", f"Name a {POS[g]} drafted from {c} since 1990", cut(X[X.g == g], 1990, None), PKT, "Any round. " + DT)
    for a, b, words, wt in DB_:
        nfl.add("draft_top", f"Name a player drafted in round four or later who made a Pro Bowl {words}", cut(pb[pb["round"] >= 4], a, b), PKT, "The years are the draft years. " + DT, weight=3)
        for g in ("QB", "RB", "WR", "TE", "LB", "DB"):
            nfl.add("draft_position", f"Name a {POS[g]} who made a Pro Bowl and was drafted {words}", cut(pb[pb.g == g], a, b), PKT, DT, weight=2)
            nfl.add("draft_position", f"Name a {POS[g]} drafted outside the first round who made a Pro Bowl {words}", cut(pb[(pb.g == g) & (pb["round"] > 1)], a, b), PKT, "The years are the draft years. " + DT, weight=2)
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
    right = right.to_dict()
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
    raw_names, alias_ = dict(names), {}
    squash_ = lambda n: re.sub(r"(jr|sr|ii|iii|iv)$", "", re.sub("[^a-z]", "", "".join(c for c in unicodedata.normalize("NFD", str(n).lower()) if not unicodedata.combining(c))))
    # The source has two IDs for each of these players.
    for n in ("Daryl Macon", "Isaiah Canaan", "Trevon Scott", "Wayne Selden", "Corey Brewer", "Greg Monroe", "Henry Ellenson", "John Jenkins", "Ken Johnson", "Mitchell Creek", "Ray Spalding", "Tahjere McCall"):
        ids = [p for p, x in names.items() if x == n]
        b.loc[b.pid.isin(ids), "pid"] = ids[0]
        for p in ids[1:]:
            del names[p]
    # ---------------------------------------------------------------- One table for every game since 1954-55
    # Teams go by today's name. Games under a former name, in any city, count for the same team.
    FORMER = {"Atlanta Hawks": ["St. Louis Hawks", "Milwaukee Hawks", "Tri-Cities Blackhawks"], "Brooklyn Nets": ["New Jersey Nets", "New York Nets"], "Charlotte Hornets": ["Charlotte Bobcats"], "Detroit Pistons": ["Fort Wayne Pistons"],
              "Golden State Warriors": ["San Francisco Warriors", "Philadelphia Warriors"], "Houston Rockets": ["San Diego Rockets"], "LA Clippers": ["San Diego Clippers", "Buffalo Braves"], "Los Angeles Lakers": ["Minneapolis Lakers"],
              "Memphis Grizzlies": ["Vancouver Grizzlies"], "New Orleans Pelicans": ["New Orleans Hornets"], "Oklahoma City Thunder": ["Seattle SuperSonics"], "Philadelphia 76ers": ["Syracuse Nationals"],
              "Sacramento Kings": ["Kansas City Kings", "Cincinnati Royals", "Rochester Royals"], "Utah Jazz": ["New Orleans Jazz"], "Washington Wizards": ["Washington Bullets", "Baltimore Bullets", "Chicago Zephyrs", "Chicago Packers"]}
    FIX = {"Los Angeles Clippers": "LA Clippers", "Oklahoma City Hornets": "New Orleans Hornets", "Kansas City-Omaha Kings": "Kansas City Kings", "Capital Bullets": "Washington Bullets"}
    NOW_ = {old: new for new, olds in FORMER.items() for old in olds}
    ALL_TIME, STATS_FROM, THREES = 1955, 1986, 1980
    old = pd.read_csv(D / "nba" / "old_box.csv")
    old = old[old.season >= ALL_TIME].rename(columns={"gameId": "game_id"})
    link = pd.read_csv(D / "nba" / "link.csv").set_index("personId")
    # Some players carry two ESPN numbers, merged above.
    firsts = {}
    for p, n in raw_names.items():
        firsts.setdefault(n, p)
    merged = {p: firsts[n] for p, n in raw_names.items() if p not in names}
    link["pid"], old["pid"] = link.pid.replace(merged), old.pid.replace(merged)
    old_ids = set(old.pid)
    for p, n in link.drop_duplicates("pid").set_index("pid").name.items():
        if p in names:
            if squash_(n) != squash_(names[p]):
                # NBA.com has the name people use (Muggsy Bogues), unless it is shortened or has a middle initial.
                a, z = (names[p], n) if not re.search(r"\b\w\.? |\b\w{4}\. ", n) else (n, names[p])
                names[p] = z
                alias_.setdefault(p, []).append(a)
        elif p in old_ids:
            names[p] = n
    here = b.drop_duplicates(["team_id", "season"], keep="last").set_index(["team_id", "season"]).team_display_name.to_dict()
    b["opponent"] = [here[t, y] for t, y in zip(b.opponent_team_id, b.season)]
    keep_ = ["pid", "season", "season_type", "game_id", "day", "team", "opponent", "on", "win", *STATS_]
    b = b[b.season_type.isin([2, 3])]
    seen = pd.read_csv(D / "nba" / "nba_seen.csv")
    shown = set(seen[seen.played == 1][["game_id", "athlete_id"]].itertuples(index=False, name=None))
    doubt = b[b.minutes.isna() & (b.did_not_play == 0) & (b.season > 2021)]
    for y in doubt.season.unique():
        g = pd.read_csv(D / "nba" / f"play_by_play_{y}.csv", low_memory=False)
        for c_ in ("athlete_id_1", "assist_player_id", "steal_player_id", "block_player_id"):
            shown |= set(g.loc[g.game_id.isin(doubt.game_id) & g[c_].notna(), ["game_id", c_]].itertuples(index=False, name=None))
    b["on"] = b.minutes.notna() | np.array([(g, p) in shown for g, p in zip(b.game_id, b.athlete_id)])
    score = b.drop_duplicates(["game_id", "team_id"]).set_index(["game_id", "team_id"]).team_score.to_dict()
    b["win"] = [score[g, t] > score.get((g, o), 0) for g, t, o in zip(b.game_id, b.team_id, b.opponent_team_id)]
    b["day"], b["team"] = b.game_date.astype(int), b.team_display_name
    old["on"], old["win"] = old.on == 1, old.win == 1
    G = pd.concat([old[keep_], b[keep_]], ignore_index=True)
    for c_ in ("team", "opponent"):
        G[c_] = G[c_].replace(FIX)
    G["fr"], G["ofr"] = G.team.replace(NOW_), G.opponent.replace(NOW_)
    TEAMS = sorted(G[G.season == 2026].fr.unique())
    assert len(TEAMS) == 30 and set(G.fr) == set(TEAMS), set(G.fr) ^ set(TEAMS)
    assert set(G.season) == set(range(ALL_TIME, 2028))
    G["day"] = pd.to_datetime(G.day, unit="D")
    G = G.sort_values("day", kind="stable").reset_index(drop=True)
    print("NBA player games since 1954-55:", len(G), "| players who got on the court:", G[G.on].pid.nunique())

    # Awards and player details
    K = D / "nba_kaggle"
    aw = pd.read_csv(K / "PlayerAwards.csv", low_memory=False)
    aw = aw[aw.winner == True].copy()
    aw["season"], aw["pid"] = aw.season.str[:4].astype(int) + 1, aw.personId.map(link.pid)
    aw = aw[aw.pid.notna() & aw.pid.isin(names) & (aw.season >= ALL_TIME)].astype({"pid": int})
    per = lambda a: aw[aw.award == a].groupby("season").size()
    assert (per("All-NBA").loc[1989:] == 15).all() and per("All-Star").drop(1999, errors="ignore").min() >= 20 and len(per("MVP")) == 71 and set(per("All-Star").index) == set(range(ALL_TIME, 2027)) - {1999}
    bio = pd.read_csv(K / "Players.csv")
    bio["pid"] = bio.personId.map(link.pid)
    bio = bio[bio.pid.notna()].drop_duplicates("pid").astype({"pid": int}).set_index("pid")

    fr_names = lambda t: FORMER.get(t, [])
    NICKN = {t: "Trail Blazers" if "Blazers" in t else t.rsplit(" ", 1)[1] for t in TEAMS}
    the = lambda t: "the " + NICKN[t]
    one_ = {t: NICKN[t][:-1] if NICKN[t][-1] == "s" else NICKN[t] + " player" for t in TEAMS}
    listed = lambda x: x[0] if len(x) == 1 else ", ".join(x[:-1]) + " and " + x[-1]

    was = lambda *teams: "{was:" + "|".join(teams) + "}"
    Y = lambda y: f"{y - 1}-{str(y)[2:]}"
    pts = G.groupby("pid").points.sum() + 1.5 * G[G.season_type == 3].groupby("pid").points.sum().reindex(names, fill_value=0)
    lastS = G.groupby("pid").season.max()
    cnt = lambda a, cap, w: aw[aw.award == a].groupby("pid").size().clip(upper=cap) * w
    star_ = pd.concat([cnt("All-Star", 12, .18), cnt("MVP", 3, .4), cnt("All-NBA", 10, .06), cnt("Finals MVP", 2, .25)], axis=1).sum(axis=1)
    fame = {p: (np.log1p(pts.get(p, 0) if pts.get(p, 0) == pts.get(p, 0) else 0) + star_.get(p, 0)) * (1 - min(max(2027 - lastS.get(p, 1955), 0), 30) / 90) for p in names}
    nba = Bank("nba", names, fame, alias_, shift=1)
    gone = lambda p: min(max(2027 - lastS.get(p, 1955), 0), 70)
    solid = lambda v: v if v == v else 0
    nba.gate(known=700, star=260, pools=dict(team=30), renown={p: (np.log1p(solid(pts.get(p, 0))) + star_.get(p, 0)) * (1 - min(gone(p), 30) / 220 - max(gone(p) - 30, 0) / 90) for p in names})
    till = G.groupby("team").season.max()
    nba.past = {t: (the(t), sorted(((o, int(till[o])) for o in FORMER.get(t, []) if o in till.index), key=lambda x: x[1])) for t in TEAMS}
    fame_ = pd.Series(fame).sort_values(ascending=False)
    fame_ = fame_[fame_.index.isin(set(G[G.on].pid))]

    # Every spell: one row for each player, team and season, with the number of games
    A = G[G.on]
    ST = A.groupby(["pid", "season", "fr", "team"], sort=False).agg(cnt=("game_id", "nunique"), day=("day", "min"), points=("points", "sum")).reset_index().sort_values("day")
    AGE = [(1955, 2027, "(since 1954-55)", 3), (2021, 2027, "in the 2020s (2020-21 to 2026-27)", 3), (2011, 2020, "in the 2010s (2010-11 to 2019-20)", 3), (2001, 2010, "in the 2000s (2000-01 to 2009-10)", 3), (1991, 2000, "in the 1990s (1990-91 to 1999-00)", 3)]
    PAGE = [(a, 2026 if z == 2027 else z, t.replace("2026-27", "2025-26"), k) for a, z, t, k in AGE]
    from_ = lambda ages, y: [(max(a, y), z, t.replace("1954-55", Y(y)) if a < y else t, k) for a, z, t, k in ages]
    ERA_ = AGE[1:]
    ON = "Must have got on the court, in the regular season or playoffs."
    BTIP, PTIP = "Regular season or playoffs. Play-in games and NBA Cup finals do not count.", "Play-in games do not count."
    stint = lambda r: f"{r.team}, {Y(int(r.season))}"
    have, played = (lambda a: a == 1955), (lambda a: "has played" if a == 1955 else "played")

    # ---------------------------------------------------------------- Played for
    for t in TEAMS:
        X = ST[ST.fr == t]
        for a, z, words, wt in AGE:
            nba.add("played_team", f"Name a player who {played(a)} for {the(t)} {words}", cut(X, a, z), stint, was(t) + " " + ON, team=t, unit="games", weight=2)
        n = X.groupby("pid").cnt.sum()
        for v in (500, 300, 100):
            nba.add("team_long", f"Name a player with {v}+ games for {the(t)} (since 1954-55)", X[X.pid.isin(n[n >= v].index)], stint, was(t) + " Regular season and playoffs added up.", team=t, unit="games")
        n = X.groupby("pid").season.nunique()
        for v in (10, 5):
            nba.add("team_long", f"Name a player who spent {v}+ seasons with {the(t)} (since 1954-55)", X[X.pid.isin(n[n >= v].index)].drop_duplicates(["pid", "season"]).drop(columns="cnt"), stint, was(t) + " They do not have to be in a row.", team=t, unit="seasons")
    has = ST.groupby("fr").pid.agg(set)
    first_ = {(p, c): f"{x}, {Y(int(y))}" for p, c, x, y in ST.drop_duplicates(["pid", "fr"])[["pid", "fr", "team", "season"]].itertuples(index=False)}
    for i, t in enumerate(TEAMS):
        for u in TEAMS[i + 1:]:
            both = has[t] & has[u]
            X = ST[ST.pid.isin(both) & ST.fr.isin([t, u])]
            nba.add("played_both", f"Name a player who has played for both {the(t)} and {the(u)} (since 1954-55)", X, lambda r, t=t, u=u: f"{first_[r.pid, t]}; {first_[r.pid, u]}", was(t, u) + " " + ON, team=t, unit="")
    nt, club_n = ST.groupby("pid").fr.nunique(), {p: ", ".join(dict.fromkeys(g)) for p, g in ST.groupby("pid").team}
    for v in (6, 7, 8, 9, 10):
        nba.add("team_many", f"Name a player who has played for {v}+ NBA teams (since 1954-55)", ST[ST.pid.isin(nt[nt >= v].index)].drop_duplicates("pid", keep="last"), lambda r: f"{nt[r.pid]} teams, last {r.team}", "A renamed or moved team counts as one team. " + ON, weight=3, unit="")
    ns = ST.groupby("pid").season.nunique()
    for v in (10, 13, 15):
        X = ST[ST.pid.isin(ns[(ns >= v) & (nt == 1)].index)].drop_duplicates(["pid", "season"])
        nba.add("one_club", f"Name a player who spent {v}+ seasons in the NBA and only ever played for one team (since 1954-55)", X.drop(columns="cnt"), lambda r: r.team, "A renamed or moved team counts as one team.", weight=3, unit="seasons")
    for v in (15, 18, 20):
        nba.add("one_club", f"Name a player who played {v}+ seasons in the NBA (since 1954-55)", ST[ST.pid.isin(ns[ns >= v].index)].drop_duplicates(["pid", "season"]).drop(columns="cnt"), lambda r: f"first {r.team}, {Y(int(r.season))}", ON, weight=3, unit="seasons")
    dec = {1990: set(ST[ST.season.between(1991, 2000)].pid), 2000: set(ST[ST.season.between(2001, 2010)].pid), 2010: set(ST[ST.season.between(2011, 2020)].pid), 2020: set(ST[ST.season >= 2021].pid)}
    for x, y in ((1990, 2010), (2000, 2020), (1990, 2000), (2000, 2010), (2010, 2020)):
        X = ST[ST.pid.isin(dec[x] & dec[y])]
        nba.add("one_club", f"Name a player who played in the NBA in both the {x}s and the {y}s", X, lambda r: f"first {r.team}, {Y(int(r.season))}", "A decade starts with the season that begins in that year, so the 2010s start with 2010-11.", weight=2, unit="games")
        for t in TEAMS if y - x == 10 else []:
            Z = X[X.fr == t]
            w_ = set(Z[Z.season.between(x + 1, x + 10)].pid) & set(Z[Z.season.between(y + 1, y + 10)].pid)
            nba.add("team_long", f"Name a player who played for {the(t)} in both the {x}s and the {y}s", Z[Z.pid.isin(w_)], stint, was(t) + " A decade starts with the season that begins in that year, so the 2010s start with 2010-11.", team=t, unit="games")
    # Positions. A player counts if the NBA lists them there or if they ever started there.
    for col, noun_, lab in (("center", "centre", "C"), ("guard", "guard", "G"), ("forward", "forward", "F")):
        ok = set(bio[bio[col] == 1].index)
        X = ST[ST.pid.isin(ok)]
        for t in TEAMS:
            for a, z, words, wt in AGE:
                nba.add("position_team", f"Name a {noun_} who {played(a)} for {the(t)} {words}", cut(X[X.fr == t], a, z), stint, was(t) + " Anyone the NBA lists at that position counts, even if they play others.", team=t, unit="games")
    ft = lambda p: f"{int(bio.heightInches[p] // 12)}-foot-{int(bio.heightInches[p] % 12)}"
    size_ = lambda r: f"{ft(r.pid)}, {r.team}, {Y(int(r.season))}"
    for ids, say in ((set(bio[bio.heightInches >= 84].index), "7-footer"), (set(bio[bio.heightInches <= 72].index), "player 6 foot or shorter")):
        X = ST[ST.pid.isin(ids)]
        for a, z, words, wt in AGE:
            nba.add("height", f"Name a {say} who {played(a)} in the NBA {words}", cut(X, a, z), size_, "Height as listed by the NBA. " + ON, weight=2, unit="games")
        for t in TEAMS:
            nba.add("height", f"Name a {say} who has played for {the(t)} (since 1954-55)", X[X.fr == t], size_, was(t) + " Height as listed by the NBA.", team=t, unit="games")

    # ---------------------------------------------------------------- Big games
    line = lambda c, u: lambda r: f"{num(r[c])} {u} v {r.opponent}, {r.day.day} {r.day:%b %Y}"
    P, C = G[G.season_type == 3], lambda c, v: G[G[c] >= v]
    FEAT = [("points", "scored {}+ points", "points", [40, 50, 60, 70], 1955), ("rebounds", "grabbed {}+ rebounds", "rebounds", [20, 25, 30], STATS_FROM), ("assists", "had {}+ assists", "assists", [15, 20], STATS_FROM),
            ("three_point_field_goals_made", "made {}+ threes", "threes", [8, 10], THREES), ("blocks", "had {}+ blocks", "blocks", [8, 10], STATS_FROM), ("steals", "had {}+ steals", "steals", [8], STATS_FROM)]
    for col, text, unit, marks, y0 in FEAT:
        for v in marks:
            X = C(col, v)
            # A handful of old box scores do not add up. None of the gaps could hide a 50-point game, but some could hide a 40.
            y1 = STATS_FROM if (col, v) == ("points", 40) else y0
            for a, z, words, wt in from_(AGE, y1):
                nba.add("game_" + col, f"Name a player who {text.format(v)} in an NBA game {words}", cut(X, a, z), line(col, unit), BTIP, weight=3, order=col)
            Z = X[X.season_type == 3]
            for a, z, words, wt in from_(PAGE, y1):
                nba.add("playoff_" + col, f"Name a player who {text.format(v)} in an NBA playoff game {words}", cut(Z, a, z), line(col, unit), PTIP, weight=2, order=col)
            for t in TEAMS:
                for a, z, words, wt in from_(AGE, y1):
                    nba.add("team_game", f"Name a player who {text.format(v)} in a game for {the(t)} {words}", cut(X[X.fr == t], a, z), line(col, unit), was(t) + " " + BTIP, team=t, order=col)
                    if col == "points" or a < 1991:
                        nba.add("versus_game", f"Name a player who {text.format(v)} against {the(t)} {words}", cut(X[X.ofr == t], a, z), lambda r, c=col, u=unit: f"{num(r[c])} {u} for {r.team}, {r.day.day} {r.day:%b %Y}", was(t) + " " + BTIP, team=t, order=col)
    X30 = P[P.points >= 30]
    for t in TEAMS:
        for a, z, words, wt in from_(PAGE, STATS_FROM):
            nba.add("team_game", f"Name a player who scored 30+ points in a playoff game for {the(t)} {words}", cut(X30[X30.fr == t], a, z), line("points", "points"), was(t) + " " + PTIP, team=t, order="points")
    line3 = lambda r: f"{num(r.points)} points, {num(r.rebounds)} rebounds, {num(r.assists)} assists v {r.opponent}, {r.day.day} {r.day:%b %Y}"
    tri = G[(G[["points", "rebounds", "assists"]] >= 10).all(axis=1) & (G.season >= STATS_FROM)]
    gd = G[G.season >= STATS_FROM]
    for a, z, words, wt in from_(AGE, STATS_FROM):
        w2 = words.replace("2026-27", "2025-26")
        nba.add("combined", f"Name a player who had a triple-double in an NBA game {words}", cut(tri, a, z), line3, "10+ points, rebounds and assists. " + BTIP, weight=3, order="points")
        nba.add("combined", f"Name a player who had a triple-double in an NBA playoff game {w2}", cut(tri[tri.season_type == 3], a, z), line3, "10+ points, rebounds and assists. " + PTIP, weight=3, order="points")
        nba.add("combined", f"Name a player who had a 40-point triple-double in an NBA game {words}", cut(tri[tri.points >= 40], a, z), line3, BTIP, weight=3, order="points")
        nba.add("combined", f"Name a player who had 20+ points and 20+ rebounds in an NBA game {words}", cut(gd[(gd.points >= 20) & (gd.rebounds >= 20)], a, z), line3, BTIP, weight=3, order="points")
        for t in TEAMS:
            nba.add("team_game", f"Name a player who had a triple-double for {the(t)} {words}", cut(tri[tri.fr == t], a, z), line3, was(t) + " " + BTIP, team=t, order="points")
    five = gd[(gd[["points", "rebounds", "assists", "steals", "blocks"]] >= 5).all(axis=1)]
    nba.add("combined", "Name a player who had a 5x5 game (since 1985-86)", five, lambda r: f"{num(r.points)} points, {num(r.rebounds)} rebounds, {num(r.assists)} assists, {num(r.steals)} steals, {num(r.blocks)} blocks v {r.opponent}, {r.day.day} {r.day:%b %Y}", "5+ points, rebounds, assists, steals and blocks in one NBA game. " + BTIP, weight=3, order="points")
    cat = gd[(gd[["points", "rebounds", "assists", "steals", "blocks"]] >= 10).sum(axis=1) >= 4]
    assert cat.pid.nunique() == 3, cat.pid.map(names).unique()  # Robertson, Olajuwon and Robinson are the ones since 1985-86

    # ---------------------------------------------------------------- Leaders
    Rg = G[(G.season_type == 2) & G.on]
    TT_ = Rg.groupby(["pid", "season", "fr"]).agg(g=("game_id", "nunique"), team=("team", "last"), **{c: (c, "sum") for c in STATS_}).reset_index()
    SS = TT_.groupby(["pid", "season"]).agg(g=("g", "sum"), team=("team", "last"), **{c: (c, "sum") for c in STATS_}).reset_index()
    done_ = SS[SS.season < 2027]  # a season in progress has no leader yet
    long_ = Rg.groupby("season").game_id.nunique() * 2 / Rg.groupby("season").fr.nunique()  # games each team played
    LEAD = [("points", "scoring", "points", 1955), ("rebounds", "rebounding", "rebounds", STATS_FROM), ("assists", "assists", "assists", STATS_FROM), ("steals", "steals", "steals", STATS_FROM), ("blocks", "blocks", "blocks", STATS_FROM), ("three_point_field_goals_made", "threes", "threes", THREES)]
    for col, noun_, unit, y0 in LEAD:
        X = done_[(done_.season >= y0) & (done_.g >= .7 * done_.season.map(long_))].copy()
        X["avg"] = X[col] / X.g
        X["avg_"], X["sum_"] = X.groupby("season")["avg"].rank(ascending=False, method="min"), X.groupby("season")[col].rank(ascending=False, method="min")
        X["place"] = X[["avg_", "sum_"]].min(axis=1)
        pr = lambda r, c=col, u=unit: f"{num(r[c])} {u}, {r['avg']:.1f} a game, {Y(int(r.season))}"
        for a, z, words, wt in from_(PAGE, y0):
            for v, say in ((1, f"has led the NBA in {noun_}" if a < 1991 else f"led the NBA in {noun_}"), (5, f"finished top five in the NBA in {noun_}"), (10, f"finished top 10 in the NBA in {noun_}")):
                nba.add("league_leader", f"Name a player who {say} for a season {words}", cut(X[X.place <= v], a, z), pr, "Regular season. Total or per-game average, either counts. At least 70% of the games.", weight=3, order="avg", unit="seasons")
        T_ = TT_[(TT_.season >= y0) & (TT_.season < 2027) & (TT_[col] > 0)].copy()
        T_["avg"] = T_[col] / T_.g
        half = T_.g >= .5 * T_.season.map(long_)
        T_["top"] = (T_.groupby(["fr", "season"])[col].transform("max") == T_[col]) | (half & (T_["avg"].where(half).groupby([T_.fr, T_.season]).transform("max") == T_["avg"]))
        for t in TEAMS:
            for a, z, words, wt in from_(PAGE, y0)[:1 if col in ("steals", "blocks") else 5]:
                if col.startswith("three") and a in (1991, 2001):
                    continue
                nba.add("team_leader", f"Name a player who {'has ' if a < 1991 else ''}led {the(t)} in {noun_} for a season {words}", cut(T_[T_.top & (T_.fr == t)], a, z), pr, was(t) + " Regular season. Total or per-game average, either counts.", team=t, weight=2, order="avg", unit="seasons")
            if y0 <= STATS_FROM:
                s_ = TT_[(TT_.fr == t) & (TT_.season >= y0)].groupby("pid").agg(v=(col, "sum"), season=("season", "max"), a=("season", "min")).reset_index()
                s_["r"] = s_.v.rank(ascending=False, method="min")
                for k in (25,) if col in ("steals", "blocks") else (10, 25):
                    nba.add("team_top", f"Name one of the top {k} {'scorers' if col == 'points' else 'rebounders' if col == 'rebounds' else 'in ' + unit} for {the(t)} (since {Y(y0)})", s_[s_.r <= k], lambda r, u=unit: f"{num(r.v)} {u}, {Y(int(r.a))} to {Y(int(r.season))}" if r.a != r.season else f"{num(r.v)} {u}, {Y(int(r.a))}", was(t) + " Regular season totals for this team only.", team=t, order="v")
    career = SS.groupby("pid").agg(season=("season", "max"), a=("season", "min"), g=("g", "sum"), team=("team", "last"), **{c: (c, "sum") for c in STATS_}).reset_index()
    for col, unit, marks, y0 in (("points", "career points", (10000, 15000, 20000, 25000), 1955), ("three_point_field_goals_made", "career threes", (1000, 1500, 2000), THREES), ("g", "NBA games", (1000, 1200), 1955)):
        for v in marks:
            nba.add("career", f"Name a player with {v:,}+ {unit} (since {Y(y0)})", career[career[col] >= v], lambda r, c=col, u=unit: f"{num(r[c])} {u.split()[-1]}, last played for {r.team}", "NBA regular season only. ABA games do not count.", weight=3, order=col)
    AV = done_[done_.g >= 40].copy()
    for text, m, say in (("30+ points", AV.points / AV.g >= 30, "points"), ("25+ points", AV.points / AV.g >= 25, "points"), ("10+ assists", (AV.assists / AV.g >= 10) & (AV.season >= STATS_FROM), "assists"), ("a double-double", (AV.points / AV.g >= 10) & (AV[["rebounds", "assists"]].max(axis=1) / AV.g >= 10) & (AV.season >= STATS_FROM), "points")):
        X = AV[m].assign(avg=lambda d: d[say] / d.g)
        for a, z, words, wt in from_(PAGE, 1955 if say == "points" and "double" not in text else STATS_FROM)[:5 if "30" not in text and "assists" not in text else 1]:
            nba.add("season_average", f"Name a player who averaged {text} for an NBA season {words}", cut(X, a, z), lambda r, u=say: f"{r['avg']:.1f} {u} a game, {Y(int(r.season))}", "Regular season, at least 40 games.", weight=2, order="avg", unit="seasons")

    # ---------------------------------------------------------------- All-Stars and awards
    where_ = SS.set_index(["pid", "season"]).team.to_dict()
    aw["team"] = [where_.get((p, y), "") for p, y in zip(aw.pid, aw.season)]
    ap = lambda r: ", ".join(x for x in (r.team, Y(int(r.season))) if x)
    AS = aw[aw.award == "All-Star"].drop_duplicates(["pid", "season"])
    stars_ = set(AS.pid)
    AWT = "Injured All-Stars who were picked count."
    WON = [("All-Star", "was an NBA All-Star", "has been an NBA All-Star", AWT), ("All-NBA", "made an All-NBA team", "has made an All-NBA team", "First, second or third team."), ("All-Defensive", "made an All-Defensive team", "has made an All-Defensive team", "First or second team. The first was in 1968-69."),
           ("All-Rookie", "made an All-Rookie team", "has made an All-Rookie team", "First or second team. The first was in 1962-63."), ("MVP", "won NBA MVP", "has won NBA MVP", "Regular season MVP."), ("Finals MVP", "won NBA Finals MVP", "has won NBA Finals MVP", "The first was in 1969."), ("ROY", "won Rookie of the Year", "has won NBA Rookie of the Year", "Shared awards count."),
           ("DPOY", "won Defensive Player of the Year", "has won NBA Defensive Player of the Year", "The first was in 1982-83."), ("6MOY", "won Sixth Man of the Year", "has won NBA Sixth Man of the Year", "The first was in 1982-83."), ("MIP", "won Most Improved Player", "has won NBA Most Improved Player", "The first was in 1985-86."), ("All-Star Game MVP", "was All-Star Game MVP", "has been All-Star Game MVP", "Shared awards count.")]
    for award, did, has_, tip in WON:
        X = aw[aw.award == award].drop_duplicates(["pid", "season"])
        for a, z, words, wt in PAGE:
            nba.add("award", f"Name a player who {has_ if a < 1991 else did} {words}", cut(X, a, z), ap, tip, weight=3)
        if award in ("All-Star", "All-NBA", "All-Defensive", "All-Rookie"):
            for t in TEAMS:
                Z = X[[t == NOW_.get(FIX.get(x, x), FIX.get(x, x)) for x in X.team]]
                for a, z, words, wt in PAGE if award == "All-Star" else PAGE[:1]:
                    nba.add("award_team", f"Name a player who {has_ if a < 1991 else did} while with {the(t)} {words}", cut(Z, a, z), ap, was(t) + " " + tip + " The team is the last one they played for that season.", team=t, weight=2)
    for t in TEAMS:
        X = ST[(ST.fr == t) & ST.pid.isin(stars_)]
        nba.add("allstar_ever", f"Name an All-Star who has played for {the(t)} (since 1954-55)", X, stint, was(t) + " They did not have to be an All-Star for this team.", team=t, weight=2, unit="games")
        for a, z, words, wt in ERA_:
            nba.add("allstar_ever", f"Name an All-Star who played for {the(t)} {words}", cut(X, a, z), stint, was(t) + " They could be an All-Star at any time, for any team.", team=t, unit="games")
    k_ = AS.groupby("pid").size()
    for v in (3, 5, 8, 10):
        nba.add("award", f"Name a player with {v}+ All-Star selections (since 1954-55)", AS[AS.pid.isin(k_[k_ >= v].index)], ap, AWT, weight=3)
    nba.add("award", "Name a player who was an All-Star exactly once (since 1954-55)", AS[AS.pid.isin(k_[k_ == 1].index) & AS.pid.map(lambda p: lastS[p] < 2026 and ST[ST.pid == p].season.min() > 1955)], ap, "Players still in the league are left out. " + AWT, weight=3)
    AT2 = aw[aw.award.isin(["MVP", "DPOY", "ROY", "6MOY", "MIP", "Finals MVP"])]
    LONG = dict(MVP="MVP", DPOY="Defensive Player of the Year", ROY="Rookie of the Year", MIP="Most Improved Player", **{"6MOY": "Sixth Man of the Year", "Finals MVP": "Finals MVP"})
    for t in TEAMS:
        X = AT2[[t == NOW_.get(FIX.get(x, x), FIX.get(x, x)) for x in AT2.team]]
        nba.add("award_team", f"Name a player who won a major NBA award with {the(t)} (since 1954-55)", X, lambda r: f"{LONG[r.award]}, {Y(int(r.season))}", was(t) + " MVP, Finals MVP, Defensive Player, Rookie, Sixth Man or Most Improved.", team=t, weight=2, unit="")

    # ---------------------------------------------------------------- Finals and titles
    last = P.sort_values("day").groupby("season").tail(1)[["season", "game_id"]]
    fin = {y: set(P[P.game_id == g].fr) for y, g in last.itertuples(index=False)}
    gm = P.drop_duplicates(["game_id", "fr"])
    isf = [t in fin[y] and o in fin[y] for t, o, y in zip(gm.fr, gm.ofr, gm.season)]
    wins = gm[isf][gm[isf].win].groupby(["season", "fr"]).size()
    champ = {y: g.idxmax()[1] for y, g in wins.groupby(level=0)}
    top_w = {y: int(g.max()) for y, g in wins.groupby(level=0)}
    print("NBA champions:", {y: NICKN[t] for y, t in champ.items()}, "| seasons without four wins found:", {y: v for y, v in top_w.items() if v != 4})
    F_ = P[[t in fin[y] and o in fin[y] for t, o, y in zip(P.fr, P.ofr, P.season)]].copy()
    F_["won"] = [champ[y] == t for y, t in zip(F_.season, F_.fr)]
    for col, text, unit, marks, y0 in (("points", "scored {}+ points", "points", (30, 40), 1955), ("rebounds", "grabbed {}+ rebounds", "rebounds", (15, 20), STATS_FROM), ("assists", "had {}+ assists", "assists", (10,), STATS_FROM), ("three_point_field_goals_made", "made {}+ threes", "threes", (5,), THREES)):
        for v in marks:
            for a, z, words, wt in from_(PAGE, STATS_FROM if (col, v) == ("points", 40) else y0):
                nba.add("finals_game", f"Name a player who {text.format(v)} in an NBA Finals game {words}", cut(F_[F_[col] >= v], a, z), line(col, unit), "", weight=2, order=col)
    top_ = F_[F_.groupby("game_id").points.transform("max") == F_.points]
    for a, z, words, wt in PAGE:
        nba.add("finals_game", f"Name a player who was the top scorer in an NBA Finals game {words}", cut(top_, a, z), line("points", "points"), "Most points by either team. Ties count.", weight=3, order="points")
    F_ = F_[F_.on]
    fp = lambda r: f"{r.team}, {int(r.season)} Finals"
    FS = F_.groupby(["pid", "season", "fr", "team", "won"], sort=False).agg(cnt=("game_id", "nunique")).reset_index()
    CH = "Must have played in the Finals series."
    for a, z, words, wt in PAGE:
        X = cut(FS, a, z)
        nba.add("finals", f"Name a player who {'has ' if a < 1991 else ''}played in the NBA Finals {words}", X, fp, ON.split(",")[0] + ".", weight=3, unit="games")
        nba.add("finals", f"Name a player who {'has ' if a < 1991 else ''}won an NBA title {words}", X[X.won].drop(columns="cnt"), fp, CH, weight=3, unit="titles")
        nba.add("finals", f"Name a player who {'has ' if a < 1991 else ''}lost in the NBA Finals {words}", X[~X.won].drop(columns="cnt"), fp, CH, weight=3, unit="times")
        nba.add("finals", f"Name an All-Star who {'has ' if a < 1991 else ''}won an NBA title {words}", X[X.won & X.pid.isin(stars_)].drop(columns="cnt"), fp, CH + " They could be an All-Star at any time.", weight=3, unit="titles")
    for t in TEAMS:
        X = FS[FS.fr == t]
        for a, z, words, wt in PAGE:
            nba.add("finals_team", f"Name a player who {'has ' if a < 1991 else ''}played for {the(t)} in the NBA Finals {words}", cut(X, a, z), fp, was(t) + " " + CH.replace("series", "itself").replace("Must have played in the Finals itself.", "Must have got on the court."), team=t, weight=2, unit="games")
            nba.add("title_team", f"Name a player who {'has ' if a < 1991 else ''}won an NBA title with {the(t)} {words}", cut(X[X.won], a, z).drop(columns="cnt"), fp, was(t) + " " + CH, team=t, weight=2, unit="titles")
        ring = set(FS[FS.won].pid)
        nba.add("title_team", f"Name a player who has won an NBA title and has also played for {the(t)} (since 1954-55)", ST[(ST.fr == t) & ST.pid.isin(ring)], stint, was(t) + " The title could be with any team. " + CH, team=t, unit="games")
    for y in range(2011, 2027):
        nba.add("finals_year", f"Name a player who played in the NBA Finals ({y})", FS[FS.season == y], fp, "Either team. " + ON.split(",")[0] + ".", unit="games")
    yrs = FS[FS.won].groupby("pid").season.nunique()
    for v in (2, 3, 4, 5):
        nba.add("titles_many", f"Name a player who has won {v}+ NBA titles (since 1954-55)", FS[FS.won & FS.pid.isin(yrs[yrs >= v].index)].drop(columns="cnt"), fp, CH[:-1] + " each time.", weight=3, unit="titles")
    two = FS[FS.won].groupby("pid").fr.nunique()
    nba.add("titles_many", "Name a player who has won NBA titles with 2+ teams (since 1954-55)", FS[FS.won & FS.pid.isin(two[two >= 2].index)].drop(columns="cnt"), fp, CH[:-1] + " each time.", weight=3, unit="titles")
    ff = FS.groupby("pid").season.nunique()
    for v in (3, 4, 5, 6):
        nba.add("titles_many", f"Name a player who has played in {v}+ NBA Finals (since 1954-55)", FS[FS.pid.isin(ff[ff >= v].index)].drop(columns="cnt"), fp, CH[:-1] + " each time.", weight=3, unit="Finals")
    never = FS[~FS.pid.isin(ring)]
    nba.add("titles_many", "Name an All-Star who has never won an NBA title (since 1954-55)", AS[~AS.pid.isin(ring) & AS.pid.map(lambda p: ST[ST.pid == p].season.min() > 1956)], ap, "A title counts if they played in the Finals series.", weight=3)
    nba.add("titles_many", "Name an All-Star who played in the NBA Finals but never won a title (since 1954-55)", never[never.pid.isin(stars_)].drop(columns="cnt"), fp, "A title counts if they played in the Finals series.", weight=3, unit="Finals")
    gkey = F_[["game_id", "fr", "ofr", "pid", "season", "team"]]
    nf_, nw_ = FS.groupby("pid").season.nunique(), FS[FS.won].groupby("pid").season.nunique()
    # A name goes in a prompt only when it changes the question. One trip to the Finals is just that year's Finals.
    for p in [p for p in fame_.index if nf_.get(p, 0) >= 4 and nba.place[p] < 130]:
        mine = gkey[gkey.pid == p][["game_id", "fr"]]
        X = gkey.merge(mine, left_on=["game_id", "ofr"], right_on=["game_id", "fr"], suffixes=("", "_p"))
        nba.add("finals_versus", f"Name a player who has played against {names[p]} in the NBA Finals (since 1954-55)", X, fp, "Both played in the same Finals game.", team=names[p], unit="games")
        w_ = FS[FS.won].merge(FS[FS.won & (FS.pid == p)][["season", "fr"]], on=["season", "fr"])
        if nw_.get(p, 0) >= 3 and nba.place[p] < 130:
            nba.add("title_with", f"Name a player who has won an NBA title with {names[p]} (since 1954-55)", w_[w_.pid != p].drop(columns="cnt"), fp, "Both must have played in the Finals series.", team=names[p], weight=2, unit="titles")

    # ---------------------------------------------------------------- Teammates
    many = list(fame_.index[:200])  # a star has to be known for the prompt to be fair
    key = A[["game_id", "fr", "team", "season", "day", "pid"]]
    M = key.merge(key[key.pid.isin(many)][["game_id", "fr", "pid"]].rename(columns={"pid": "star"}), on=["game_id", "fr"])
    M = M[M.pid != M.star].groupby(["star", "pid", "season", "fr", "team"], sort=False).agg(cnt=("game_id", "size"), day=("day", "min")).reset_index().sort_values("day")
    by = dict(tuple(M.groupby("star")))
    MT = "Both must have played in the same game for the same team."
    early = set(ST[ST.season == 1955].pid)
    spent = ST.groupby(["pid", "fr"]).cnt.sum()
    for n_, p in enumerate(many):
        X, nm = by[p], names[p]
        nba.add("mate", f"Name an NBA teammate of {nm}" + (" (since 1954-55)" if p in early else ""), X, stint, MT, team=nm, weight=2, unit="games together")
        nba.add("mate_star", f"Name an All-Star who has been a teammate of {nm}" + (" (since 1954-55)" if p in early else ""), X[X.pid.isin(stars_)], stint, "They could be an All-Star at any time. " + MT, team=nm, weight=2, unit="games together")
        if n_ < 160:
            for a, z, words, wt in ERA_:
                if (X.season.min() < a or X.season.max() > z) and cut(ST[ST.pid == p], a, z).cnt.sum() >= 200:
                    nba.add("mate_era", f"Name an NBA teammate of {nm} {words}", cut(X, a, z), stint, MT, team=nm, unit="games together")
        if X.fr.nunique() > 1:
            for t, g in X.groupby("fr"):
                if spent[p, t] >= 200:  # long enough for the team to mean something
                    nba.add("mate_team", f"Name a player who has been a teammate of {nm} on {the(t)}", g, stint, was(t) + " " + MT, team=nm, unit="games together")
    sets_ = {p: {q: (x, int(y)) for q, x, y in by[p].drop_duplicates("pid")[["pid", "team", "season"]].itertuples(index=False)} for p in many[:130]}
    alone = ST.drop_duplicates("pid").set_index("pid", drop=False)
    pairs_ = []
    for i, p in enumerate(sets_):
        for q in list(sets_)[i + 1:]:
            both = [x for x in sets_[p] if x in sets_[q] and x not in (p, q)]
            if 8 <= len(both) <= 50:
                pairs_.append((fame[p] + fame[q], p, q, both))
    for _, p, q, both in sorted(pairs_, key=lambda x: -x[0])[:700]:
        say = lambda r, p=p, q=q: "; ".join(f"with {names[x]}, {sets_[x][r.pid][0]}, {Y(sets_[x][r.pid][1])}" for x in (p, q))
        nba.add("mate_both", f"Name a player who has been a teammate of both {names[p]} and {names[q]}", alone.loc[both], say, "They do not have to be teammates at the same time. " + MT, team=names[p], unit="")

    # ---------------------------------------------------------------- Teams as answers
    NICKS = {"Philadelphia 76ers": ["Sixers", "Philly"], "Cleveland Cavaliers": ["Cavs"], "Dallas Mavericks": ["Mavs"], "Minnesota Timberwolves": ["Wolves", "T-Wolves"], "Portland Trail Blazers": ["Blazers", "Portland"], "LA Clippers": ["Los Angeles Clippers", "Clips", "Los Angeles"],
             "Los Angeles Lakers": ["LA Lakers", "LA"], "Oklahoma City Thunder": ["OKC", "OKC Thunder", "Sonics", "Seattle Sonics", "Seattle"], "Golden State Warriors": ["GSW", "Dubs"], "Memphis Grizzlies": ["Grizz"], "Brooklyn Nets": ["New Jersey"], "Washington Wizards": ["Wiz", "Bullets"], "Milwaukee Bucks": []}
    runs = G[G.season_type == 3].groupby("fr").game_id.nunique()
    for t in TEAMS:
        nba.entity(f"t:{t}", t, fr_names(t) + NICKS.get(t, []) + [t.rsplit(" ", 1)[0]], int(runs.get(t, 0)))
    NT = "A renamed or moved team counts as one team, so Seattle and Oklahoma City are the same."
    as_t = lambda d: d.assign(pid="t:" + d.fr)
    for p in [p for p in fame_.index if nt.get(p, 0) >= MIN and nba.place[p] < 400][:150]:
        mine = ST[ST.pid == p]
        nba.add("which_team", f"Name a team {names[p]} has played for" + (" (since 1954-55)" if p in early else ""), as_t(mine), lambda r: Y(int(r.season)) + (f", as the {r.team}" if r.team != r.fr else ""), NT, noun="team", mix=.3, unit="games")
    for a, z, words, wt in PAGE:
        X = cut(FS, a, z)
        for text, Z in (("played in the NBA Finals", X), ("won the NBA title", X[X.won]), ("lost in the NBA Finals", X[~X.won])):
            nba.add("which_team_won", f"Name a team that has {text} {words}", as_t(Z.drop_duplicates(["season", "fr"]).drop(columns="cnt")), lambda r: f"{int(r.season)}" + (f", as the {r.team}" if r.team != r.fr else ""), NT, noun="team", mix=.4, weight=3)
    first_ = ST[ST.season == 2026].drop_duplicates("fr")
    nba.add("which_team_won", "Name a team that has never won an NBA title (up to 2026)", as_t(first_[~first_.fr.isin(set(champ.values()) | {"Philadelphia 76ers", "Sacramento Kings"})]).drop(columns="cnt"), lambda r: "no titles", NT, noun="team", mix=.4, weight=3)
    for award, text in (("MVP", "an MVP"), ("DPOY", "a Defensive Player of the Year"), ("ROY", "a Rookie of the Year"), ("6MOY", "a Sixth Man of the Year"), ("Finals MVP", "a Finals MVP")):
        X = aw[(aw.award == award) & (aw.team != "")].copy()
        X["fr"], X["who"] = X.team.replace(FIX).replace(NOW_), X.pid.map(names)
        for a, z, words, wt in PAGE:
            nba.add("which_team_won", f"Name a team that has had {text} {words}", as_t(cut(X, a, z)), lambda r: f"{r.who}, {Y(int(r.season))}", NT, noun="team", mix=.4, weight=2)
    S_ = gm[["season", "game_id", "fr", "ofr", "win"]]
    ser = S_.groupby(["season", "fr", "ofr"]).win.agg(["sum", "size"]).reset_index()
    ser["l"] = ser["size"] - ser["sum"]
    ser = ser[(ser["sum"] > ser.l) & (ser.season >= 1984)]
    assert (ser.groupby("season").size() == 15).all() and ser["sum"].isin([3, 4]).all(), ser.groupby("season").size().to_dict()
    for t in TEAMS:
        for a, z, words, wt in from_(PAGE, 1984):
            X = cut(ser, a, z)
            nba.add("which_team_beat", f"Name a team that {'has ' if a < 1991 else ''}knocked {the(t)} out of the playoffs {words}", as_t(X[X.ofr == t]), lambda r: f"{int(r.season)}, {int(r['sum'])}-{int(r.l)}", was(t) + " " + NT, team=t, noun="team", mix=.5)
            nba.add("which_team_beat", f"Name a team {the(t)} {'have ' if a < 1991 else ''}knocked out of the playoffs {words}", X[X.fr == t].assign(pid=lambda d: "t:" + d.ofr), lambda r: f"{int(r.season)}, {int(r['sum'])}-{int(r.l)}", was(t) + " " + NT, team=t, noun="team", mix=.5)

    # ---------------------------------------------------------------- Draft
    core = pd.read_csv(D / "nba" / "core.csv").sort_values("file_year")
    core["pid"] = core.athlete_id.map(lambda e: merged.get(e, e) if merged.get(e, e) in names else None)
    info = core[core.pid.notna()].groupby("pid").agg({c: "last" for c in ("birth_state", "birth_country", "college_id", "draft_year", "draft_selection")})
    dr = pd.read_csv(D / "nba" / "draft.csv")
    dr = dr[dr.athlete_display_name.notna()].copy()
    dr["athlete_display_name"] = [" ".join(html.unescape(n).split()) for n in dr.athlete_display_name]
    dr["team"] = dr.team_display_name.str.replace(r"^NO/Oklahoma City\s+Hornets$", "New Orleans Hornets", regex=True).replace(FIX)
    dr["fr"] = dr.team.replace(NOW_)
    assert set(dr.fr) <= set(TEAMS), set(dr.fr) - set(TEAMS)
    slot = {(int(y), int(k)): int(p) for p, y, k in info[info.draft_selection.notna()][["draft_year", "draft_selection"]].itertuples(name=None)}
    byname = {}
    for p, n in nba.names.items():
        byname.setdefault(squash_(n), []).append(p)
    pids, odd = [], []
    debut = ST.groupby("pid").season.min()
    for r in dr.itertuples():
        nm = r.athlete_display_name
        p = slot.get((r.season, r.overall_pick))
        near = [q for q in byname.get(squash_(nm), []) if q in debut.index and debut[q] > r.season - 1]
        if p is not None and squash_(nba.names[p]) != squash_(nm) and squash_(nm)[-4:] != squash_(nba.names[p])[-4:]:
            odd.append((r.season, r.overall_pick, nm, nba.names[p]))  # same pick, new name: Enes Kanter is Enes Freedom
        p = p if p is not None else near[0] if len(near) == 1 else nba.entity(f"d{r.season}-{r.overall_pick}", nm)
        if isinstance(p, int) and nba.names[p] != nm and nm not in nba.alias.get(p, []):
            nba.alias.setdefault(p, []).append(nm)
        pids.append(p)
    dr["pid"], dr["year"] = pids, dr.season
    print("NBA draft picks", len(dr), "| linked to a player", sum(isinstance(p, int) for p in pids), "| played under another name:", odd[:12])
    # 1990 to 2002 comes from the player list, which only has picks who played. Kept only where every pick is there.
    was_ = bio[bio.draftYear.between(1990, 2002) & (bio.draftNumber > 0) & bio.index.isin(set(ST.pid))]
    o90 = pd.DataFrame(dict(pid=was_.index, year=was_.draftYear.astype(int), overall_pick=was_.draftNumber.astype(int)))
    full_ = {v: [y for y in range(1990, 2003) if set(range(1, v + 1)) <= set(o90[o90.year == y].overall_pick)] for v in (1, 3, 5, 10, 14)}
    print("NBA drafts 1990 to 2002 with every top pick found:", {v: len(y) for v, y in full_.items()})
    first_club = ST.drop_duplicates("pid").set_index("pid").team
    dr["note"] = dr.team
    o90["note"] = ["first played for " + first_club[p] for p in o90.pid]
    DRA = pd.concat([o90, dr[["pid", "year", "overall_pick", "note"]]], ignore_index=True)
    DRA["season"] = DRA.year + 1
    DRP = lambda r: f"Pick {int(r.overall_pick)}, {int(r.year)}, {r.note}"
    DRT = "The team is the one that made the pick, even if the player was traded that night."
    DR = [(1990, 2026, "since 1990", 3), (2020, 2026, "in the 2020s (2020 to 2026)", 3), (2010, 2019, "in the 2010s", 3), (2000, 2009, "in the 2000s", 3), (1990, 1999, "in the 1990s", 3)]
    for a, z, words, wt in DR:
        X = DRA[DRA.year.between(a, z)]
        for v, text in ((1, "No. 1"), (3, "top-three"), (5, "top-five"), (10, "top-10")):
            if set(range(a, min(z, 2002) + 1)) <= set(full_[v]):
                nba.add("draft_top", f"Name a {text} pick in the NBA draft {words}", X[X.overall_pick <= v], DRP, "", weight=wt)
                nba.add("draft_top", f"Name an All-Star who was a {text} pick in the NBA draft {words}", X[(X.overall_pick <= v) & X.pid.isin(stars_)], DRP, "The years are the draft years.", weight=wt)
        nba.add("draft_top", f"Name an All-Star who was drafted outside the top 14 {words}", X[(X.overall_pick > 14) & X.pid.isin(stars_)], DRP, "Undrafted players do not count. The years are the draft years.", weight=wt)
        X = dr[dr.year.between(max(a, 2003), z)]
        w3 = "since 2003" if a == 1990 and z == 2026 else words if a >= 2010 else None
        if w3:
            for t, g in X.groupby("fr"):
                nba.add("draft_team", f"Name a player drafted by {the(t)} {w3}", g, DRP, was(t) + " " + DRT, team=t)
                nba.add("draft_team", f"Name a first-round pick of {the(t)} {w3}", g[g["round"] == 1], DRP, was(t) + " " + DRT, team=t, weight=2)
            named = X[X.college_name.notna()]
            for c, g in named.groupby("college_name"):
                nba.add("draft_college", f"Name an NBA draft pick from {c} {w3}", g, DRP, "")
            for v, text in ((1, "No. 1"), (5, "top-five"), (3, "top-three")):
                Z = named[named.overall_pick <= v]
                nba.add("which_college", f"Name a college that had a {text} pick in the NBA draft {w3}", Z.assign(pid=[college(nba, c) for c in Z.college_name]), lambda r: f"{r.athlete_display_name}, {int(r.year)}", "", noun="college", weight=wt)
    for c, n in dr[dr["round"] == 1].college_name.value_counts().items():
        nba.fame[college(nba, c)] = int(n)

    # ---------------------------------------------------------------- Colleges: the last one a player went to
    SN = {"Connecticut": "UConn", "Louisiana State": "LSU", "Southern California": "USC", "North Carolina State": "NC State", "St. John's (NY)": "St. John's", "St. John's, N.Y.": "St. John's", "Brigham Young": "BYU", "Nevada-Las Vegas": "UNLV", "Miami (FL)": "Miami", "Texas Christian": "TCU", "Southern Methodist": "SMU", "Massachusetts": "UMass", "Virginia Commonwealth": "VCU"}
    es = dr.dropna(subset=["college_id"]).drop_duplicates("college_id").set_index("college_id").college_name
    A_, B_ = bio.school.replace(SN), info.college_id.map(es).replace(SN)
    went = pd.concat([pd.DataFrame(dict(pid=s.index, school=s.values)) for s in (A_.dropna(), B_.dropna())]).drop_duplicates()
    went = went[~went.school.str.contains(r"^(?:None|No College|High School)|,|/| HS", regex=True)]
    U = ST.merge(went, on="pid")
    UT = "If a player went to more than one college, the last one counts. " + ON
    nu = U.groupby("school").pid.nunique().sort_values(ascending=False)
    print("NBA colleges:", nu.head(12).to_dict(), "| players whose two sources disagree:", int((went.groupby("pid").school.nunique() > 1).sum()))
    clg = lambda r: f"{r.team}, {Y(int(r.season))}"
    for rank_, c in enumerate(nu.index[:90]):
        X = U[U.school == c]
        nba.add("college", f"Name an NBA player who went to {c} (since 1954-55)", X, clg, UT, weight=2, unit="games")
        nba.add("college", f"Name an NBA All-Star who went to {c} (since 1954-55)", X[X.pid.isin(stars_)], clg, UT, weight=2, unit="games")
        for a, z, words, wt in ERA_ if rank_ < 45 else []:
            nba.add("college", f"Name {an(c)} {c} player who was in the NBA {words}", cut(X, a, z), clg, UT, unit="games")
    for (t, c), X in U[U.school.isin(set(nu.index[:30]))].groupby(["fr", "school"]):
        nba.add("college_team", f"Name {an(c)} {c} player who has played for {the(t)} (since 1954-55)", X, clg, was(t) + " " + UT, team=t, unit="games")

    # ---------------------------------------------------------------- Birthplaces: Wikidata's place, checked against ESPN's, since 1996-97
    wd = pd.read_csv(D / "nba" / "birthplaces.csv", dtype=str).drop_duplicates("id").set_index("id")
    TODAY = {"United States": "United States", "People's Republic of China": "China", "Republic of Ireland": "Ireland", "The Bahamas": "Bahamas", "Türkiye": "Turkey", "USA": "United States", "England": "United Kingdom", "Scotland": "United Kingdom",
             "Kingdom of the Netherlands": "Netherlands", "Bosnia & Herzegovina": "Bosnia and Herzegovina", "West Germany": "Germany", "United States Virgin Islands": "US Virgin Islands", "Virgin Islands": "US Virgin Islands"}
    # Wikidata mistakes a town of the same name abroad for these three, and neither source names a country for the rest.
    KNOWN = {"Matt Carroll": "United States", "Bobby Jackson": "United States", "Kendall Gill": "United States", "Luca Vildoza": "Argentina", "Alex Antetokounmpo": "Greece", "Malcolm Cazalon": "France", **dict.fromkeys(("Andy Panko", "Etan Thomas", "Trey McKinney-Jones", "Trey Johnson", "Mike McDonald", "Stanton Kidd", "Vernon Macklin", "Ryan Robertson"), "United States")}
    STATES = set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split())
    U = ST[ST.season >= 1997].copy()
    ids, land, place, lost_ = {}, {}, {}, []
    for e in raw_names:
        ids.setdefault(merged.get(e, e), []).append(str(int(e)))
    for p in set(U.pid):
        got = next((wd.loc[e] for e in ids.get(p, []) if e in wd.index and isinstance(wd.loc[e].country, str)), None)
        espn = info.birth_country.get(p) or ("USA" if info.birth_state.get(p) in STATES else None)
        c = KNOWN.get(names[p]) or (got.country if got is not None else espn)
        if c == "United States" and espn in ("Puerto Rico", "Virgin Islands"):
            c = espn
        if not isinstance(c, str):
            lost_.append(names[p])
            continue
        land[p], place[p] = TODAY.get(c, c), got.place if got is not None and isinstance(got.place, str) and names[p] not in KNOWN else None
    assert not lost_, f"no birthplace: {lost_}"
    U["land"] = U.pid.map(land)
    born = lambda r: (f"{place[r.pid]}, " if place[r.pid] else "") + f"played for {r.team}, {Y(int(r.season))}"
    BT = "Where they were born, in today's countries, not who they play for. " + ON
    abroad = U[U.land != "United States"]
    NAMES = {"Netherlands": "the Netherlands", "United Kingdom": "the United Kingdom", "Bahamas": "the Bahamas", "Dominican Republic": "the Dominican Republic", "Czech Republic": "the Czech Republic", "Democratic Republic of the Congo": "DR Congo"}
    for c, X in abroad.groupby("land"):
        nba.add("born", f"Name an NBA player born in {NAMES.get(c, c)} since 1996-97", X, born, BT, weight=3, unit="games")
        for a, z, words, wt in ERA_[:3]:
            nba.add("born", f"Name a player born in {NAMES.get(c, c)} who played in the NBA {words}", cut(X, a, z), born, BT, unit="games")
    OUT_ = " Puerto Rico and the US Virgin Islands count as outside."
    for t, X in abroad.groupby("fr"):
        for a, z, words, wt in [(1997, 2027, "since 1996-97", 2)] + ERA_[:3]:
            nba.add("born_team", f"Name a player born outside the United States who {'has played' if a == 1997 else 'played'} for {the(t)} {words}", cut(X, a, z), lambda r: f"born in {NAMES.get(r.land, r.land)}, {Y(int(r.season))}", was(t) + " " + BT + OUT_, team=t, unit="games")
    X = AS[(AS.season >= 1997) & AS.pid.map(land).ne("United States")]
    nba.add("born", "Name an NBA All-Star born outside the United States since 1996-97", X, lambda r: f"born in {NAMES.get(land[r.pid], land[r.pid])}, All-Star in {Y(int(r.season))}", OUT_.strip(), weight=3)

    # ---------------------------------------------------------------- Names
    X = ST.join(first_last(names), on="pid")
    for col, tm, text, top_ in (("last", "surname_is", "with the surname {}", 60), ("first", "first_name", "called {}", 80), ("ini", "initials", "with the initials {}", 90)):
        n = X.groupby(col).pid.nunique()
        for v in n[(n >= MIN) & (n <= 90)].sort_values(ascending=False).index[:top_]:
            shown_ = f"{v[0]}.{v[1]}." if col == "ini" else v
            nba.add(tm, f"Name an NBA player {text.format(shown_)} (since 1954-55)", X[(X[col] == v) | (X.ini2 == v)], stint, ON + " Type the full name.", unit="games")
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
    fb.gate(known=1000, star=400)
    GT = "Men's World Cups. Own goals and shootout goals do not count."
    AT = "Men's World Cups. Must have got on the pitch."
    the = lambda c: f"the {c}" if c in ("Netherlands", "United States", "Soviet Union", "Republic of Ireland", "Czech Republic", "United Arab Emirates") else c
    ger = lambda c: " West Germany counts as Germany." if c == "Germany" else " Zaire counts as DR Congo." if c == "DR Congo" else ""
    pg = lambda r: f"v {r.opp}, {r.season}, {r.minute_label}"
    FE = [(1930, 2026, "up to 2026", 3), (2020, 2026, "in the 2020s (2022 and 2026)", 3), (2010, 2018, "in the 2010s (2010, 2014 and 2018)", 3), (2000, 2006, "in the 2000s (2002 and 2006)", 3), (1990, 1998, "in the 1990s (1990, 1994 and 1998)", 3)]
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
    for a, z, words, wt in [(1970, 2026, "since 1970", 3)] + FE[1:]:
        fb.add("final_played", f"Name a player who played in a World Cup final {words}", cut(ap, a, z), lambda r: f"{r.match_name}, {r.season}", AT, weight=wt)
    # ---------------------------------------------------------------- Finals, shootouts, cards, keepers, managers, countries
    for c, x in ap.groupby("side"):
        fb.add("final_team", f"Name a player who has played for {the(c)} in a World Cup final since 1970", x, lambda r: f"{r.season} final, {r.match_name.replace(' vs ', ' v ')}", AT + ger(c), team=c, weight=2)
    subs = men("substitutions")
    subs = subs[subs.coming_on == 1][["tournament_id", "match_id", "match_name", "stage_name", "team_name", "pid"]]
    on = pd.concat([subs, pd.DataFrame(ON26)], ignore_index=True).assign(season=lambda d: d.tournament_id.str[-4:].astype(int), side=lambda d: one(d.team_name))
    SINCE = [(1970, 2026, "since 1970", 3)] + FE[1:]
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
    for a, z, words, wt in [(1982, 2026, "up to 2026", 3)] + FE[1:]:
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
    for p in star.index[:260]:
        X = sq.merge(sq.loc[sq.pid == p, ["season", "side"]].drop_duplicates(), on=["season", "side"])
        fb.add("mate", f"Name a World Cup teammate of {fb.names[p]}", X[X.pid != p].drop_duplicates(["pid", "season"]), lambda r: f"{r.side}, {r.season}", "Picked in the same World Cup squad, even if they did not play.", team=fb.names[p], weight=2, unit="World Cups")
    keep = apps.merge(sq[["season", "pid", "position_code"]].drop_duplicates(["season", "pid"]).rename(columns={"position_code": "pos"}), on=["season", "pid"], how="left")
    print("World Cup appearances with no squad position:", int(keep.pos.isna().sum()))
    keep = keep[keep.pos == "GK"]
    for a, z, words, wt in SINCE:
        fb.add("country_keeper", f"Name a goalkeeper who played at the World Cup {words}", cut(keep, a, z), mm, AT, weight=wt, unit="games")
    SQT = "Men's World Cups. Being in the squad is enough."
    WHO = dict(GK="goalkeeper", DF="defender", MF="midfielder", FW="forward")
    sqp = lambda r: f"{r.side}, {r.season}"
    listed = sq.groupby("position_code").pid.agg(set)
    for c in sorted(sq.side.unique()):
        X = sq[sq.side == c].sort_values("season")
        for a, z, words, wt in [(1970, 2026, "since 1970", 2)] + FE[1:]:
            has_ = "has been" if a == 1970 else "was"
            fb.add("country_squad", f"Name a player who {has_} in a World Cup squad for {the(c)} {words}", cut(X, a, z), sqp, SQT + ger(c), team=c, weight=2, unit="World Cups")
            for g, noun_ in WHO.items():
                fb.add("country_position", f"Name a {noun_} who {has_} in a World Cup squad for {the(c)} {words}", cut(X[X.pid.isin(listed[g])], a, z), sqp, SQT + ger(c), team=c, unit="World Cups")
        for y in (2018, 2022, 2026):
            fb.add("country_squad", f"Name a player in the {'Dutch' if c == 'Netherlands' else c} World Cup squad ({y})", X[X.season == y], sqp, SQT, team=c)
    gpos = goals[goals.pid.isin(set(sq.pid))]
    for g, noun_ in WHO.items():
        for a, z, words, wt in [(1970, 2026, "since 1970", 3)] + FE[1:]:
            fb.add("country_position", f"Name a {noun_} who {'has ' if a == 1970 else ''}scored at the World Cup {words}", cut(gpos[gpos.pid.isin(listed[g])], a, z), pg, GT + " Anyone picked at that position for a World Cup counts.", weight=3)
        for c in sorted(goals.side.unique()):
            fb.add("country_position", f"Name a {noun_} who has scored for {the(c)} at the World Cup since 1970", cut(gpos[gpos.pid.isin(listed[g]) & (gpos.side == c)], 1970, 2026), pg, GT + ger(c), team=c)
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
    for a, z, words, wt in [(1930, 2022, "up to 2022", 3)] + FE[2:]:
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
