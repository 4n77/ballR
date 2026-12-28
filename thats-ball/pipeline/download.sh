#!/usr/bin/env bash
# Downloads the phase 1 sources into $1 (default: thats-ball/.data, which is git ignored).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=${1:-$here/../.data}; mkdir -p "$out/nfl" "$out/nba"; out=$(cd "$out" && pwd)
last_nfl=${LAST_NFL:-2026}; last_nba=${LAST_NBA:-2027}

# NFL: nflverse-data release files (CC BY 4.0)
base=https://github.com/nflverse/nflverse-data/releases/download
{ echo draft_picks/draft_picks.csv; echo players/players.csv; echo schedules/games.csv
  for y in $(seq 1999 "$last_nfl"); do echo "stats_player/stats_player_week_$y.csv"; done
  for y in $(seq 1920 "$last_nfl"); do echo "rosters/roster_$y.csv"; done
  for y in $(seq 2012 "$last_nfl"); do echo "snap_counts/snap_counts_$y.csv"; done
} | xargs -P 10 -I{} sh -c 'curl -sfL --retry 3 -o "$1/nfl/$(basename "$2")" "$3/$2" || echo "FAILED $2"' _ "$out" {} "$base"

# NBA: hoopR-nba-data (CC BY 4.0, built from ESPN)
[ -d "$out/hoopr" ] || git clone -q --depth 1 --filter=blob:none --sparse https://github.com/sportsdataverse/hoopr-nba-data "$out/hoopr"
git -C "$out/hoopr" sparse-checkout set nba/player_box
cols=game_id,season,season_type,game_date,athlete_id,athlete_display_name,team_id,team_display_name,team_abbreviation,minutes,field_goals_made,three_point_field_goals_made,free_throws_made,offensive_rebounds,rebounds,assists,steals,blocks,turnovers,points,starter,did_not_play,athlete_position_abbreviation,athlete_jersey,team_score,opponent_team_id
ls "$out"/hoopr/nba/player_box/parquet/*.parquet | xargs -P 4 -n 9 node "$here/parquet_to_csv.mjs" "$out/nba" "$cols"

# Football: World Cups only (CC BY-SA 4.0)
[ -d "$out/worldcup" ] || git clone -q --depth 1 https://github.com/jfjelstul/worldcup "$out/worldcup"
echo "Sources are in $out"
