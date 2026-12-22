// Builds public/data/soccer.json from the Bzzoiro Football API.
//
// Runs server-side only (GitHub Actions) with BZZ_API_KEY in the environment. The browser only
// loads the finished JSON, so the key never reaches client code.
//
//   BZZ_API_KEY=... node scripts/build-soccer.mjs
//
// Finished matches never change, so each one's team stats, incidents and player stats are cached
// in .cache/soccer/ between runs. Only new matches cost API calls.
import { bestOf } from "./books.mjs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const KEY = process.env.BZZ_API_KEY;
if (!KEY) {
  console.error("BZZ_API_KEY is not set. Nothing fetched.");
  process.exit(1);
}

const BASE = "https://sports.bzzoiro.com/api/v2";
const CACHE = ".cache/soccer";
const OUT = "public/data/soccer.json";
const HOUR = 3600_000;
const DAY = 24 * HOUR;
const AHEAD = 14 * DAY;
// The competitions covered, all with full player stats (props, player pages, DvP), in display order:
// Champions League, Europa League, Conference League, Premier League, Championship, Bundesliga,
// Serie A, Ligue 1, La Liga, A-League Men.
const FULL = [7, 8, 83, 1, 12, 5, 4, 6, 3, 104];
// Tournaments and cups, also with full player stats, but only while they have games on:
// World Cup, Euros, Copa América, AFCON, UEFA Nations League, FA Cup, EFL (Carabao) Cup.
const CUPS = [27, 66, 67, 30, 64, 39, 40];
// English cups, always listed (with their next game) even when it's more than the fixture window away.
const ALWAYS = [39, 40];
// Friendlies have no table and little to model.
const SKIP = new Set([31, 79]);
// Stop fetching new match details after this long, so the run always finishes and saves its cache.
// What's left is fetched on the next run.
const BUDGET = Date.now() + 38 * 60_000;

let calls = 0;
async function get(path, params = {}, tries = 4) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)]));
  const url = `${BASE}${path}${qs.size ? `?${qs}` : ""}`;
  for (let i = 0; ; i++) {
    calls++;
    let res;
    try {
      res = await fetch(url, { headers: { Authorization: `Token ${KEY}` } });
    } catch (e) {
      if (i < tries) { await new Promise((r) => setTimeout(r, 1500 * 2 ** i)); continue; }
      throw e;
    }
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    if (i < tries && (res.status === 429 || res.status >= 500)) {
      const wait = Number(res.headers.get("retry-after")) * 1000 || 1500 * 2 ** i;
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    throw new Error(`${res.status} ${path}`);
  }
}

async function all(path, params) {
  const out = [];
  for (let offset = 0; ; offset += 200) {
    const page = await get(path, { ...params, limit: 200, offset });
    if (!page) return out;
    out.push(...page.results);
    if (!page.next || !page.results.length) return out;
  }
}

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = await fn(items[idx]); } catch (e) { console.warn(String(e)); out[idx] = null; }
    }
  }));
  return out;
}

/** Reads a cache file younger than maxAge (ms), else runs fn and stores the result. */
async function cached(name, maxAge, fn) {
  const file = `${CACHE}/${name}.json`;
  if (existsSync(file)) {
    const { at, data } = JSON.parse(await readFile(file, "utf8"));
    if (Date.now() - at < maxAge) return data;
  }
  const data = await fn();
  if (data !== undefined && data !== null) await writeFile(file, JSON.stringify({ at: Date.now(), data }));
  return data;
}

const n = (x) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const r2 = (x) => Math.round(n(x) * 100) / 100;
const median = (a) => {
  const s = a.slice().sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};

await mkdir(CACHE, { recursive: true });
const now = Date.now();

/* ------------------------------------------------------------ leagues and seasons */

