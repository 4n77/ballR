"""Finds NBA games that the ESPN box scores lack or get wrong, and rebuilds them from play-by-play.

Every regular season and playoff game from 1996-97 to 2020-21 is compared with the stats.nba.com play-by-play
archive (shufinskiy/nba_data). Writes nba_fill.csv: whole games, in the box score layout. Also writes nba_seen.csv:
for box score rows with no minutes and no "did not play" mark, whether the play-by-play names the player.
Usage: python3 -I fill_nba.py <data dir> [season end year ...]
"""
import re
import sys
import tarfile
import unicodedata
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

D = Path(sys.argv[1])
STATS = ["points", "rebounds", "assists", "steals", "blocks", "three_point_field_goals_made"]
norm = lambda s: re.sub(r"(jr|sr|iii|ii|iv)$", "", re.sub("[^a-z]", "", "".join(c for c in unicodedata.normalize("NFD", str(s).lower()) if not unicodedata.combining(c))))


def load(name, cols):
    with tarfile.open(D / "nba_pbp" / f"{name}.tar.xz") as t:
        return pd.read_csv(t.extractfile(t.getmembers()[0]), usecols=cols, low_memory=False)


def lines(year, po):
    """One row per player per game, counted from play-by-play."""
    k = "_po" if po else ""
    P = [f"PLAYER{i}_{c}" for i in (1, 2, 3) for c in ("ID", "NAME", "TEAM_NICKNAME")]
    e = load(f"nbastats{k}_{year - 1}", ["GAME_ID", "EVENTNUM", "EVENTMSGTYPE", "HOMEDESCRIPTION", "VISITORDESCRIPTION", "SCORE"] + P)
    e = e.drop_duplicates(["GAME_ID", "EVENTNUM"])
    d = e.HOMEDESCRIPTION.fillna("") + " " + e.VISITORDESCRIPTION.fillna("")
    made, three, ft = e.EVENTMSGTYPE == 1, d.str.contains("3PT"), (e.EVENTMSGTYPE == 3) & ~d.str.contains("MISS")
    out = []

    def add(mask, i, stat, v=1):
        x = e.loc[mask & e[f"PLAYER{i}_NAME"].notna(), ["GAME_ID", f"PLAYER{i}_ID", f"PLAYER{i}_NAME", f"PLAYER{i}_TEAM_NICKNAME"]]
        x.columns = ["game", "nid", "name", "nick"]
        out.append(x.assign(stat=stat, v=v[x.index] if hasattr(v, "index") else v))

    add(made, 1, "points", pd.Series(np.where(three, 3, 2), e.index))
    add(ft, 1, "points")
    add(made & three, 1, "three_point_field_goals_made")
    add(made, 2, "assists")
    add((e.EVENTMSGTYPE == 4), 1, "rebounds")
    add(e.EVENTMSGTYPE == 5, 2, "steals")
    add(e.EVENTMSGTYPE == 2, 3, "blocks")
    for i in (1, 2, 3):  # anyone named in the play-by-play was there
        add(e.EVENTMSGTYPE.between(1, 8) & (e.EVENTMSGTYPE != 7), i, "points", 0)
    x = pd.concat(out)
    x = x[x.nick.notna() & (x.nid > 0)]
    t = x.pivot_table(index=["game", "nick", "nid", "name"], columns="stat", values="v", aggfunc="sum", fill_value=0).reset_index()
    s = e[e.SCORE.notna()].drop_duplicates("GAME_ID", keep="last").set_index("GAME_ID").SCORE.str.extract(r"(\d+) - (\d+)").astype(int)
    return t.assign(po=po), s


