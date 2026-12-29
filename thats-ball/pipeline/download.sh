#!/usr/bin/env bash
# Downloads the phase 1 sources into $1 (default: thats-ball/.data, which is git ignored).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=${1:-$here/../.data}; mkdir -p "$out/nfl" "$out/nba" "$out/nba_kaggle" "$out/nfl_kaggle"; out=$(cd "$out" && pwd)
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
git -C "$out/hoopr" sparse-checkout set nba/player_box nba/pbp/parquet nba/schedules/parquet nba/player_core/parquet nba/draft/parquet
cols=game_id,season,season_type,game_date,athlete_id,athlete_display_name,team_id,team_display_name,team_abbreviation,minutes,field_goals_made,three_point_field_goals_made,free_throws_made,offensive_rebounds,rebounds,assists,steals,blocks,turnovers,points,starter,did_not_play,athlete_position_abbreviation,athlete_jersey,team_score,opponent_team_id
ls "$out"/hoopr/nba/player_box/parquet/*.parquet | xargs -P 4 -n 9 node "$here/parquet_to_csv.mjs" "$out/nba" "$cols"
# Schedule notes mark the NBA Cup final. Play-by-play fills box score rows that came without a player.
node "$here/parquet_to_csv.mjs" "$out/nba" game_id,season_type,game_date,notes_headline "$out"/hoopr/nba/schedules/parquet/nba_schedule_202[2-7].parquet
node "$here/parquet_to_csv.mjs" "$out/nba" game_id,season_type,team_id,athlete_id_1,type_text,scoring_play,score_value,assist_player_id,steal_player_id,block_player_id "$out"/hoopr/nba/pbp/parquet/play_by_play_202[2-7].parquet

# Colleges, birthplaces and draft picks
node "$here/merge_parquet.mjs" "$out/hoopr/nba/player_core/parquet" "$out/nba/core.csv" athlete_id,display_name,birth_city,birth_state,birth_country,college_id,draft_year,draft_round,draft_selection,height,position_name
node "$here/merge_parquet.mjs" "$out/hoopr/nba/draft/parquet" "$out/nba/draft.csv" season,round,pick,overall_pick,athlete_id,athlete_display_name,college_id,college_name,team_id,team_display_name,pick_traded
curl -sSfG https://query.wikidata.org/sparql --data-urlencode "query@$here/birthplaces.rq" -H 'Accept: text/csv' -H 'User-Agent: birthplace-check/1.0' -o "$out/nba/birthplaces.csv"

# NBA play-by-play archive, used only to find and rebuild games the box scores lack or get wrong
mkdir -p "$out/nba_pbp"; for y in $(seq 1996 2020); do for k in nbastats nbastats_po shotdetail shotdetail_po; do echo "${k}_$y"; done; done |
  xargs -P 8 -I{} sh -c 'curl -sfL --retry 3 -o "$1/nba_pbp/$2.tar.xz" "https://raw.githubusercontent.com/shufinskiy/nba_data/main/datasets/$2.tar.xz" || echo "FAILED $2"' _ "$out" {}
python3 -W ignore -I "$here/fill_nba.py" "$out"

# Kaggle: older NBA box scores, bios and awards (NBA.com data), and NFL season totals since 1970. No sign-in needed.
kaggle=https://www.kaggle.com/api/v1/datasets/download
get() { curl -sfL --retry 5 --retry-delay 20 -o "$3.part" "$kaggle/$1/$2" || { echo "FAILED $2"; return; }
  if unzip -tq "$3.part" >/dev/null 2>&1; then unzip -p "$3.part" > "$3"; rm "$3.part"; else mv "$3.part" "$3"; fi; }
for f in PlayerStatistics TeamStatistics Players PlayerAwards; do get eoinamoore/historical-nba-data-and-player-box-scores "$f.csv" "$out/nba_kaggle/$f.csv"; done
get heefjones/nfl-fantasy-data-1970-2024 fantasy_data.csv "$out/nfl_kaggle/fantasy_data.csv"
python3 -W ignore -I "$here/old_nba.py" "$out"

# Football: World Cups, 1930 to 2022 (CC BY-SA 4.0) and 2026 (openfootball, CC0)
[ -d "$out/worldcup" ] || git clone -q --depth 1 https://github.com/jfjelstul/worldcup "$out/worldcup"
[ -d "$out/worldcup.json" ] || git clone -q --depth 1 https://github.com/openfootball/worldcup.json "$out/worldcup.json"
echo "Sources are in $out"