const leagueList = await cached("leagues", 7 * DAY, () => all("/leagues/"));
// In season: a match in the last three weeks or the window ahead.
const order = [...FULL.slice(0, 5), 39, 40, ...FULL.slice(5), 27, 66, 67, 30, 64];
const active = await pool(order, 6, async (id) => {
  if (SKIP.has(id) || !leagueList.some((x) => x.id === id)) return false;
  if (FULL.includes(id) || ALWAYS.includes(id)) return true;
  const page = await cached(`active-${id}`, 12 * HOUR, () => get("/events/", { league_id: id, date_from: new Date(now - 21 * DAY).toISOString(), date_to: new Date(now + AHEAD).toISOString(), limit: 1 }));
  return (page?.count ?? 0) > 0;
});
const leagues = [];
for (const [i, id] of order.entries()) {
  if (!active[i]) continue;
  const l = leagueList.find((x) => x.id === id);
  const s = await cached(`season-${id}`, DAY, () => get(`/leagues/${id}/season/`));
  if (!s?.season?.id) continue;
  // The next kickoff in the coming 90 days, for the sidebar when nothing is inside the fixture window.
  const ahead = await cached(`next-${id}`, 6 * HOUR, () => all("/events/", { league_id: id, date_from: new Date(now).toISOString(), date_to: new Date(now + 90 * DAY).toISOString() }));
  const next = (ahead ?? []).map((e) => Date.parse(e.event_date)).filter((t) => t > now).sort((a, b) => a - b)[0];
  leagues.push({ next: next ? Math.round(next / 1000) : null, id, name: l.name.replace(/\s+\d{4}$/, "").replace("Copa America", "Copa América"), country: l.country, season: s.season.id, seasonName: s.season.name, full: FULL.includes(id) || CUPS.includes(id) ? 1 : 0, women: l.is_women ? 1 : 0 });
}
console.log("leagues", leagues.map((l) => l.name).join(", "));

/* ------------------------------------------------------------ finished matches */

const teams = {};
const addTeam = (id, name) => { if (id && !teams[id]) teams[id] = { n: name }; };

// Compact per-match record: everything the models need, nothing else.
function side(s) {
  if (!s) return null;
  return [n(s.corner_kicks), n(s.yellow_cards), n(s.red_cards), n(s.total_shots), n(s.shots_on_target), n(s.fouls), r2(s.xg?.actual ?? s.expected_goals), n(s.offsides)];
}
// Style of play per side: [possession, passes, accurate passes, crosses, long balls, big chances,
// shots in the box, shots outside it, touches in the box, tackles, interceptions, clearances,
// dribbles tried, aerial duels won %, final third entries, xG on target]
function style(s) {
  if (!s) return null;
  const t = (x) => (typeof x === "object" && x ? n(x.total) : n(x));
  return [n(s.ball_possession), n(s.passes), n(s.accurate_passes), t(s.crosses), t(s.long_balls), n(s.big_chances),
    n(s.shots_inside_box), n(s.shots_outside_box), n(s.touches_in_penalty_area), n(s.total_tackles), n(s.interceptions),
    n(s.clearances), t(s.dribbles), n(s.aerial_duels?.pct), n(s.final_third_entries), r2(s.expected_goals_on_target)];
}
const SHOT_TYPE = { goal: 0, save: 1, miss: 2, block: 3, post: 4 };
const SHOT_SIT = (x) => (/fast/.test(x) ? 1 : /corner|set|free|throw/.test(x) ? 2 : /pen/.test(x) ? 3 : 0);
// Shots: [x from goal 0-100, y across 0-100, xG in hundredths, home 1/0, type, situation, player, minute]
function shots(map) {
  return (map ?? []).filter((x) => x.pos && x.type !== "shootout").map((x) => [
    Math.round(x.pos.x), Math.round(x.pos.y), Math.round((x.xg ?? 0) * 100), x.home ? 1 : 0,
    SHOT_TYPE[x.type] ?? 2, SHOT_SIT(x.sit ?? ""), x.player_id ?? 0, n(x.min),
  ]);
}
/** Outside the box: beyond 16.5 m (x 15.7 of 100) or wide of the box (y outside 20.4-79.6). On target: goal or saved. */
function obsotOf(list, pid) {
  return list.filter((x) => x[6] === pid && x[4] <= 1 && x[5] !== 3 && (x[0] >= 15.7 || x[1] < 20.4 || x[1] > 79.6)).length;
}
/** Cards: [minute (added time in hundredths), player, 0 yellow / 1 second yellow / 2 red, home 1/0]. Managers left out. */
function cardsOf(incidents) {
  return incidents.filter((i) => i.type === "card" && !i.is_manager && i.player_id).map((i) => [
    n(i.minute) + n(i.added_time) / 100, i.player_id, i.card_type === "yellow" ? 0 : i.card_type === "yellowRed" ? 1 : 2, i.is_home ? 1 : 0,
  ]);
}
async function matchDetail(e, full) {
  const [stats, inc, ps] = await Promise.all([
    get(`/events/${e.id}/stats/`),
    get(`/events/${e.id}/incidents/`),
    full ? get(`/events/${e.id}/player-stats/`) : null,
  ]);
  const incidents = inc?.incidents ?? [];
  const subsIn = new Set(incidents.filter((i) => i.type === "substitution").map((i) => i.player_in_id));
  const pens = [0, 0];
  const goals = [];
  for (const i of incidents) {
    const sideIx = i.is_home ? 0 : 1;
    if (i.type === "goal" && (i.minute ?? 0) <= 130) {
      goals.push([n(i.minute) + n(i.added_time) / 100, i.is_home ? 1 : 0, i.player_id ?? 0, i.goal_type === "penalty" ? 1 : i.goal_type === "ownGoal" ? 2 : 0]);
      if (i.goal_type === "penalty") pens[sideIx]++;
    }
    if (i.type === "penalty_missed" && (i.minute ?? 0) <= 130) pens[sideIx]++;
  }
  const st = stats?.stats ?? {};
  // Player rows: [player, team, minutes, started, goals, assists, shots, sot, yellow, red, fouls, tackles, passes, xg, xa, fouled, saves, outside-box sot (added later)]
  const players = (ps?.player_stats ?? []).filter((p) => n(p.minutes_played) > 0).map((p) => [
    p.player_id, p.team_id, n(p.minutes_played), subsIn.has(p.player_id) ? 0 : 1,
    n(p.goals), n(p.goal_assist), n(p.total_shots), n(p.shots_on_target), n(p.yellow_card), n(p.red_card),
    n(p.fouls), n(p.total_tackle), n(p.total_pass), r2(p.expected_goals), r2(p.expected_assists), n(p.was_fouled), n(p.saves),
  ]);
  return {
    sh: side(st.home), sa: side(st.away),
    sh1: side(st.first_half?.home), sa1: side(st.first_half?.away),
    st: st.home ? [style(st.home), style(st.away)] : null,
    shots: shots(stats?.shotmap),
    pens, goals: goals.sort((x, y) => x[0] - y[0]), players, cd: cardsOf(incidents),
    ok: Boolean(st.home && (players.length || !full)),
  };
}

