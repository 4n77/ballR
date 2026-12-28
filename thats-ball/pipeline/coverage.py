"""Measures what each source really holds and writes coverage.json.

A season only counts as complete when every game played is present AND the numbers add up.
"first" is the start of the unbroken run of complete seasons that reaches "last", because a
"since X" question has to be true for every season from X on.

Usage: python3 -I coverage.py <data dir> <coverage.json>
"""
import json
import sys
from pathlib import Path

import pandas as pd

D, OUT = Path(sys.argv[1]), Path(sys.argv[2])
entries = []


def span(ok: dict):
    """ok: season -> bool. Returns (first, last, broken seasons) for the latest unbroken run."""
    seasons = sorted(ok)
    good = [s for s in seasons if ok[s]]
    if not good:
        return None, None, seasons
    last = first = good[-1]
    while ok.get(first - 1):
        first -= 1
    return first, last, [s for s in seasons if not ok[s]]


def add(sport, competition, stat, ok, starts, label=str, status="ready", note="", in_progress=None):
    first, last, broken = span(ok)
    entries.append(dict(
        sport=sport, competition=competition, stat=stat, status=status if first is not None else "blocked",
        first=label(first) if first is not None else None, last=label(last) if last is not None else None,
        competition_started=label(starts), needs_since=first is not None and first > starts,
        in_progress=label(in_progress) if in_progress else None,
        incomplete_seasons=[label(s) for s in broken], note=note))


# ---------------------------------------------------------------- NFL (season = year it started)
N = D / "nfl"
games = pd.read_csv(N / "games.csv", low_memory=False)
games = games[games.result.notna()]
LAST = int(games.season.max())
week = pd.concat([pd.read_csv(N / f"stats_player_week_{y}.csv", low_memory=False) for y in range(1999, LAST + 1)])
running = LAST if not (games[games.season == LAST].game_type == "SB").any() else None

NFL_STATS = ["passing_yards", "passing_tds", "passing_interceptions", "completions", "attempts", "carries",
             "rushing_yards", "rushing_tds", "receptions", "targets", "receiving_yards", "receiving_tds",
             "def_sacks", "def_interceptions", "def_tackles_solo", "fg_made"]
have = set(week.game_id)
for comp, mask, begun in (("regular_season", games.game_type == "REG", 1920), ("playoffs", games.game_type != "REG", 1933)):
    gs = games[mask]
    whole = {int(y): set(g.game_id) <= have for y, g in gs.groupby("season")}
    ids = set(gs.game_id)
    w = week[week.game_id.isin(ids)]
    for stat in NFL_STATS:
        # A stat the source stopped recording shows up as a season average far below normal.
        avg = w.groupby("season")[stat].sum() / w.groupby("season").game_id.nunique()
        mid = avg.median()
        ok = {y: whole[y] and avg.get(y, 0) > 0.5 * mid for y in whole if y != running}
        note = ""
        status = "ready"
        if stat == "def_tackles_solo":
            status, note = "unverified", "Counted from play-by-play. Not checked against official tackle totals."
        add("nfl", comp, stat, ok, begun, status=status, note=note, in_progress=running if whole.get(running) else None)

missing = sorted(set(games.game_id) - have)
# Do the scoring plays add up to the final score?
sc = week.copy()  # one defragmented copy
num = sc.select_dtypes("number").columns
sc[num] = sc[num].fillna(0)
sc["pts"] = 6 * (sc.passing_tds + sc.rushing_tds + sc.special_teams_tds + sc.def_tds + sc.fumble_recovery_tds) \
    + 3 * sc.fg_made + sc.pat_made + 2 * (sc.passing_2pt_conversions + sc.rushing_2pt_conversions + sc.def_safeties)
t = sc.groupby(["season", "game_id", "team"]).pts.sum().reset_index()
long = pd.concat([games[["game_id", f"{s}_team", f"{s}_score"]].set_axis(["game_id", "team", "score"], axis=1) for s in ("home", "away")])
m = t.merge(long, on=["game_id", "team"])
# Team safeties and defensive two-point returns have no player attached, so a gap of 2 or 4 is expected.
# Anything else would mean a missing touchdown or kick.
m["off"] = ~(m.score - m.pts).isin([0, 2, 4])
agree = m.groupby("season").agg(teams=("off", "size"), exact=("pts", lambda p: int((p == m.loc[p.index, "score"]).sum())), wrong=("off", "sum"))

