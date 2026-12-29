"""NBA seasons before 1996-97, plus awards and player details, from the Kaggle box score set.

Seasons from 1996-97 on keep the box scores already checked in build_bank.py. This script takes the older
seasons, and works out which NBA.com player number belongs to which ESPN player by comparing stat lines from
the seasons both sources cover. Usage: python3 -I old_nba.py <data dir>
Writes nba/old_box.csv, nba/link.csv (NBA.com number, player number used in the bank, name).
"""
import glob
import re
import sys
import unicodedata
from pathlib import Path

import pandas as pd

D = Path(sys.argv[1])
K, N = D / "nba_kaggle", D / "nba"
STATS = dict(points="points", reboundsTotal="rebounds", assists="assists", steals="steals", blocks="blocks", threePointersMade="three_point_field_goals_made")
use = ["personId", "firstName", "lastName", "gameId", "gameDateTimeEst", "playerteamCity", "playerteamName", "playerteamId", "opponentteamId", "opponentteamCity", "opponentteamName", "win", "numMinutes", "comment", *STATS]
p = pd.read_csv(K / "PlayerStatistics.csv", usecols=use, low_memory=False)
g = p.gameId.astype(str).str.zfill(10)
p["season_type"] = g.str[:3].map({"002": 2, "004": 3})  # preseason, All-Star and play-in games are left out
p = p[p.season_type.notna()].copy()
y = g[p.index].str[3:5].astype(int)
p["season"] = y + 1901 + (y < 46) * 100
p["name"] = (p.firstName.fillna("") + " " + p.lastName.fillna("")).str.split().str.join(" ")
p["day"] = (pd.to_datetime(p.gameDateTimeEst, errors="coerce").dt.normalize() - pd.Timestamp("1970-01-01")).dt.days
p = p.rename(columns=STATS)
S = list(STATS.values())
p[S] = p[S].apply(pd.to_numeric, errors="coerce").fillna(0).astype(int)
text = p.numMinutes.astype(str).str.extract(r"^(\d+)(?:[:.](\d+))?")
p["minutes"] = pd.to_numeric(text[0], errors="coerce").fillna(0) + (pd.to_numeric(text[1].str[:2], errors="coerce").fillna(0) > 0)

# ---- which NBA.com player is which ESPN player: the same stat line, for the same club, on the same day
e = pd.concat([pd.read_csv(f, usecols=["season", "season_type", "game_date", "athlete_id", "athlete_display_name", "team_display_name", *S]) for f in sorted(glob.glob(str(N / "player_box_*.csv")))])
e = e[(e.season >= 1997) & e.season_type.isin([2, 3]) & e.athlete_id.notna()].copy()
nick = lambda t: t.astype(str).str.split().str[-1]
e["club"], p["club"] = nick(e.team_display_name), nick(p.playerteamName)
e["day"] = e.game_date.astype(int)
key = ["day", "club", *S]
new = p[(p.season >= 1997) & (p[S].sum(axis=1) > 3)]
votes = pd.concat([new[key + ["personId"]].merge(e.assign(day=e.day + shift)[key + ["athlete_id"]], on=key) for shift in (0, 1, -1)]).groupby(["personId", "athlete_id"]).size().reset_index(name="n").sort_values("n", ascending=False)
best = votes.drop_duplicates("personId").set_index("personId")
total = votes.groupby("personId").n.sum()
flat = lambda t: re.sub(r"(jr|sr|iii|ii|iv)$", "", re.sub("[^a-z]", "", unicodedata.normalize("NFD", str(t).lower())))
espn = e.drop_duplicates("athlete_id", keep="last").set_index("athlete_id").athlete_display_name
mine = p.drop_duplicates("personId").set_index("personId").name
byname = {}
for i, n in espn.items():
    byname.setdefault(flat(n), []).append(i)
link, how = {}, {"stats": 0, "name": 0, "new": 0}
since = p.groupby("personId").season.max()
for i, n in mine.items():
    if i in best.index and (best.n[i] >= 3 or flat(espn[best.athlete_id[i]]) == flat(n)) and best.n[i] / total[i] > .5:
        link[i], kind = int(best.athlete_id[i]), "stats"
    elif since[i] >= 1997 and len(byname.get(flat(n), [])) == 1:
        link[i], kind = int(byname[flat(n)][0]), "name"
    else:
        link[i], kind = 100000000 + int(i), "new"
    how[kind] += 1
print("players", len(mine), how)
odd = [(mine[i], espn[t]) for i, t in link.items() if t in espn.index and flat(mine[i]) != flat(espn[t])]
print("same player, other spelling:", len(odd), odd[:60])
twice = pd.Series(link)[lambda s: s.duplicated(keep=False)]
print("two NBA.com numbers for one ESPN player:", [(mine[i], t) for i, t in twice.items()])
late = [mine[i] for i, t in link.items() if t > 100000000 and since[i] >= 1997]
print("played since 1996-97 but not linked:", len(late), late[:40])
pd.DataFrame([(i, t, mine[i]) for i, t in link.items()], columns=["personId", "pid", "name"]).to_csv(N / "link.csv", index=False)

o = p[p.season <= 1996].copy()
T = pd.read_csv(K / "TeamStatistics.csv", usecols=["gameId", "teamId", "teamScore"], low_memory=False).drop_duplicates(["gameId", "teamId"])
o = o.merge(T, left_on=["gameId", "playerteamId"], right_on=["gameId", "teamId"], how="left")
said = o.comment.fillna("").str.strip() != ""
o["on"] = ((o.minutes > 0) | (o[S].sum(axis=1) > 0) | ((o.season < 1986) & ~said)).astype(int)
o["pid"] = o.personId.map(link)
# The league credits Hakeem Olajuwon with 10 assists on 29 March 1990 (a quadruple-double). The file has 9.
q = (o.name == "Hakeem Olajuwon") & (o.gameId == 28900938)
assert q.sum() == 1
o.loc[q, "assists"] = 10
o["team"] = (o.playerteamCity + " " + o.playerteamName).replace({"Ft. Wayne Zollner Pistons": "Fort Wayne Pistons"})
o["opponent"] = (o.opponentteamCity + " " + o.opponentteamName).replace({"Ft. Wayne Zollner Pistons": "Fort Wayne Pistons"})
o["season_type"] = o.season_type.astype(int)
s = o.groupby(["gameId", "team", "season"]).agg(p=("points", "sum"), t=("teamScore", "first"), top=("points", "max")).reset_index()
s["gap"] = s.t - s.p
bad = s[s.gap != 0]
print("seasons 1946-47 to 1995-96: team games", len(s), "| points differ from the score in", len(bad), "| by more than 5:", int((bad.gap.abs() > 5).sum()), "| from 1990-91:", int((bad.season >= 1991).sum()))
near = bad[(bad.gap > 0) & ((bad.top // 10) != ((bad.top + bad.gap) // 10)) & (bad.top + bad.gap >= 40)]
print("games where the gap could hide a 40, 50 or 60 point night:", len(near)); print(near.to_string())
o[["pid", "name", "season", "season_type", "gameId", "day", "team", "opponent", "playerteamId", "opponentteamId", "win", "on", "minutes", *S]].to_csv(N / "old_box.csv", index=False)