const matches = [];
for (const l of leagues) {
  const evs = await all("/events/", { league_id: l.id, season_id: l.season, status: "finished" });
  console.log(l.name, "finished", evs.length);
  const full = Boolean(l.full);
  let skipped = 0;
  const details = await pool(evs, 8, async (e) => {
    const ts = Date.parse(e.event_date);
    const settled = now - ts > 8 * HOUR;
    const name = `${full ? "ev3" : "ev3l"}-${e.id}`;
    if (settled) {
      const file = `${CACHE}/${name}.json`;
      if (existsSync(file)) {
        const d = JSON.parse(await readFile(file, "utf8")).data;
        // Cached before card minutes were kept: fetch the incidents alone and save them in.
        if (d.ok && full && !d.cd && Date.now() < BUDGET) {
          const inc = await get(`/events/${e.id}/incidents/`);
          if (inc) { d.cd = cardsOf(inc.incidents ?? []); await writeFile(file, JSON.stringify({ at: now, data: d })); }
        }
        if (d.ok) return d;
      }
    }
    // Out of time: the result alone, without stats, until the next run.
    if (Date.now() > BUDGET) { skipped++; return { sh: null, sa: null, sh1: null, sa1: null, st: null, shots: [], pens: [0, 0], goals: [], players: [], ok: false }; }
    const d = await matchDetail(e, full);
    if (settled && d.ok) await writeFile(`${CACHE}/${name}.json`, JSON.stringify({ at: now, data: d }));
    return d;
  });
  if (skipped) console.log(l.name, "left for next run", skipped);
  evs.forEach((e, i) => {
    const d = details[i];
    if (!d || e.home_score == null) return;
    // Shots on target from outside the box, per player, from the shot map (null where the match has none).
    // Worked out here rather than cached, so older cached matches get it too.
    for (const p of d.players ?? []) p[17] = d.shots?.length ? obsotOf(d.shots, p[0]) : null;
    addTeam(e.home_team_id, e.home_team);
    addTeam(e.away_team_id, e.away_team);
    matches.push({
      id: e.id, l: l.id, t: Date.parse(e.event_date) / 1000, h: e.home_team_id, a: e.away_team_id,
      s: [e.home_score, e.away_score], s1: [e.home_score_ht ?? null, e.away_score_ht ?? null],
      ref: e.referee_id ?? null, ko: e.stage !== "regular-season" && !/group|league/i.test(e.stage ?? ""),
      ...d,
    });
  });
}
matches.sort((a, b) => b.t - a.t);
console.log("matches", matches.length, "calls so far", calls);