def season(year):
    note = []
    box = pd.read_csv(D / "nba" / f"player_box_{year}.csv", low_memory=False)
    box = box[box.season_type.isin([2, 3])]
    n = box[box.season_type == 2].groupby("team_id").game_id.nunique()
    real = n[n > 20].index
    box = box[box.team_id.isin(real) & box.opponent_team_id.isin(real)].copy()
    box["nick"] = box.team_display_name.str.split().str[-1].replace({"Blazers": "Trail Blazers"})
    fills, check, seen = [], [], []
    unsure = box[box.minutes.isna() & (box.did_not_play == 0) & box.athlete_id.notna()]
    for po in (False, True):
        t, score = lines(year, po)
        t["nick"] = t.nick.replace({"Blazers": "Trail Blazers"})
        sd = load(f"shotdetail{'_po' if po else ''}_{year - 1}", ["GAME_ID", "GAME_DATE"]).drop_duplicates("GAME_ID").set_index("GAME_ID").GAME_DATE
        b = box[box.season_type == (3 if po else 2)]
        # Same date (ESPN stores some games a day later) and the same two teams: the same game.
        g = b.groupby("game_id").agg(day=("game_date", "first"), two=("nick", lambda s: frozenset(s)))
        espn = {}
        for gid, r in g.iterrows():
            espn[(r.day, r.two)] = gid
        teams = t.groupby("game").nick.agg(lambda s: frozenset(s))
        for x in set(sd.index) - set(teams.index):
            note.append(f"  SHOTS BUT NO PLAY-BY-PLAY {x}")
        match, left = {}, set(g.index)
        for shift in (0, -1, 1):
            for game, two in teams.items():
                if game in match or game not in sd.index:
                    continue
                day = (pd.Timestamp(str(sd[game])) - pd.Timestamp("1970-01-01")).days + shift
                gid = espn.get((day, two))
                if gid in left:
                    match[game] = gid
                    left.discard(gid)
        gone = [x for x in teams.index if x not in match]
        sums = b.groupby(["game_id", "nick"]).agg(p=("points", "sum"), s=("team_score", "first"))
        wrong = set(sums[sums.p != sums.s].reset_index().game_id)
        note.append(f"{year} {'PO ' if po else 'REG'} archive {len(teams)} games, box scores {len(g)}, only in archive {len(gone)}, only in box {len(left)}, wrong total {len(wrong)}")
        back = {v: k for k, v in match.items()}
        named = {(match[g], k, norm(m)) for g, k, m in zip(t.game, t.nick, t.name) if g in match}
        u = unsure[unsure.game_id.isin(match.values())]
        seen.append(pd.DataFrame(dict(game_id=u.game_id, athlete_id=u.athlete_id.astype(int), played=[int((g, k, norm(m)) in named) for g, k, m in zip(u.game_id, u.nick, u.athlete_display_name)])))
        # How good is the count? Compare it with every game both sources have.
        j = t.assign(gid=t.game.map(match)).dropna(subset=["gid"])
        j["key"] = j.name.map(norm)
        bb = b[~b.game_id.isin(wrong)].assign(key=b.athlete_display_name.map(norm))
        m = j.merge(bb[["game_id", "nick", "key"] + STATS], left_on=["gid", "nick", "key"], right_on=["game_id", "nick", "key"], suffixes=("", "_e"))
        check.append(pd.Series({c: (m[c] == m[c + "_e"]).mean() for c in STATS} | {"rows": len(m)}))
        ids = b.assign(key=b.athlete_display_name.map(norm)).drop_duplicates(["key"]).set_index("key")
        # Who is who: the archive player and the box score player with the same six numbers in the same game.
        same = t.assign(gid=t.game.map(match)).merge(b[["game_id", "nick", "athlete_id", "athlete_display_name"] + STATS], left_on=["gid", "nick"] + STATS, right_on=["game_id", "nick"] + STATS)
        same = same[same.points > 0]
        same = same[~same.duplicated(["gid", "nick"] + STATS, keep=False)]
        vote = same.groupby(["nid", "athlete_id"]).size().reset_index(name="n").sort_values("n", ascending=False)
        vote = vote.merge(vote.groupby("nid").n.sum().rename("all"), on="nid").drop_duplicates("nid")
        who = {r.nid: r.athlete_id for r in vote.itertuples() if r.n / r.all > .8}
        shown = box.dropna(subset=["athlete_id"]).drop_duplicates("athlete_id").set_index("athlete_id").athlete_display_name
        byname = box.dropna(subset=["athlete_id"]).assign(key=box.athlete_display_name.map(norm)).drop_duplicates("athlete_id").groupby(["nick", "key"]).athlete_id.agg(list)
        tid = box.drop_duplicates("nick").set_index("nick")
        for game in gone + [back[x] for x in wrong if x in back]:
            x = t[t.game == game].copy()
            tot = x.groupby("nick").points.sum()
            want = sorted(score.loc[game])
            if sorted(tot) != want and game in match:  # neither source is right alone: take the larger count for each player
                e = b[b.game_id == match[game]].set_index("athlete_id")
                for i, r in x.iterrows():
                    if who.get(r.nid) in e.index:
                        x.loc[i, STATS] = np.maximum(r[STATS].astype(int), e.loc[who[r.nid], STATS].fillna(0).astype(int))
                tot = x.groupby("nick").points.sum()
                note.append(f"  BOTH SOURCES JOINED {game}: {tot.to_dict()} score {want}")
            if len(tot) != 2 or max(abs(p - q) for p, q in zip(sorted(tot), want)) > 1:
                note.append(f"  CANNOT REBUILD {game}: players {tot.to_dict()} score {want}")
                continue
            if sorted(tot) != want:
                note.append(f"  ONE POINT OUT {game}: players {tot.to_dict()} score {want}, points {sorted(x.points.astype(int), reverse=True)[:8]}")
            two = list(tot.index)
            for r in x.itertuples():
                pid = who.get(r.nid)
                if pid is None and len(byname.get((r.nick, norm(r.name)), [])) == 1:
                    pid = byname[(r.nick, norm(r.name))][0]
                if pid is None:  # not in any box score of the season: keep the archive's own number and name
                    pid = 10_000_000 + int(r.nid)
                    note.append(f"  NEW PLAYER {game} {r.name} {r.nick} {r.points} points")
                opp = two[1] if r.nick == two[0] else two[0]
                gid = match.get(game, game)
                fills.append(dict(game_id=gid, season=year, season_type=3 if po else 2, game_date=(pd.Timestamp(str(sd[game])) - pd.Timestamp("1970-01-01")).days, athlete_id=int(pid),
                                  athlete_display_name=shown.get(pid, r.name), team_id=tid.team_id[r.nick], team_display_name=tid.team_display_name[r.nick], team_abbreviation=tid.team_abbreviation[r.nick],
                                  minutes=1, did_not_play=0, team_score=tot[r.nick], opponent_team_id=tid.team_id[opp], **{c: getattr(r, c) for c in STATS}))
        for x in wrong:
            if x not in back:
                note.append(f"  WRONG AND UNMATCHED {x} {sums.loc[x].to_dict()}")
        for x in left:
            note.append(f"  ONLY IN BOX {x} {g.loc[x].tolist()}")
    return year, note, pd.DataFrame(fills), check, pd.concat(seen)


if __name__ == "__main__":
    years = [int(y) for y in sys.argv[2:]] or range(1997, 2022)
    allf, alls = [], []
    with ProcessPoolExecutor(4) as ex:
        for y, note, f, check, s in ex.map(season, years):
            print("\n".join(note))
            print("   agreement on shared games:", {k: round(float(v), 5) for k, v in check[0].items()})
            allf.append(f)
            alls.append(s)
    pd.concat(allf).to_csv(D / "nba" / "nba_fill.csv", index=False)
    pd.concat(alls).to_csv(D / "nba" / "nba_seen.csv", index=False)