# Rosters: is everyone who recorded a stat on that team's roster file?
# Rosters use old team codes; stats files use today's code for the franchise in every season.
OLD = dict(ARZ="ARI", BLT="BAL", CLV="CLE", HST="HOU", OAK="LV", SD="LAC", SL="LA", STL="LA")
roster_gap = {}
rosters = {}
for y in range(1920, LAST + 1):
    f = N / f"roster_{y}.csv"
    if f.exists():
        rosters[y] = pd.read_csv(f, low_memory=False)
for y in range(1999, LAST + 1):
    a = set(zip(week[week.season == y].player_id, week[week.season == y].team))
    b = set(zip(rosters[y].gsis_id, rosters[y].team.replace(OLD)))
    roster_gap[y] = (len(a - b), len(a))
snaps = {}
for y in range(2012, LAST + 1):
    f = N / f"snap_counts_{y}.csv"
    s = pd.read_csv(f) if f.exists() else pd.DataFrame({"game_id": []})
    snaps[y] = set(games[games.season == y].game_id) <= set(s.game_id)
add("nfl", "regular_season", "played_for_team", {y: v for y, v in snaps.items() if y != running}, 1920,
    note="Proven by snap counts. Before this, linemen and others with no stats cannot be shown to have played.",
    in_progress=running if snaps.get(running) else None)
draft = pd.read_csv(N / "draft_picks.csv")
dr = {int(y): len(g) == g.pick.max() and not g.pick.duplicated().any() for y, g in draft.groupby("season")}
add("nfl", "draft", "pick", dr, 1936)

# ---------------------------------------------------------------- NBA (source labels a season by its end year)
box = pd.concat([pd.read_csv(f, low_memory=False) for f in sorted((D / "nba").glob("player_box_*.csv"))])
real = box.groupby("team_id").game_id.nunique().loc[lambda s: s > 150].index
box = box[box.team_id.isin(real) & box.opponent_team_id.isin(real)]  # drops All-Star and exhibition sides
season = lambda y: f"{y - 1}-{str(y)[2:]}"
# Games actually played. 82 per team except: lockouts (1999, 2012), Boston v Indiana cancelled (2013), Covid (2020, 2021).
expect = {1994: 1107, 1995: 1107, 1999: 725, 2012: 990, 2013: 1229, 2020: 1059, 2021: 1080}
nba = {}
for y, g in box.groupby("season"):
    y = int(y)
    r = g[g.season_type == 2]
    n = r.game_id.nunique()
    want = expect.get(y, 1189 if y < 2005 else 1230)
    cup = 1 if y >= 2024 else 0  # the NBA Cup final is tagged regular season but does not count as one

    def bad(q):
        s = q.groupby(["game_id", "team_id"]).agg(p=("points", "sum"), t=("team_score", "first"))
        return int((s.p != s.t).sum())
    po = g[g.season_type == 3]
    sides = po.drop_duplicates(["game_id", "team_id"])
    o = sides.merge(sides[["game_id", "team_id", "team_score"]], left_on=["game_id", "opponent_team_id"], right_on=["game_id", "team_id"], suffixes=("", "_o"))
    o["won"] = o.team_score > o.team_score_o
    o["pair"] = [tuple(sorted(z)) for z in zip(o.team_id, o.opponent_team_id)]
    top = o.groupby(["pair", "team_id"]).won.sum().groupby("pair").max()
    # First round was best of five until 2002, so 8 series end on 3 wins and 7 on 4.
    series = sorted(top.tolist()) == ([4] * 15 if y >= 2003 else [3] * 8 + [4] * 7)
    nba[y] = dict(games=n - cup, expected=want, team_boxes_off=bad(r), playoff_series_ok=series, playoff_boxes_off=bad(po))
