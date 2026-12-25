// Builds public/data/nfl.json from nflverse (https://github.com/nflverse), free open NFL data:
// weekly player stats, the schedule with betting lines, rosters, injury reports and snap counts.
// This season and last, so the player pages have two seasons of games. No key needed.
//
// File shape (compact; see src/data/adapters/nfl/world.ts):
//   teams    [abbr, full name, nickname, conference, division, colour, logo, logo fallback]
//   players  gsis id -> [name, position, team, headshot, jersey, roster status, height in, weight lb]
//   games    [id, season, week, type, kickoff unix s, home, away, home score, away score, spread (home), total,
//             home ml, away ml, roof, surface, temp, wind, stadium, home qb, away qb, home rest, away rest,
//             home spread price, away spread price, over price, under price] (American odds)
//   rowKeys  stat names for each row's stat columns
//   rows     [game index, player gsis id, team, starter 1/0, ...stats]
//   injuries gsis id -> [status, injury, practice status, week], the latest week's report
//   injWeeks week -> gsis id -> [status, injury], every week this season
//   weather  game id -> [temp C, rain mm over the game, top rain chance %, top wind km/h, top gust km/h, worst WMO code]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const REL = "https://github.com/nflverse/nflverse-data/releases/download";
const now = new Date();
// The NFL season is named for the year it starts in: September to February.
const SEASON = now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
const SEASONS = [SEASON - 1, SEASON];
const SKILL = new Set(["QB", "RB", "FB", "WR", "TE"]);
/** Pass rushers, for sack props: linemen and linebackers, grouped. */
const DEF_POS = { DE: "DL", DT: "DL", DL: "DL", NT: "DL", LB: "LB", OLB: "LB", MLB: "LB", ILB: "LB" };

async function csv(url, optional = false) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { redirect: "follow" });
      if (r.status === 404 && optional) return [];
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      if (url.endsWith(".gz")) return parse(gunzipSync(Buffer.from(await r.arrayBuffer())).toString("utf8"));
      return parse(await r.text());
    } catch (e) {
      if (i === 3) { if (optional) { console.log("skip", url, e.message); return []; } throw new Error(`${url}: ${e.message}`); }
      await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
    }
  }
}

