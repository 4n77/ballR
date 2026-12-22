// Builds public/data/nba.json from the Bzzoiro Basketball API.
//
// Runs server-side only (GitHub Actions or your own machine) with BZZ_API_KEY in the environment.
// The browser only ever loads the finished JSON file, so the key never reaches client code.
//
//   BZZ_API_KEY=... node scripts/build-data.mjs
//
// Box scores of finished games never change, so they are cached in .cache/bzz/ between runs.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const KEY = process.env.BZZ_API_KEY;
if (!KEY) {
  console.error("BZZ_API_KEY is not set. Nothing fetched.");
  process.exit(1);
}

const BASE = "https://sports.bzzoiro.com/basketball/api/v2";
// LEAGUE=nba (default), euroleague or wnba. Each writes its own file; the box score cache is shared.
const LEAGUES = { nba: { id: 1, start: "09-20" }, euroleague: { id: 2, start: "09-15" }, wnba: { id: 7, start: "04-01" } };
const LEAGUE = process.env.LEAGUE || "nba";
if (!LEAGUES[LEAGUE]) { console.error(`Unknown LEAGUE ${LEAGUE}`); process.exit(1); }
const NBA = LEAGUES[LEAGUE].id;
const CACHE = ".cache/bzz";
const OUT = `public/data/${LEAGUE}.json`;
const HOUR = 3600_000;
const DAY = 24 * HOUR;

let calls = 0;
async function get(path, params = {}, tries = 4) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
  const url = `${BASE}${path}${qs.size ? `?${qs}` : ""}`;
  for (let i = 0; ; i++) {
    calls++;
    const res = await fetch(url, { headers: { Authorization: `Token ${KEY}` } });
    if (res.ok) return res.json();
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
      out[idx] = await fn(items[idx]);
    }
  }));
  return out;
}

const ALIASES = { alexandresarr: "alexsarr", ronholland: "ronaldholland" };
function normName(s) {
  const k = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z]/g, "");
  return ALIASES[k] ?? k;
}
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

async function cached(name, fn) {
  const file = `${CACHE}/${name}.json`;
  if (existsSync(file)) return JSON.parse(await readFile(file, "utf8"));
  const data = await fn();
  await writeFile(file, JSON.stringify(data));
  return data;
}

await mkdir(CACHE, { recursive: true });
await mkdir("public/data", { recursive: true });
const now = Date.now();

// 1. Standings, which also tell us the season.
const standings = await get("/standings/", { league: NBA });
// The WNBA runs within a calendar year; the others start in the autumn.
const springSeason = LEAGUE === "wnba";
const seasonYear = standings?.season?.year ?? (springSeason ? new Date(now).getUTCFullYear() : new Date(now).getUTCFullYear() - (new Date(now).getUTCMonth() < 8 ? 1 : 0));
const seasonStart = `${seasonYear}-${LEAGUES[LEAGUE].start}`;
const lastSeasonStart = `${seasonYear - 1}-${LEAGUES[LEAGUE].start}`;

// 2. Finished games this season and last season, their box scores and their closing game lines.
const finished = (await all("/events/", { league: NBA, status: "finished", date_from: lastSeasonStart, date_to: ymd(now + DAY) }))
  .sort((a, b) => a.event_date.localeCompare(b.event_date));
const boxes = await pool(finished, 6, (e) =>
  cached(`box-${e.id}`, () => get(`/events/${e.id}/box-score/`)).catch((err) => {
    console.warn(`box score ${e.id}: ${err.message}`);
    return null;
  }),
);
// Only the main spread and total are kept, so the cache stays small.
const gameLines = await pool(finished, 6, (e) =>
  cached(`lines-${e.id}`, async () => {
    const o = await get(`/events/${e.id}/odds/`);
    return { spread: mainLine(o.markets ?? [], "AH")?.line ?? null, total: mainLine(o.markets ?? [], "OU")?.line ?? null };
  }).catch(() => ({ spread: null, total: null })),
);