latest = max(nba)
reg = {y: v["games"] == v["expected"] and v["team_boxes_off"] == 0 for y, v in nba.items() if y != latest}
play = {y: v["playoff_series_ok"] and v["playoff_boxes_off"] == 0 for y, v in nba.items() if y != latest}
for stat in ["points", "rebounds", "assists", "steals", "blocks", "turnovers", "three_point_field_goals_made", "played_for_team"]:
    for comp, ok in (("regular_season", reg), ("playoffs", play)):
        add("nba", comp, stat, ok, 1947, season, note="ESPN box scores only. A fuller source is needed; see DATA_SOURCES.md.")

# ---------------------------------------------------------------- Football: men's World Cup
W = D / "worldcup" / "data-csv"
men = lambda f: (lambda d: d[d.tournament_name.str.contains("Men's")])(pd.read_csv(W / f"{f}.csv", low_memory=False))
mt, gl, ap, sq = men("matches"), men("goals"), men("player_appearances"), men("squads")
wc_goals, wc_apps, wc_squads = {}, {}, {}
for tid, x in mt.groupby("tournament_id"):
    y = int(tid[-4:])
    wc_goals[y] = int((x.home_team_score + x.away_team_score).sum()) == int((gl.tournament_id == tid).sum())
    a = ap[ap.tournament_id == tid]
    xi = a[a.starter == 1].groupby(["match_id", "team_id"]).size()
    wc_apps[y] = set(a.match_id) == set(x.match_id) and len(xi) == 2 * len(x) and bool((xi == 11).all())
    wc_squads[y] = sq[sq.tournament_id == tid].team_id.nunique() == len(set(x.home_team_id) | set(x.away_team_id))
years = sorted(wc_goals)
rank = {y: i for i, y in enumerate(years)}
for stat, ok, state in (("goals", wc_goals, "ready"), ("played_in_match", wc_apps, "ready"), ("in_squad", wc_squads, "unverified")):
    add("football", "mens_world_cup", stat, {rank[y]: v for y, v in ok.items()}, 0, lambda i: str(years[i]), status=state,
        note="Stops at 2022. Questions must say \"up to 2022\" until the 2026 tournament is added.")
wiki = json.loads((D / "wikidata.json").read_text()) if (D / "wikidata.json").exists() else {}
for key, sport, comp, stat in (("european_cup_final_players", "football", "champions_league_final", "played_in_final"),
                               ("nba_mvp", "nba", "awards", "mvp"), ("nba_finals_mvp", "nba", "awards", "finals_mvp")):
    if key in wiki:
        gaps = wiki[key].get("missing_or_wrong", wiki[key].get("missing_years"))
        entries.append(dict(sport=sport, competition=comp, stat=stat, status="unverified", first=None, last=None,
                            competition_started=str(wiki[key]["first"]), needs_since=None, in_progress=None,
                            incomplete_seasons=[str(y) for y in gaps],
                            note="Wikidata only. Needs a second source to fill the gaps and confirm the rest."))
for comp in ("champions_league", "premier_league", "la_liga", "serie_a", "bundesliga", "ligue_1", "euros"):
    entries.append(dict(sport="football", competition=comp, stat="*", status="blocked", first=None, last=None,
                        competition_started=None, needs_since=None, in_progress=None, incomplete_seasons=[],
                        note="No source downloaded yet."))
for sport in ("nfl", "nba", "football"):
    entries.append(dict(sport=sport, competition="awards_and_finals", stat="*", status="blocked", first=None, last=None,
                        competition_started=None, needs_since=None, in_progress=None, incomplete_seasons=[],
                        note="All other awards and finals. Needs Wikidata and Wikipedia."))

OUT.write_text(json.dumps(dict(
    rule="Only status 'ready' may be used by the question generator.",
    entries=entries,
    evidence=dict(
        nfl_missing_games=missing,
        nfl_team_scores={int(k): {c: int(x) for c, x in r.items()} for k, r in agree.iterrows()},
        nfl_stat_players_not_on_roster={y: f"{a} of {b}" for y, (a, b) in roster_gap.items()},
        wikidata=wiki,
        nba_by_season={season(y): v for y, v in nba.items()},
    )), indent=1) + "\n")
for e in entries:
    print(f"{e['status']:10} {e['sport']:8} {e['competition']:18} {e['stat']:30} {e['first']} to {e['last']}  running={e['in_progress']}")
print(agree.T.to_string()); print(roster_gap); print(missing)