/** RFC 4180 CSV to objects. */
function parse(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift() ?? [];
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

const num = (x) => (x === "" || x == null || x === "NA" ? null : Number(x));
const n0 = (x) => num(x) ?? 0;

/** Kick-off in UTC from the schedule's Eastern date and time. */
function kickoff(day, time) {
  const [h, m] = (time || "13:00").split(":").map(Number);
  const guess = Date.UTC(...day.split("-").map((x, i) => (i === 1 ? Number(x) - 1 : Number(x))), h, m);
  // Eastern offset on that date: format the guess in New York and compare.
  const ny = new Date(new Date(guess).toLocaleString("en-US", { timeZone: "America/New_York" }));
  const utc = new Date(new Date(guess).toLocaleString("en-US", { timeZone: "UTC" }));
  return Math.round((guess + (utc - ny)) / 1000);
}

console.log("season", SEASON);
const [teamsRaw, sched, ...rest] = await Promise.all([
  csv(`${REL}/teams/teams_colors_logos.csv`),
  csv("https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"),
  ...SEASONS.map((s) => csv(`${REL}/stats_player/stats_player_week_${s}.csv`, s !== SEASON)),
  ...SEASONS.map((s) => csv(`${REL}/snap_counts/snap_counts_${s}.csv`, true)),
  ...SEASONS.map((s) => csv(`${REL}/rosters/roster_${s}.csv`, true)),
  csv(`${REL}/injuries/injuries_${SEASON}.csv`, true),
  csv(`${REL}/pbp/play_by_play_${SEASON}.csv.gz`, true),
  csv(`${REL}/ftn_charting/ftn_charting_${SEASON}.csv`, true),
]);
const stats = [...rest[0], ...rest[1]];
const snaps = [...rest[2], ...rest[3]];
const rosters = [...rest[4], ...rest[5]];
const injuries = rest[6];
const pbp = rest[7];
const ftn = rest[8];
console.log("stat rows", stats.length, "snap rows", snaps.length, "roster rows", rosters.length, "injury rows", injuries.length);

// Teams: current franchises only (the file also lists old names such as OAK and STL).
const LIVE = new Set(sched.filter((g) => Number(g.season) === SEASON).flatMap((g) => [g.home_team, g.away_team]));
const teams = teamsRaw.filter((t) => LIVE.has(t.team_abbr)).map((t) => [t.team_abbr, t.team_name, t.team_nick, t.team_conf, t.team_division, t.team_color, t.team_logo_espn, t.team_logo_wikipedia]);

// Games: both seasons, results and upcoming.
const gameRows = sched.filter((g) => SEASONS.includes(Number(g.season)));
const games = gameRows.map((g) => [
  g.game_id, Number(g.season), Number(g.week), g.game_type, kickoff(g.gameday, g.gametime), g.home_team, g.away_team,
  num(g.home_score), num(g.away_score), num(g.spread_line) == null ? null : -num(g.spread_line), num(g.total_line),
  num(g.home_moneyline), num(g.away_moneyline), g.roof || null, g.surface || null, num(g.temp), num(g.wind), g.stadium || null,
  g.home_qb_name || null, g.away_qb_name || null, num(g.home_rest), num(g.away_rest),
  num(g.home_spread_odds), num(g.away_spread_odds), num(g.over_odds), num(g.under_odds),
]);
const gameIx = new Map(games.map((g, i) => [g[0], i]));

// Snap share by game and player, through the roster's PFR id.
const pfrToGsis = new Map();
for (const r of rosters) if (r.pfr_id && r.gsis_id) pfrToGsis.set(r.pfr_id, r.gsis_id);
const snapPct = new Map();
for (const s of snaps) {
  const id = pfrToGsis.get(s.pfr_player_id);
  if (!id) continue;
  snapPct.set(`${s.game_id}|${id}`, [Math.round(n0(s.offense_pct) * 100), n0(s.offense_snaps), Math.round(n0(s.defense_pct) * 100), n0(s.defense_snaps)]);
}

// Rows: skill players with a touch, a target or snaps.
const KEYS = ["snap", "snaps", "cmp", "att", "pyd", "ptd", "int", "sk", "car", "ryd", "rtd", "rec", "tgt", "recyd", "rectd", "fuml", "fpts", "airyd", "tshare", "dsk", "qbh", "tkl", "tfl"];
// Defenders worth a sack prop: at least one sack or three quarterback hits across the two seasons.
const rush = new Map();
for (const s of stats) if (DEF_POS[s.position]) { const r = rush.get(s.player_id) ?? [0, 0]; r[0] += n0(s.def_sacks); r[1] += n0(s.def_qb_hits); rush.set(s.player_id, r); }
const RUSHERS = new Set([...rush].filter(([, [sk, h]]) => sk >= 1 || h >= 3).map(([id]) => id));
const players = {};
const rows = [];
for (const s of stats) {
  const def = DEF_POS[s.position];
  if (def) {
    if (!RUSHERS.has(s.player_id)) continue;
    const gi = gameIx.get(s.game_id);
    if (gi == null) continue;
    const sp = snapPct.get(`${s.game_id}|${s.player_id}`);
    rows.push([gi, s.player_id, s.team, 0, sp?.[2] ?? null, sp?.[3] ?? null, ...Array(17).fill(0),
      n0(s.def_sacks), n0(s.def_qb_hits), n0(s.def_tackles_solo) + n0(s.def_tackle_assists), n0(s.def_tackles_for_loss)]);
    players[s.player_id] ??= [s.player_display_name || s.player_name, def, s.team, s.headshot_url || null, null, null];
    players[s.player_id][2] = s.team;
    continue;
  }
  if (!SKILL.has(s.position)) continue;
  const gi = gameIx.get(s.game_id);
  if (gi == null) continue;
  const sp = snapPct.get(`${s.game_id}|${s.player_id}`);
  const v = [
    sp?.[0] ?? null, sp?.[1] ?? null, n0(s.completions), n0(s.attempts), n0(s.passing_yards), n0(s.passing_tds), n0(s.passing_interceptions), n0(s.sacks_suffered),
    n0(s.carries), n0(s.rushing_yards), n0(s.rushing_tds), n0(s.receptions), n0(s.targets), n0(s.receiving_yards), n0(s.receiving_tds),
    n0(s.rushing_fumbles_lost) + n0(s.receiving_fumbles_lost) + n0(s.sack_fumbles_lost), Math.round(n0(s.fantasy_points_ppr) * 10) / 10,
    n0(s.receiving_air_yards), Math.round(n0(s.target_share) * 1000) / 10, 0, 0, 0, 0,
  ];
  if (!v[3] && !v[8] && !v[12] && !(v[0] > 0)) continue;
  rows.push([gi, s.player_id, s.team, 0, ...v]);
  players[s.player_id] ??= [s.player_display_name || s.player_name, s.position, s.team, s.headshot_url || null, null, null];
  players[s.player_id][2] = s.team;
}
// Starters: the most snaps at the position in each team's game.
const byGameTeamPos = new Map();
for (const r of rows) {
  const pos = players[r[1]][1];
  const k = `${r[0]}|${r[2]}|${pos === "FB" ? "RB" : pos}`;
  if (!byGameTeamPos.has(k)) byGameTeamPos.set(k, []);
  byGameTeamPos.get(k).push(r);
}
const STARTERS = { QB: 1, RB: 1, WR: 3, TE: 1, DL: 4, LB: 3 };
for (const [k, list] of byGameTeamPos) {
  const n = STARTERS[k.split("|")[2]] ?? 1;
  list.sort((a, b) => (b[5] ?? 0) - (a[5] ?? 0) || (b[7] + b[12] + b[16]) - (a[7] + a[12] + a[16]));
  list.slice(0, n).forEach((r) => { r[3] = 1; });
}

// Current roster: team, jersey and status for this season's latest entry.
for (const r of rosters.filter((x) => Number(x.season) === SEASON)) {
  if (!SKILL.has(r.position) && !(DEF_POS[r.position] && players[r.gsis_id])) continue;
  const p = (players[r.gsis_id] ??= [r.full_name, r.position, r.team, r.headshot_url || null, null, null]);
  p[2] = r.team; p[4] = num(r.jersey_number); p[5] = r.status || null; p[6] = num(r.height); p[7] = num(r.weight);
  if (!p[3] && r.headshot_url) p[3] = r.headshot_url;
}

// Injury report: each player's latest week this season.
const inj = {};
for (const r of injuries) {
  if ((!SKILL.has(r.position) && !players[r.gsis_id]) || Number(r.season) !== SEASON) continue;
  const w = Number(r.week);
  if (inj[r.gsis_id] && inj[r.gsis_id][3] > w) continue;
  inj[r.gsis_id] = [r.report_status || "", r.report_primary_injury || r.practice_primary_injury || "", r.practice_status || "", w];
}

// Each week's report, for who missed a past game and why: [status, injury].
const injWeeks = {};
for (const r of injuries) {
  if ((!SKILL.has(r.position) && !players[r.gsis_id]) || Number(r.season) !== SEASON || !r.report_status) continue;
  (injWeeks[r.week] ??= {})[r.gsis_id] = [r.report_status, r.report_primary_injury || ""];
}

// Only the latest week's report counts: earlier entries are injuries he has come back from.
const lastWeek = Math.max(0, ...Object.values(inj).map((x) => x[3]));
for (const [k, x] of Object.entries(inj)) if (x[3] < lastWeek) delete inj[k];

// Every target and carry this season, for target zones, first reads and red-zone work.
//   targets [game index, receiver, offence, defence, air yards, direction 0 left 1 middle 2 right, caught 1/0, yards, td 1/0, yards to goal, first read 1/0/null, flags|null]
//   flags (FTN charting, null when the play is not charted): 1 play action, 2 screen, 4 RPO, 8 motion, 16 blitz,
//   32 QB out of pocket, 64 contested, 128 catchable, 256 drop, 512 created reception, 1024 seven or more in the box
//   carries [game index, rusher, offence, defence, yards, yards to goal, td 1/0]
// First read: FTN charting marks the throw as the first read or a designed throw (screens and the like).
const readOf = new Map(ftn.map((r) => [`${r.nflverse_game_id}|${r.nflverse_play_id}`, r.read_thrown]));
const T = (x) => x === "TRUE" || x === "1";
const flagsOf = new Map(ftn.map((r) => [`${r.nflverse_game_id}|${r.nflverse_play_id}`,
  (T(r.is_play_action) ? 1 : 0) | (T(r.is_screen_pass) ? 2 : 0) | (T(r.is_rpo) ? 4 : 0) | (T(r.is_motion) ? 8 : 0) | (Number(r.n_blitzers) > 0 ? 16 : 0)
  | (T(r.is_qb_out_of_pocket) ? 32 : 0) | (T(r.is_contested_ball) ? 64 : 0) | (T(r.is_catchable_ball) ? 128 : 0) | (T(r.is_drop) ? 256 : 0)
  | (T(r.is_created_reception) ? 512 : 0) | (Number(r.n_defense_box) >= 7 ? 1024 : 0)]));
const targets = [], carries = [];
// First quarter and first half, per game and player: [Q1 rec, Q1 rec yds, Q1 rush yds, Q1 pass yds, then the same for 1H].
const periods = {};
const per = (gi, pid) => ((periods[gi] ??= {})[pid] ??= [0, 0, 0, 0, 0, 0, 0, 0]);
const addPer = (gi, pid, q, i, x) => { if (!pid || pid === "NA" || !(q <= 2)) return; const p = per(gi, pid); if (q === 1) p[i] += x; p[i + 4] += x; };
for (const r of pbp) {
  const gi = gameIx.get(r.game_id);
  if (gi == null || r.two_point_attempt === "1" || r.season_type === "PRE") continue;
  const q = Number(r.qtr);
  if (gi != null) periods[gi] ??= {};
  if (r.play_type === "pass" && r.complete_pass === "1") {
    addPer(gi, r.receiver_player_id, q, 0, 1);
    addPer(gi, r.receiver_player_id, q, 1, n0(r.receiving_yards));
    addPer(gi, r.passer_player_id, q, 3, n0(r.passing_yards));
  } else if (r.play_type === "run") addPer(gi, r.rusher_player_id, q, 2, n0(r.rushing_yards));
  const yl = num(r.yardline_100);
  if (r.play_type === "pass" && r.receiver_player_id && r.receiver_player_id !== "NA") {
    const rd = readOf.get(`${r.game_id}|${r.play_id}`);
    targets.push([gi, r.receiver_player_id, r.posteam, r.defteam, num(r.air_yards), { left: 0, middle: 1, right: 2 }[r.pass_location] ?? null,
      r.complete_pass === "1" ? 1 : 0, n0(r.receiving_yards), r.pass_touchdown === "1" ? 1 : 0, yl, rd == null || rd === "" ? null : rd === "1" || rd === "DES" ? 1 : 0,
      flagsOf.get(`${r.game_id}|${r.play_id}`) ?? null]);
  } else if (r.play_type === "run" && r.rusher_player_id && r.rusher_player_id !== "NA") {
    // Lane: 0 left end, 1 left tackle, 2 inside (guards and up the middle), 3 right tackle, 4 right end.
    const lane = r.run_location === "middle" ? 2 : r.run_location === "left" || r.run_location === "right"
      ? (r.run_gap === "end" ? 0 : r.run_gap === "tackle" ? 1 : r.run_gap === "guard" ? 2 : null) : null;
    const side = lane == null || lane === 2 ? lane : r.run_location === "right" ? 4 - lane : lane;
    const f = flagsOf.get(`${r.game_id}|${r.play_id}`);
    // Flags: 1 QB scramble, 2 first down, 4 seven or more in the box, 8 charted (box known).
    const flags = (r.qb_scramble === "1" ? 1 : 0) | (r.first_down_rush === "1" ? 2 : 0) | (f != null && f & 1024 ? 4 : 0) | (f != null ? 8 : 0);
    carries.push([gi, r.rusher_player_id, r.posteam, r.defteam, n0(r.rushing_yards), yl, r.rush_touchdown === "1" ? 1 : 0, side, flags]);
  }
}
console.log("targets", targets.length, "carries", carries.length, "charted", ftn.length);

/* ------------------------------------------------------------ weather (Open-Meteo, no key) */
// Kick-off to full time for each game in the next ten days that isn't under a fixed dome.
// Retractable roofs are fetched too: the page says the roof will likely close rather than warning.
const STADIUM = {
  ARI: [33.5276, -112.2626], ATL: [33.7554, -84.4008], BAL: [39.278, -76.6227], BUF: [42.7738, -78.787], CAR: [35.2258, -80.8528],
  CHI: [41.8623, -87.6167], CIN: [39.0955, -84.5161], CLE: [41.5061, -81.6995], DAL: [32.7473, -97.0945], DEN: [39.7439, -105.0201],
  DET: [42.34, -83.0456], GB: [44.5013, -88.0622], HOU: [29.6847, -95.4107], IND: [39.7601, -86.1639], JAX: [30.3239, -81.6373],
  KC: [39.0489, -94.4839], LV: [36.0909, -115.1833], LAC: [33.9535, -118.3392], LA: [33.9535, -118.3392], MIA: [25.958, -80.2389],
  MIN: [44.9737, -93.2581], NE: [42.0909, -71.2643], NO: [29.9511, -90.0812], NYG: [40.8135, -74.0745], NYJ: [40.8135, -74.0745],
  PHI: [39.9008, -75.1675], PIT: [40.4468, -80.0158], SF: [37.403, -121.97], SEA: [47.5952, -122.3316], TB: [27.9759, -82.5033],
  TEN: [36.1665, -86.7713], WAS: [38.9078, -76.8645],
};
// Games abroad and other neutral sites, matched on the stadium name.
const NEUTRAL = [
  ["tottenham", [51.6043, -0.0664]], ["wembley", [51.556, -0.2796]], ["allianz", [48.2188, 11.6247]], ["deutsche bank", [50.0686, 8.6455]],
  ["frankfurt", [50.0686, 8.6455]], ["olympiastadion", [52.5147, 13.2395]], ["azteca", [19.3029, -99.1505]], ["banorte", [19.3029, -99.1505]],
  ["corinthians", [-23.5453, -46.4742]], ["neo qu", [-23.5453, -46.4742]], ["bernab", [40.4531, -3.6883]], ["croke", [53.3607, -6.2512]],
  ["melbourne", [-37.82, 144.9834]], ["mcg", [-37.82, 144.9834]], ["maracan", [-22.9122, -43.2302]],
];
const H = 3600, DAY = 24 * H;
const nowS = Math.floor(now / 1000);
const placeOf = (g) => {
  const name = (g[17] ?? "").toLowerCase();
  return NEUTRAL.find(([k]) => name.includes(k))?.[1] ?? STADIUM[g[5]];
};
const indoor = (g) => g[13] === "dome" || g[13] === "closed";
/** [temp C at the kick-off minute, rain mm over the game, top rain chance % (null for past games), top wind km/h, top gust km/h, worst code] */
function summarise(h, ts, g) {
  // Every hour the game is on: from the hour kick-off falls in to about 3 h 15 min later.
  const ks = ts.map((t, i) => [t, i]).filter(([t]) => t + H > g[4] && t < g[4] + 3.25 * H).map(([, i]) => i);
  if (!ks.length || h.temperature_2m[ks[0]] == null) return null;
  const pick = (a) => ks.map((i) => a?.[i] ?? 0);
  const rain = pick(h.precipitation).reduce((x, y) => x + y, 0);
  // Temperature at the kick-off minute, between the hours either side (an 8:15pm start is a quarter of the way to 9pm).
  const k0 = ks[0], f = (g[4] - ts[k0]) / H, t1 = h.temperature_2m[k0 + 1];
  const temp = t1 == null ? h.temperature_2m[k0] : h.temperature_2m[k0] + (t1 - h.temperature_2m[k0]) * f;
  return [Math.round(temp), Math.round(rain * 10) / 10, h.precipitation_probability ? Math.max(...pick(h.precipitation_probability)) : null,
    Math.round(Math.max(...pick(h.wind_speed_10m))), Math.round(Math.max(...pick(h.wind_gusts_10m))), Math.max(...pick(h.weather_code))];
}
async function hourly(host, params) {
  const q = new URLSearchParams({ hourly: "temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,weather_code" + (host.startsWith("api") ? ",precipitation_probability" : ""), timezone: "UTC", ...params });
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`https://${host}/v1/${host.startsWith("api") ? "forecast" : "archive"}?${q}`).then((x) => x.json());
      if (r.hourly) return { h: r.hourly, ts: r.hourly.time.map((t) => Date.parse(`${t}Z`) / 1000) };
      console.log("weather", host, r.reason ?? "no data");
    } catch (e) {
      console.log("weather", host, e.message);
    }
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
  return null;
}