/* ------------------------------------------------------------ upcoming fixtures */

const fixtures = [];
const preds = new Map();
for (const l of leagues) {
  const evs = await all("/events/", { league_id: l.id, date_from: new Date(now - 3 * HOUR).toISOString(), date_to: new Date(now + AHEAD).toISOString() });
  for (const e of evs) {
    if (!["notstarted", "inprogress", "live"].includes(e.status) && !/^(1H|2H|HT)$/.test(e.period ?? "")) continue;
    if (Date.parse(e.event_date) < now - 3 * HOUR) continue;
    addTeam(e.home_team_id, e.home_team);
    addTeam(e.away_team_id, e.away_team);
    fixtures.push({ e, l: l.id });
  }
  for (const p of await all("/predictions/", { league_id: l.id, date_from: new Date(now - 3 * HOUR).toISOString(), date_to: new Date(now + AHEAD).toISOString() })) {
    preds.set(p.event?.id, p.markets);
  }
}
fixtures.sort((a, b) => Date.parse(a.e.event_date) - Date.parse(b.e.event_date));
console.log("fixtures", fixtures.length);

/** Book prices per market: outcome key -> [best price, best bookmaker, median price, books]. */
function compactOdds(cmp) {
  const out = {};
  for (const [market, outcomes] of Object.entries(cmp?.markets ?? {})) {
    const m = {};
    for (const [key, o] of Object.entries(outcomes)) {
      const list = Object.entries(o.bookmakers ?? {}).map(([k, b]) => ({ p: b.decimal_odds, by: b.bookmaker_name ?? b.name ?? b.bookmaker ?? k })).filter((x) => x.p > 1);
      if (!list.length) continue;
      // Book names, if the feed keys them by id only, fall back to its own best.
      const named = list.some((x) => isNaN(Number(x.by)));
      const best = named ? bestOf(list) : { p: o.best_odds, by: o.best_bookmaker_name };
      if (!best) continue;
      m[key] = [best.p, best.by, r2(median(list.map((x) => x.p))), list.length];
    }
    if (Object.keys(m).length) out[market] = m;
  }
  return out;
}

const refs = {};
const out = await pool(fixtures, 6, async ({ e, l }) => {
  const ts = Date.parse(e.event_date);
  const soon = ts - now < 3 * DAY;
  const [cmp, lu] = await Promise.all([
    get(`/events/${e.id}/odds/comparison/`),
    soon ? get(`/events/${e.id}/lineups/`) : null,
  ]);
  if (e.referee_id && !refs[e.referee_id]) {
    const r = await cached(`ref-${e.referee_id}`, 7 * DAY, () => get(`/referees/${e.referee_id}/`));
    if (r) refs[e.referee_id] = { n: r.name, m: r.matches, y: r.avg_yellow_per_match, r: r.avg_red_per_match };
  }
  const hh = await cached(`h2h-${e.id}`, 12 * HOUR, () => get(`/events/${e.id}/h2h/`));
  const h2h = hh && hh.total_matches ? {
    n: hh.total_matches, w: [hh.home_wins, hh.draws, hh.away_wins], g: [hh.home_goals, hh.away_goals],
    recent: (hh.recent_matches ?? []).slice(0, 8).map((m) => [Date.parse(m.date) / 1000, m.home_team_id, m.away_team_id, m.home_score, m.away_score]),
  } : null;
  const pr = preds.get(e.id);
  const lineup = lu?.lineups ? {
    st: lu.lineup_status,
    h: (lu.lineups.home?.players ?? []).map((p) => p.id),
    a: (lu.lineups.away?.players ?? []).map((p) => p.id),
    fm: [lu.lineups.home?.formation ?? null, lu.lineups.away?.formation ?? null],
    out: (lu.unavailable_players ? [...(lu.unavailable_players.home ?? []), ...(lu.unavailable_players.away ?? [])] : []).map((p) => p.id ?? p.player_id).filter(Boolean),
  } : null;
  return {
    id: e.id, l, t: ts / 1000, h: e.home_team_id, a: e.away_team_id, ref: e.referee_id ?? null,
    round: e.round_label ?? null, live: e.status !== "notstarted",
    pred: pr ? {
      p: [pr.match_result?.prob_home, pr.match_result?.prob_draw, pr.match_result?.prob_away],
      xg: [pr.expected_goals?.home, pr.expected_goals?.away],
    } : null,
    odds: compactOdds(cmp),
    lineup,
    h2h,
  };
});
console.log("fixtures done, calls so far", calls);