// NBA person ids, used only to build headshot URLs. Public list from the nba_api project.
const nbaIds = LEAGUE !== "nba" ? new Map() : await fetch("https://raw.githubusercontent.com/swar/nba_api/master/src/nba_api/stats/library/data.py")
  .then((r) => (r.ok ? r.text() : ""))
  .then((src) => {
    const map = new Map();
    const body = src.slice(0, src.indexOf("teams = ["));
    for (const m of body.matchAll(/\[(\d+), "[^"]*", "[^"]*", "([^"]*)", (True|False)\]/g)) {
      const key = normName(m[2]);
      if (!map.has(key) || m[3] === "True") map.set(key, Number(m[1]));
    }
    return map;
  })
  .catch(() => new Map());

// 3. Upcoming games: the rest of this NBA week and all of next week. Weeks follow the US schedule,
// Monday to Sunday in US Eastern time, so the site can show the week day by day.
const etDay = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(t)); // yyyy-mm-dd
const todayEt = etDay(now);
const dow = (new Date(`${todayEt}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
const lastDay = ymd(Date.parse(`${todayEt}T12:00:00Z`) + (13 - dow) * DAY); // Sunday of next week
const ahead = (await all("/events/", { league: NBA, status: "scheduled", date_from: ymd(now - DAY), date_to: ymd(now + 15 * DAY) }))
  .filter((e) => Date.parse(e.event_date) > now - HOUR)
  .sort((a, b) => a.event_date.localeCompare(b.event_date));
const upcoming = ahead.filter((e) => etDay(Date.parse(e.event_date)) <= lastDay);

// 4. Rosters for every team (current team, height, number).
const teamIds = [...new Set([...(standings?.standings ?? []).map((s) => s.team.id), ...finished.flatMap((e) => [e.home_team.id, e.away_team.id])])];
const rosters = await pool(teamIds, 4, (id) => all("/players/", { team: id }).catch(() => []));

// 5. Odds and model predictions for the upcoming games.
const odds = await pool(upcoming, 4, (e) => get(`/events/${e.id}/odds/`).catch(() => null));
const predictions = await all("/predictions/", { league: NBA, days: 12 }).catch(() => []);
const predBy = new Map(predictions.map((p) => [p.event_id, p]));

/* ---------------------------------------------------------------- shape */

const teams = new Map();
const addTeam = (t) => t && !teams.has(t.id) && teams.set(t.id, { id: t.id, name: t.name, short: t.short_name ?? t.name });
for (const s of standings?.standings ?? []) addTeam(s.team);
for (const e of [...finished, ...upcoming]) { addTeam(e.home_team); addTeam(e.away_team); }

const players = new Map(); // api id -> record
function addPlayer(id, rec) {
  const cur = players.get(id);
  if (cur) { Object.assign(cur, Object.fromEntries(Object.entries(rec).filter(([, v]) => v != null && v !== ""))); return; }
  players.set(id, { id, ...rec });
}
rosters.forEach((list, i) => {
  for (const p of list) addPlayer(p.id, { name: p.name, pos: p.position, team: teamIds[i], height: p.height_cm ?? null, num: p.jersey_number ?? "", rostered: true });
});

const games = [];
const rows = [];
finished.forEach((e, i) => {
  const box = boxes[i];
  if (!box || !(box.home_box?.length || box.away_box?.length)) return;
  const gi = games.length;
  games.push([e.id, Math.round(Date.parse(e.event_date) / 1000), e.home_team.id, e.away_team.id, e.home_score, e.away_score, gameLines[i].spread, gameLines[i].total]);
  for (const [side, list] of [[1, box.home_box], [0, box.away_box]]) {
    const teamId = side ? e.home_team.id : e.away_team.id;
    for (const b of list ?? []) {
      if (!players.has(b.player_id)) addPlayer(b.player_id, { name: b.name, pos: b.position, team: teamId, height: null, num: b.jersey_number ?? "", rostered: false });
      const p = players.get(b.player_id);
      if (!p.rostered) p.team = teamId; // follow trades for players we have no roster entry for
      rows.push([
        gi, b.player_id, side, b.is_starter ? 1 : 0, r1(b.minutes ?? 0),
        b.points ?? 0, b.rebounds ?? 0, b.assists ?? 0, b.steals ?? 0, b.blocks ?? 0, b.turnovers ?? 0, b.personal_fouls ?? 0,
        b.field_goals_made ?? 0, b.field_goals_attempted ?? 0, b.three_pointers_made ?? 0, b.three_pointers_attempted ?? 0,
        b.free_throws_made ?? 0, b.free_throws_attempted ?? 0, b.offensive_rebounds ?? 0, r1(b.usage_pct), b.plus_minus ?? 0,
      ]);
    }
  }
});

// Main line of a market family: the line most books quote, then the one closest to even money.
function mainLine(markets, kind) {
  const list = markets.filter((m) => m.market_kind === kind && m.market_family === kind && m.market_period === "FT" && m.market_line != null);
  if (!list.length) return null;
  const score = (m) => {
    const gaps = m.bookmakers.map((b) => {
      const [a, c] = m.selections.map((s) => b.prices?.[s]?.price ?? 0);
      return Math.abs(a - c);
    });
    return m.bookmakers.length * 10 - gaps.reduce((x, y) => x + y, 0) / Math.max(1, gaps.length);
  };
  const m = list.slice().sort((a, b) => score(b) - score(a))[0];
  return {
    line: m.market_line,
    sel: m.selections,
    prices: m.bookmakers.map((b) => [b.bookmaker, ...m.selections.flatMap((s) => [b.prices?.[s]?.price ?? null, b.prices?.[s]?.movement ?? null])]),
  };
}

const out = {
  v: 1,
  generatedAt: new Date(now).toISOString(),
  season: { year: seasonYear, name: standings?.season?.name ?? (springSeason ? String(seasonYear) : `${seasonYear}/${(seasonYear + 1) % 100}`), start: seasonStart },
  source: "Bzzoiro Basketball API",
  league: LEAGUE,
  teams: [...teams.values()],
  standings: Object.fromEntries((standings?.standings ?? []).map((s) => [s.team.id, [s.wins, s.losses, s.scores_for, s.scores_against, s.position]])),
  players: [...players.values()].map((p) => [p.id, p.name, (p.pos || "F").trim().charAt(0).toUpperCase(), p.team, p.height, String(p.num ?? ""), nbaIds.get(normName(p.name)) ?? null]),
  games,
  rowKeys: ["g", "p", "home", "start", "min", "pts", "reb", "ast", "stl", "blk", "tov", "pf", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "oreb", "usg", "pm"],
  rows,
  upcoming: upcoming.map((e, i) => {
    const o = odds[i];
    const p = predBy.get(e.id);
    return {
      id: e.id,
      ts: Math.round(Date.parse(e.event_date) / 1000),
      home: e.home_team.id,
      away: e.away_team.id,
      venue: e.venue?.name ?? null,
      pred: p ? { home: p.prob_home_win, away: p.prob_away_win, o205: p.prob_over_205, o215: p.prob_over_215, o225: p.prob_over_225, confidence: p.confidence } : null,
      odds: o && o.bookmakers_count
        ? {
            ml: o.bookmakers.map((b) => [b.bookmaker, b.odds_home, b.movement_home, b.odds_away, b.movement_away, b.updated_at]),
            spread: mainLine(o.markets ?? [], "AH"),
            total: mainLine(o.markets ?? [], "OU"),
          }
        : null,
    };
  }),
};

await writeFile(OUT, JSON.stringify(out));
console.log(`Wrote ${OUT}: ${games.length} games, ${rows.length} box score lines, ${players.size} players, ${upcoming.length} upcoming, ${calls} API calls.`);