// Played games keep their weather in a cache between runs, so each is fetched once: the archive for games
// over a week old, the forecast model's recent past for the rest.
const CACHE = ".cache/nfl";
mkdirSync(CACHE, { recursive: true });
const pastFile = `${CACHE}/weather-past.json`;
const past = existsSync(pastFile) ? JSON.parse(readFileSync(pastFile, "utf8")) : {};
const weather = {};
const want = games.filter((g) => !indoor(g) && placeOf(g) && (g[7] != null ? !past[g[0]] && g[4] < nowS - 4 * H : g[4] > nowS - 4 * H && g[4] < nowS + 10 * DAY));
const byPlace = new Map();
for (const g of want) {
  const k = placeOf(g).join(",");
  if (!byPlace.has(k)) byPlace.set(k, { at: placeOf(g), list: [] });
  byPlace.get(k).list.push(g);
}
const ymdOf = (t) => new Date(t * 1000).toISOString().slice(0, 10);
let calls = 0;
for (const { at, list } of byPlace.values()) {
  const loc = { latitude: String(at[0]), longitude: String(at[1]) };
  const old = list.filter((g) => g[7] != null && g[4] < nowS - 7 * DAY);
  const recent = list.filter((g) => !old.includes(g));
  if (old.length) {
    const lo = Math.min(...old.map((g) => g[4])), hi = Math.max(...old.map((g) => g[4]));
    const r = await hourly("archive-api.open-meteo.com", { ...loc, start_date: ymdOf(lo - DAY), end_date: ymdOf(hi + DAY) });
    calls++;
    if (r) for (const g of old) { const x = summarise(r.h, r.ts, g); if (x) past[g[0]] = x; }
  }
  if (recent.length) {
    const r = await hourly("api.open-meteo.com", { ...loc, past_days: "8", forecast_days: "11" });
    calls++;
    if (r) for (const g of recent) {
      const x = summarise(r.h, r.ts, g);
      if (!x) continue;
      if (g[7] != null) past[g[0]] = x;
      else weather[g[0]] = x;
    }
  }
}
writeFileSync(pastFile, JSON.stringify(past));
for (const g of games) if (g[7] != null && past[g[0]]) weather[g[0]] = past[g[0]];
console.log("weather", calls, "calls:", Object.keys(weather).length, "games,", games.filter((g) => g[7] == null && weather[g[0]]).length, "upcoming");

const out = { v: 1, generatedAt: new Date().toISOString(), source: "nflverse", season: SEASON, teams, players, games, rowKeys: KEYS, rows, injuries: inj, injWeeks, targets, carries, periods, weather };
mkdirSync("public/data", { recursive: true });
const json = JSON.stringify(out);
writeFileSync("public/data/nfl.json", json);
const done = games.filter((g) => g[7] != null).length;
console.log(`nfl.json ${(json.length / 1024).toFixed(0)}KB: ${Object.keys(players).length} players, ${rows.length} rows, ${games.length} games (${done} played), ${Object.keys(inj).length} on the report`);