/* ------------------------------------------------------------ players */

// Squads of every team seen, with availability. Cached for 12 hours.
const players = {};
const fullTeams = new Set(matches.filter((m) => leagues.find((l) => l.id === m.l)?.full).flatMap((m) => [m.h, m.a]));
const squadTeams = new Set([...fullTeams, ...fixtures.flatMap(({ e }) => [e.home_team_id, e.away_team_id])].map(String));
await pool([...squadTeams], 6, async (tid) => {
  const squad = await cached(`squad-${tid}`, 12 * HOUR, () => all("/players/", { team_id: tid }));
  for (const p of squad ?? []) {
    players[p.id] = {
      n: p.name, s: p.short_name ?? p.name, pos: p.position ?? "", t: p.current_team_id ?? Number(tid),
      inj: p.availability && p.availability !== "available" ? [p.availability, p.injury_type ?? null, p.injury_expected_return ?? null] : null,
    };
  }
});
// Players who appear in box scores but have since left the squads still need a name.
const missing = [...new Set(matches.flatMap((m) => m.players.map((p) => p[0])))].filter((id) => !players[id]);
await pool(missing, 6, async (id) => {
  const p = await cached(`player-${id}`, 30 * DAY, () => get(`/players/${id}/`));
  if (p) players[id] = { n: p.name, s: p.short_name ?? p.name, pos: p.position ?? "", t: p.current_team_id ?? null, inj: null, gone: 1 };
});
// Referees of finished matches, for the cards model.
const refIds = [...new Set(matches.map((m) => m.ref).filter(Boolean))].filter((id) => !refs[id]);
await pool(refIds, 6, async (id) => {
  const r = await cached(`ref-${id}`, 7 * DAY, () => get(`/referees/${id}/`));
  if (r) refs[id] = { n: r.name, m: r.matches, y: r.avg_yellow_per_match, r: r.avg_red_per_match };
});

/* ------------------------------------------------------------ league tables */

// [team, position, played, won, drawn, lost, goals for, against, points, xG for, xG against, form]
const standings = {};
for (const l of leagues) {
  const st = await cached(`table-${l.id}`, 6 * HOUR, () => get(`/leagues/${l.id}/standings/`));
  // Tables come as a list, or in groups (a list or an object of them) for cups and split leagues.
  const groups = st?.groups == null ? [] : Array.isArray(st.groups) ? st.groups : Object.values(st.groups);
  const rows = (Array.isArray(st?.standings) ? st.standings : groups.flatMap((g) => (Array.isArray(g) ? g : g?.standings ?? g?.rows ?? [])))
    .filter((r) => r && r.team_id != null);
  if (rows.length) standings[l.id] = rows.map((r) => [r.team_id, r.position, r.played, r.won, r.drawn, r.lost, r.gf, r.ga, r.pts, r2(r.xgf), r2(r.xga), r.form ?? ""]);
}

/* ------------------------------------------------------------ write */

const data = {
  v: 1,
  generatedAt: new Date(now).toISOString(),
  source: "Bzzoiro Sports Data (sports.bzzoiro.com)",
  leagues,
  teams,
  players,
  refs,
  // Player rows go in a column of their own to keep match objects small.
  standings,
  matches: matches.map(({ players: _p, ok: _o, shots: _s, ...m }) => m),
  apps: matches.flatMap((m) => m.players.map((p) => [m.id, ...p])),
  fixtures: out.filter(Boolean),
};
await mkdir("public/data", { recursive: true });
await writeFile(OUT, JSON.stringify(data));
// Shot maps in a file per league, loaded only where a map is shown.
await rm("public/data/soccer-shots", { recursive: true, force: true });
await mkdir("public/data/soccer-shots", { recursive: true });
let shotBytes = 0;
for (const l of leagues) {
  const ms = matches.filter((m) => m.l === l.id && m.shots?.length);
  if (!ms.length) continue;
  const body = JSON.stringify({ v: 1, generatedAt: data.generatedAt, shots: Object.fromEntries(ms.map((m) => [m.id, m.shots])) });
  shotBytes += body.length;
  await writeFile(`public/data/soccer-shots/${l.id}.json`, body);
}
console.log(`wrote soccer-shots/: ${(shotBytes / 1e6).toFixed(2)} MB`);
console.log(`wrote ${OUT}: ${(JSON.stringify(data).length / 1e6).toFixed(2)} MB, ${matches.length} matches, ${data.apps.length} player rows, ${data.fixtures.length} fixtures, ${calls} calls`);
