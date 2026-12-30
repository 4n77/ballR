"""Builds the pack mode's data: rated NBA players and a ladder of 184 real teams.

Usage: python3 -W ignore -I pipeline/build_five.py .data preview/data/five.json [--show]

Player rating: best five seasons, whole career and honours. Every season is measured against that season's
regulars, so 1965 and 2025 are compared fairly. The rating is an estimate and the game keeps it hidden.
Team strength: points margin, win-loss record and playoff run. Needs NBA.com files in .data/nba_kaggle.
"""
import glob
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

D, OUT, SHOW = Path(sys.argv[1]), Path(sys.argv[2]), "--show" in sys.argv
K = D / "nba_kaggle"
season = lambda g: (g // 100000 % 100).map(lambda y: 1901 + y if y >= 46 else 2001 + y)

# ------------------------------------------------------------------ box scores
num = ["numMinutes", "points", "assists", "blocks", "steals", "reboundsTotal", "fieldGoalsAttempted", "freeThrowsAttempted"]
p = pd.read_csv(K / "PlayerStatistics.csv", usecols=["personId", "gameId", "gameDateTimeEst", "gameType", "playerteamId", "playerteamCity", "playerteamName", "opponentteamName"] + num, low_memory=False)
p["numMinutes"] = p.numMinutes.astype(str).str.split(":").str[0]
for c in num:
    p[c] = pd.to_numeric(p[c], errors="coerce")
p["season"] = season(p.gameId)
p["kind"] = p.gameType.astype(str)
on = (p.numMinutes > 0) | (p.points > 0) | (p.reboundsTotal > 0)
reg = p[on & (p.kind.eq("Regular Season") | p.kind.str.contains("Cup|in-season", na=False))]
s = reg.groupby(["personId", "season"]).agg(g=("gameId", "nunique"), mi=("numMinutes", "sum"), pts=("points", "sum"), reb=("reboundsTotal", "sum"), ast=("assists", "sum"), stl=("steals", "sum"), blk=("blocks", "sum"), fga=("fieldGoalsAttempted", "sum"), fta=("freeThrowsAttempted", "sum")).reset_index()
for c in ("pts", "reb", "ast"):
    s[c + "_"] = s[c] / s.g
s["def_"] = (s.stl + s.blk) / s.g
s["ts"] = s.pts / (2 * (s.fga + .44 * s.fta)).replace(0, np.nan)
rated = []
for y, d in s.groupby("season"):
    need = .35 * d.g.max()
    base = d[d.g >= need]
    base = base.nlargest(max(60, int(len(base) * .6)), "mi" if base.mi.sum() > 0 else "pts")
    z = lambda c: ((d[c] - base[c].mean()) / (base[c].std() or 1)).fillna(0)
    # Steals and blocks were first counted in 1973-74. Before that, rebounds stand in for them.
    v = z("pts_") + .45 * z("reb_") + .55 * z("ast_") + .3 * z("def_" if y >= 1974 else "reb_") + .3 * z("ts").clip(-2, 2)
    rated.append(d.assign(z=v.where(d.g >= need)))
s = pd.concat(rated)

# ------------------------------------------------------------------ teams
T = pd.read_csv(K / "TeamStatistics.csv", usecols=["gameId", "gameDateTimeEst", "teamCity", "teamName", "teamId", "win", "teamScore", "opponentScore", "gameType"], low_memory=False).drop_duplicates(["gameId", "teamId"])
T["season"] = season(T.gameId)
finals = p[p.kind.eq("Playoffs")].sort_values("gameDateTimeEst").groupby("season").gameId.last()
champs = T[T.gameId.isin(finals) & (T.win == 1)][["season", "teamId"]].assign(ch=1)

# ------------------------------------------------------------------ honours and rating
a = pd.read_csv(K / "PlayerAwards.csv", low_memory=False)
a = a[a.winner.astype(str) == "True"]


def won(award, result=None):
    x = a[a.award == award]
    x = x if result is None else x[x.result == result]
    return x.drop_duplicates(["personId", "season"]).groupby("personId").size()


ring = p[on & p.kind.eq("Playoffs")].merge(champs, left_on=["season", "playerteamId"], right_on=["season", "teamId"]).groupby(["personId", "season"]).size()
ring = ring[ring >= 5].groupby("personId").size()
r = s.groupby("personId").agg(g=("g", "sum"), a=("season", "min"), b=("season", "max"), ast=("ast", "sum"), mi=("mi", "sum"))
r["peak"] = s.groupby("personId").z.apply(lambda z: np.mean((list(z.dropna().nlargest(5)) + [-1.5] * 5)[:5]))
r["career"] = s.groupby("personId").z.apply(lambda z: (z.dropna() + 1).clip(0).sum())
H = dict(mvp=won("MVP"), fm=won("Finals MVP"), n1=won("All-NBA", "1st Team"), n2=won("All-NBA", "2nd Team"), n3=won("All-NBA", "3rd Team"), d1=won("All-Defensive", "1st Team"), d2=won("All-Defensive", "2nd Team"), dp=won("DPOY"), al=won("All-Star"), ring=ring)
for k, v in H.items():
    r[k] = v
r = r.fillna({k: 0 for k in H})
cap = lambda x, c: np.minimum(x, c) + .35 * (x - c).clip(0)  # each extra honour past c counts for less
star = np.minimum(r.ring, r.al)
r["score"] = 1.35 * r.peak + .14 * r.career + cap(r.mvp, 3) * 1.5 + cap(r.fm, 3) * .9 + cap(r.n1, 8) * .55 + cap(r.n2, 6) * .35 + cap(r.n3, 5) * .25 + cap(r.d1, 6) * .2 + cap(r.d2, 6) * .12 + cap(r.dp, 3) * .4 + cap(r.al, 12) * .3 + star * .75 + (r.ring - star).clip(0, 4) * .3
B = pd.read_csv(K / "Players.csv", low_memory=False).drop_duplicates("personId").set_index("personId")
r = r.join(B[["firstName", "lastName", "heightInches", "jersey", "guard", "forward", "center"]]).dropna(subset=["lastName"])
r["name"] = (r.firstName.fillna("") + " " + r.lastName).str.strip()
r["name_"] = r.index
r = r.sort_values(["score", "g"], ascending=False)

# ------------------------------------------------------------------ positions
E = pd.concat([pd.read_csv(f, usecols=["athlete_id", "team_display_name", "athlete_position_abbreviation", "athlete_jersey"]) for f in sorted(glob.glob(str(D / "nba/player_box_*.csv")))])
E = E.merge(pd.read_csv(D / "nba/link.csv", usecols=["personId", "pid"]).rename(columns={"pid": "athlete_id"}), on="athlete_id")
most = lambda x: x.mode()[0]
espn = E[E.athlete_position_abbreviation.isin(["PG", "SG", "SF", "PF", "C"])].groupby("personId").athlete_position_abbreviation.agg(most).to_dict()
shirt = E.dropna(subset=["athlete_jersey"])
shirt = shirt.assign(team=shirt.team_display_name.str.split().str[-1]).groupby(["personId", "team"]).athlete_jersey.agg(most).to_dict()
SPOTS = ["PG", "SG", "SF", "PF", "C"]
# Where the height and stats rule below gets a well-known player wrong.
FIX = dict(line.split(":") for line in """
Tim Duncan:PF C
Kevin Durant:SF PF
Larry Bird:SF PF
Karl Malone:PF C
Charles Barkley:SF PF
Joel Embiid:C
Elgin Baylor:SF PF
Dolph Schayes:PF C
Bob Pettit:PF C
Dwyane Wade:PG SG
Clyde Drexler:SG SF
Scottie Pippen:SF PF
Kawhi Leonard:SF PF
Julius Erving:SF PF
Paul George:SG SF
Rick Barry:SF
Elvin Hayes:PF C
Russell Westbrook:PG
Dwight Howard:C
Tracy McGrady:SG SF
Allen Iverson:PG SG
George Gervin:SG SF
Neil Johnston:C
Bob McAdoo:PF C
Paul Arizin:SF
Jayson Tatum:SF PF
Jimmy Butler III:SF PF
Grant Hill:SG SF
Alex English:SF
Kevin McHale:PF C
Vince Carter:SG SF
Jerry Lucas:PF C
Adrian Dantley:SF
Tim Hardaway:PG
Chris Bosh:PF C
Draymond Green:PF C
Ed Macauley:PF C
Shawn Marion:SF PF
Chris Mullin:SG SF
Tom Heinsohn:SF PF
Elton Brand:PF C
James Worthy:SF PF
Wes Unseld:C
Billy Cunningham:SF PF
Artis Gilmore:C
Deron Williams:PG
Dave Bing:PG SG
Reggie Miller:SG
Larry Nance:PF C
Spencer Haywood:PF C
Pascal Siakam:PF C
Antoine Walker:SF PF
Andre Iguodala:SG SF
Anfernee Hardaway:PG SG
Joe Johnson:SG SF
Dave DeBusschere:SF PF
Vern Mikkelsen:PF
Joe Fulks:SF PF
Paul Millsap:PF C
Mark Aguirre:SF
Walter Davis:SG SF
Bob Dandridge:SF
Carlos Boozer:PF C
Zach Randolph:PF C
Jim Pollard:SF
Nate Archibald:PG
Bill Sharman:SG
Donovan Mitchell:SG
Gus Johnson:PF
Bailey Howell:SF PF
Harry Gallatin:PF C
Buck Williams:PF C
Antawn Jamison:SF PF
Tom Chambers:SF PF
Jamaal Wilkes:SF
Dennis Rodman:SF PF
Zion Williamson:PF
Lamar Odom:SF PF
Ron Harper:PG SG
Jack Twyman:SF
Dan Roundfield:PF C
Rasheed Wallace:PF C
Josh Smith:SF PF
Terry Cummings:SF PF
George McGinnis:SF PF
Horace Grant:PF C
Chet Walker:SF
Maurice Lucas:PF C
Dan Issel:PF C
Cliff Hagan:SF
Bobby Jones:SF PF
Larry Johnson:SF PF
Joakim Noah:C
Earl Monroe:PG SG
Lafayette Lever:PG SG
Jason Terry:PG SG
Bill Bridges:SF PF
Maurice Stokes:PF C
Truck Robinson:PF C
Paul Silas:PF C
Connie Hawkins:SF PF
George Yardley:SF
Willie Naulls:SF PF
Scottie Barnes:SF PF
Luol Deng:SF PF
Juwan Howard:PF C
Nikola Vucevic:C
Domantas Sabonis:PF C
Robert Horry:SF PF
Bruce Bowen:SF
A.C. Green:SF PF
Rashard Lewis:SF PF
Peja Stojakovic:SF
Hedo Turkoglu:SF
Udonis Haslem:PF C
Clifford Robinson:PF C
Danny Manning:SF PF
""".strip().splitlines() if line)


def spots(x):
    if x["name"] in FIX:
        return FIX[x["name"]].split()
    h, G, F, C = x.heightInches if x.heightInches == x.heightInches else 78, x.guard == 1, x.forward == 1, x.center == 1
    ast = 36 * x.ast / x.mi if x.mi else 3
    e = espn.get(x.name_) if x.b >= 1997 else None
    if not e:
        e = ("PG" if ast >= 5 or h <= 73 else "SG") if G and not C else ("SF" if h <= 79 else "PF") if F and not C else "PF" if F and h <= 81 else "C"
    two = {"PG": "SG" if h >= 75 or ast < 6 else None,
           "SG": "PG" if ast >= 4.6 and h <= 77 else "SF" if F or h >= 78 else None,
           "SF": "SG" if G or h <= 78 else "PF" if h >= 80 else None,
           "PF": "C" if C or h >= 83 else "SF" if h <= 80 else None,
           "C": "PF" if F or h <= 81 else None}[e]
    return sorted({e, two} - {None}, key=SPOTS.index)


# ------------------------------------------------------------------ tiers: 15 at the top, then wider and wider
r = r[(r.g >= 150) | (r.score > 6)]
top = r.head(330)
rest = r.iloc[330:1000]
rest = rest.assign(known=np.log(rest.g) + (rest.b - 2027).clip(-45) / 22 + rest.score * .12 + rest.ring * .1).nlargest(270, "known").sort_values("score", ascending=False)
pool = pd.concat([top, rest])
CUT = [(15, 4, 92, 100), (60, 3, 80, 92), (170, 2, 66, 80), (330, 1, 52, 66), (len(pool), 0, 38, 52)]
club = p[on].groupby(["personId", "playerteamId"]).agg(n=("gameId", "size"), last=("gameDateTimeEst", "max")).reset_index().sort_values("n").drop_duplicates("personId", keep="last").set_index("personId")
names = p[on].groupby(["personId", "playerteamId", "playerteamCity", "playerteamName"]).size().reset_index(name="n").sort_values("n").drop_duplicates("personId", keep="last").set_index("personId")
rows, lo = [], 0
for hi, tier, a_, b_ in CUT:
    d = pool.iloc[lo:hi]
    for i, (pid, x) in enumerate(d.iterrows()):
        v = round(b_ - (b_ - a_) * i / max(1, len(d) - 1), 1)
        jersey = str(x.jersey).split(".")[0] if str(x.jersey) not in ("nan", "") else ""
        jersey = jersey or str(shirt.get((pid, names.playerteamName[pid].split()[-1]), "")).split(".")[0]
        rows.append([int(pid), x.firstName if x.firstName == x.firstName else "", x.lastName, tier, v, "".join(str(SPOTS.index(k)) for k in spots(x)), names.playerteamName[pid], jersey])
    lo = hi

# ------------------------------------------------------------------ the ladder
R = T[T.gameType.eq("Regular Season") & T.season.between(1955, 2026)]
t = R.sort_values("gameDateTimeEst").groupby(["season", "teamId"]).agg(g=("win", "size"), w=("win", "sum"), f=("teamScore", "sum"), o=("opponentScore", "sum"), city=("teamCity", "last"), name=("teamName", "last")).reset_index()
t = t[t.g >= .9 * t.groupby("season").g.transform("max")]
P = T[T.gameType.eq("Playoffs")].assign(d=lambda d: d.teamScore - d.opponentScore).groupby(["season", "teamId"]).agg(pw=("win", "sum"), pg=("win", "size"), pd=("d", "sum")).reset_index()
t = t.merge(P, how="left").merge(champs, how="left").fillna(0)
t["m"] = (t.f - t.o) / t.g
sd = t.groupby("season").m.transform("std")
t["s"] = .6 * t.m + .4 * t.m / sd * 4.6 + np.where(t.pg > 0, t.pd / t.pg.clip(lower=1) * t.pg.clip(upper=16) / 16 * .35, -1) + t.pw * .09 + t.ch * 2.2 + (t.w / t.g - .5) * 45
t = t[t.season != 2001].sort_values("s", ascending=False)  # the file has only half of 2000-01
keep = t[t.ch == 1]
other = t[t.ch == 0]
used = keep.name.value_counts().to_dict()
bins = np.linspace(other.s.max(), other.s.min(), 184 - len(keep) + 1)
take = []
other = other.assign(bin=pd.qcut(-other.s, 184 - len(keep), labels=False))
for _, d in other.groupby("bin"):
    d = d.assign(u=d.name.map(lambda n: used.get(n, 0)) - (d.season >= 1985) * 2.5 - (d.season >= 2000))
    x = d.sort_values(["u", "s"]).iloc[0]
    used[x["name"]] = used.get(x["name"], 0) + 1
    take.append(x)
worst = other.sort_values("s").head(3)
best = other[(other.season == 2016) & (other["name"] == "Warriors")]  # 73 wins, no title
rest_ = pd.DataFrame(take)
rest_ = rest_[~rest_.index.isin([*worst.index, *best.index])]
rest_ = rest_.iloc[: 184 - len(keep) - len(worst) - len(best)]
L = pd.concat([keep, best, rest_, worst]).drop_duplicates(["season", "teamId"]).sort_values("s", ascending=False)
teams = [[int(x.season), x.city, x["name"], int(x.w), int(x.g - x.w), int(x.ch)] for _, x in L.iterrows()]
assert len(teams) == 184, len(teams)

# ------------------------------------------------------------------ Christmas Day games, for the holiday cards
day = p[on & p.kind.eq("Regular Season") & p.gameDateTimeEst.astype(str).str[5:10].eq("12-25") & p.personId.isin(pool.index)]
day = day.assign(v=day.points + 1.1 * day.reboundsTotal.fillna(0) + 1.4 * day.assists.fillna(0) + 2.5 * (day.steals.fillna(0) + day.blocks.fillna(0))).sort_values("v", ascending=False).drop_duplicates("personId").head(12)
xmas = [[int(x.personId), int(x.season) - 1, f"{int(x.points)} points, {int(x.reboundsTotal)} rebounds" + (f", {int(x.assists)} assists" if x.assists > 0 else ""), x.opponentteamName] for _, x in day.iterrows()]

OUT.write_text(json.dumps(dict(players=rows, teams=teams, xmas=xmas), ensure_ascii=False, separators=(",", ":")))
print(len(rows), "players", len(teams), "teams", OUT.stat().st_size, "bytes")
if SHOW:
    n = lambda q: " | ".join(f"{x[1]} {x[2]} {'/'.join(SPOTS[int(k)] for k in x[5])} {x[6]} {x[7]}" for x in rows if x[3] == q)
    for q in (4, 3, 2, 1, 0):
        print("##", q, n(q))
    print(" ".join(f"{i}.{x[0]}{x[2]}({x[3]}-{x[4]})" for i, x in enumerate(teams, 1)))
    print(xmas)
