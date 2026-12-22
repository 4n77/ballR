// Builds public/data/nhl.json and public/data/nhl-shots.json.
//
// Box scores, goals, faceoffs and shot locations come from the NHL's own public stats API
// (api-web.nhle.com, no key). Fixtures, bookmaker odds for every market, head to head and the feed's
// predictions come from the Bzzoiro Hockey API, server-side with BZZ_API_KEY. Injuries come from
// ESPN's public injury list. The browser only loads the finished JSON.
//
//   BZZ_API_KEY=... node scripts/build-nhl.mjs
//
// Finished games never change, so each one is cached in .cache/nhl/ between runs.
import { bestOf } from "./books.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const KEY = process.env.BZZ_API_KEY;
const NHL = "https://api-web.nhle.com/v1";
const BZZ = "https://sports.bzzoiro.com/hockey/api/v2";
const CACHE = ".cache/nhl";
const HOUR = 3600_000;
const DAY = 24 * HOUR;
const UA = { "User-Agent": "Mozilla/5.0 (compatible; ballR data build)" };
const BUDGET = Date.now() + 30 * 60_000;

let calls = 0;
async function getUrl(url, headers = UA, tries = 4) {
  for (let i = 0; ; i++) {
    calls++;
    let res;
    try { res = await fetch(url, { headers }); } catch (e) {
      if (i < tries) { await sleep(1500 * 2 ** i); continue; }
      throw e;
    }
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    if (i < tries && (res.status === 429 || res.status >= 500)) { await sleep(Number(res.headers.get("retry-after")) * 1000 || 1500 * 2 ** i); continue; }
    throw new Error(`${res.status} ${url.replace(/\?.*/, "")}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nhl = (path) => getUrl(NHL + path);
const bzz = (path, params = {}) => {
  if (!KEY) return null;
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  return getUrl(`${BZZ}${path}${qs.size ? `?${qs}` : ""}`, { Authorization: `Token ${KEY}` });
};
async function bzzAll(path, params) {
  const out = [];
  for (let offset = 0; ; offset += 200) {
    const page = await bzz(path, { ...params, limit: 200, offset });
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
const n = (x) => (typeof x === "number" && Number.isFinite(x) ? x : Number(x) || 0);
const r2 = (x) => Math.round(n(x) * 100) / 100;
const secs = (mmss) => { const [m, s] = String(mmss ?? "0:0").split(":").map(Number); return (m || 0) * 60 + (s || 0); };
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");

await mkdir(CACHE, { recursive: true });
const now = Date.now();

/* ------------------------------------------------------------ teams and standings */

const standingsRaw = await nhl("/standings/now");
const rows = standingsRaw?.standings ?? [];
if (!rows.length) { console.error("No NHL standings: off-season or API down. Nothing written."); process.exit(0); }
const season = rows[0].seasonId;
const teams = {};
const byAbbr = {};
for (const r of rows) {
  const abbr = r.teamAbbrev?.default;
  byAbbr[abbr] = r;
}
// Team ids come from a club schedule; standings only carry abbreviations.
const schedules = await pool(Object.keys(byAbbr), 6, (abbr) => cached(`sched-${abbr}`, 3 * HOUR, () => nhl(`/club-schedule-season/${abbr}/now`)));
const games = new Map();
for (const s of schedules) for (const g of s?.games ?? []) {
  if (g.gameType !== 2 && g.gameType !== 3) continue;
  games.set(g.id, g);
  for (const t of [g.homeTeam, g.awayTeam]) {
    if (!teams[t.id] && byAbbr[t.abbrev]) {
      const r = byAbbr[t.abbrev];
      teams[t.id] = { a: t.abbrev, n: `${r.placeName?.default ?? ""} ${t.commonName?.default ?? ""}`.trim(), c: t.commonName?.default ?? "", conf: r.conferenceName ?? "", div: r.divisionName ?? "" };
    }
  }
}
const teamByAbbr = Object.fromEntries(Object.entries(teams).map(([id, t]) => [t.a, Number(id)]));
console.log("teams", Object.keys(teams).length, "games", games.size);

// [team, gp, w, l, otl, pts, gf, ga, regulation wins, home w-l-otl, road w-l-otl, last 10 w-l-otl, streak, league rank, conference rank, division rank]
const standings = rows.map((r) => [
  teamByAbbr[r.teamAbbrev?.default], r.gamesPlayed, r.wins, r.losses, r.otLosses, r.points, r.goalFor, r.goalAgainst, r.regulationWins,
  [r.homeWins, r.homeLosses, r.homeOtLosses], [r.roadWins, r.roadLosses, r.roadOtLosses], [r.l10Wins, r.l10Losses, r.l10OtLosses],
  `${r.streakCode ?? ""}${r.streakCount ?? ""}`, r.leagueSequence, r.conferenceSequence, r.divisionSequence,
]);

/* ------------------------------------------------------------ finished games */

const STRENGTH = { ev: 0, pp: 1, sh: 2, en: 3 };
const SHOT = { goal: 0, "shot-on-goal": 1, "missed-shot": 2, "blocked-shot": 3 };
const SHOT_TYPES = ["wrist", "snap", "slap", "backhand", "tip-in", "deflected", "wrap-around", "poke", "bat", "cradle", "between-legs"];
const POS = { C: 0, L: 1, R: 2, D: 3, G: 4 };

async function gameDetail(id) {
  const [box, pbp, rail] = await Promise.all([nhl(`/gamecenter/${id}/boxscore`), nhl(`/gamecenter/${id}/play-by-play`), nhl(`/gamecenter/${id}/right-rail`)]);
  if (!box || !pbp) return null;
  const home = box.homeTeam.id, away = box.awayTeam.id;
  const plays = pbp.plays ?? [];
  const periods = [];
  const goals = [];
  const shots = [];
  const fo = {};
  const ppp = {};
  const roster = {};
  for (const r of pbp.rosterSpots ?? []) roster[r.playerId] = { n: `${r.firstName?.default ?? ""} ${r.lastName?.default ?? ""}`.trim(), pos: r.positionCode, h: r.headshot, num: r.sweaterNumber, t: r.teamId };
  for (const p of plays) {
    const d = p.details ?? {};
    const per = p.periodDescriptor?.number ?? 0;
    const so = p.periodDescriptor?.periodType === "SO";
    if (p.typeDescKey === "faceoff" && d.winningPlayerId) {
      (fo[d.winningPlayerId] ??= [0, 0])[0]++;
      if (d.losingPlayerId) (fo[d.losingPlayerId] ??= [0, 0])[1]++;
    }
    if (so) continue;
    const isHome = d.eventOwnerTeamId === home;
    if (p.typeDescKey === "goal") {
      // situationCode: away goalie, away skaters, home skaters, home goalie
      const sc = String(p.situationCode ?? "1551").padStart(4, "0");
      const mine = isHome ? Number(sc[2]) : Number(sc[1]), theirs = isHome ? Number(sc[1]) : Number(sc[2]);
      const theirGoalie = isHome ? Number(sc[0]) : Number(sc[3]);
      const st = theirGoalie === 0 ? STRENGTH.en : mine > theirs ? STRENGTH.pp : mine < theirs ? STRENGTH.sh : STRENGTH.ev;
      goals.push([per, secs(p.timeInPeriod), isHome ? 1 : 0, d.scoringPlayerId ?? 0, d.assist1PlayerId ?? 0, d.assist2PlayerId ?? 0, st]);
      if (st === STRENGTH.pp) for (const pid of [d.scoringPlayerId, d.assist1PlayerId, d.assist2PlayerId]) if (pid) ppp[pid] = (ppp[pid] ?? 0) + 1;
      while (periods.length < per) periods.push([0, 0]);
      periods[per - 1][isHome ? 0 : 1]++;
    }
    if (p.typeDescKey in SHOT && d.xCoord != null) {
      // The shooter's side, from the roster (blocked shots are owned by the blocking side).
      const shooter = d.shootingPlayerId ?? d.scoringPlayerId;
      const shooterHome = roster[shooter] ? roster[shooter].t === home : isHome;
      let x = n(d.xCoord), y = n(d.yCoord);
      // Every shot attacks the net at x = +89: home attacks right when it defends the left end.
      const attacksRight = shooterHome === (p.homeTeamDefendingSide === "left");
      if (!attacksRight) { x = -x; y = -y; }
      shots.push([x, y, SHOT[p.typeDescKey], d.shootingPlayerId ?? d.scoringPlayerId ?? 0, shooterHome ? 1 : 0, per, Math.max(0, SHOT_TYPES.indexOf(d.shotType))]);
    }
  }
  const last = box.gameOutcome?.lastPeriodType ?? "REG";
  for (let i = periods.length; i < 3; i++) periods.push([0, 0]);
  const tgs = Object.fromEntries((rail?.teamGameStats ?? []).map((x) => [x.category, [x.homeValue, x.awayValue]]));
  const frac = (v) => String(v ?? "0/0").split("/").map(Number);
  // Team stats per side: [shots on goal, hits, blocks, pim, power-play goals, power-play chances, faceoff wins, faceoffs, giveaways, takeaways]
  const team = (ix) => {
    const pp = frac(tgs.powerPlay?.[ix]), fw = frac(tgs.faceoffWins?.[ix]);
    return [n(tgs.sog?.[ix]), n(tgs.hits?.[ix]), n(tgs.blockedShots?.[ix]), n(tgs.pim?.[ix]), pp[0] || 0, pp[1] || 0, fw[0] || 0, fw[1] || 0, n(tgs.giveaways?.[ix]), n(tgs.takeaways?.[ix])];
  };
  const skaters = [], goalies = [];
  for (const [side, tid] of [["homeTeam", home], ["awayTeam", away]]) {
    const g = box.playerByGameStats?.[side] ?? {};
    for (const p of [...(g.forwards ?? []), ...(g.defense ?? [])]) {
      const toi = secs(p.toi);
      if (!toi) continue;
      const f = fo[p.playerId] ?? [0, 0];
      // [player, team, position, toi seconds, goals, assists, points, shots on goal, hits, blocks, pim, power-play goals, power-play points, plus-minus, shifts, faceoff wins, faceoff losses, giveaways, takeaways]
      skaters.push([p.playerId, tid, POS[p.position] ?? 0, toi, n(p.goals), n(p.assists), n(p.points), n(p.sog), n(p.hits), n(p.blockedShots), n(p.pim), n(p.powerPlayGoals), ppp[p.playerId] ?? 0, n(p.plusMinus), n(p.shifts), f[0], f[1], n(p.giveaways), n(p.takeaways)]);
    }
    for (const p of g.goalies ?? []) {
      const toi = secs(p.toi);
      if (!toi) continue;
      // [player, team, toi seconds, saves, shots against, goals against, started, decision W/L/O or ""]
      goalies.push([p.playerId, tid, toi, n(p.saves), n(p.shotsAgainst), n(p.goalsAgainst), p.starter ? 1 : 0, p.decision ?? ""]);
    }
  }
  return {
    p: periods.slice(0, 3), ot: last === "OT" ? 1 : last === "SO" ? 2 : 0,
    st: [team(0), team(1)], goals, shots, skaters, goalies, roster,
    ok: skaters.length > 0,
  };
}

const finished = [...games.values()].filter((g) => g.gameState === "OFF" || g.gameState === "FINAL").sort((a, b) => Date.parse(a.startTimeUTC) - Date.parse(b.startTimeUTC));
let skipped = 0;
const details = await pool(finished, 6, async (g) => {
  const file = `${CACHE}/g-${g.id}.json`;
  if (existsSync(file)) return JSON.parse(await readFile(file, "utf8"));
  if (Date.now() > BUDGET) { skipped++; return null; }
  const d = await gameDetail(g.id);
  if (d?.ok && g.gameState === "OFF") await writeFile(file, JSON.stringify(d));
  return d;
});
if (skipped) console.log("left for next run", skipped);

const players = {};
const out = [];
const apps = [];
const gapps = [];
const shots = {};
finished.forEach((g, i) => {
  const d = details[i];
  if (!d) return;
  Object.assign(players, Object.fromEntries(Object.entries(d.roster).map(([id, r]) => [id, { ...(players[id] ?? {}), ...r }])));
  out.push({ id: g.id, t: Date.parse(g.startTimeUTC) / 1000, h: g.homeTeam.id, a: g.awayTeam.id, s: [g.homeTeam.score, g.awayTeam.score], p: d.p, ot: d.ot, st: d.st, goals: d.goals, po: g.gameType === 3 ? 1 : 0 });
  for (const r of d.skaters) apps.push([g.id, ...r]);
  for (const r of d.goalies) gapps.push([g.id, ...r]);
  if (d.shots.length) shots[g.id] = d.shots;
});
out.sort((a, b) => b.t - a.t);
console.log("games", out.length, "skater rows", apps.length, "calls", calls);

/* ------------------------------------------------------------ current rosters and injuries */

await pool(Object.values(teams).map((t) => t.a), 6, async (abbr) => {
  const r = await cached(`roster-${abbr}`, 12 * HOUR, () => nhl(`/roster/${abbr}/current`));
  for (const p of [...(r?.forwards ?? []), ...(r?.defensemen ?? []), ...(r?.goalies ?? [])]) {
    players[p.id] = { ...(players[p.id] ?? {}), n: `${p.firstName?.default ?? ""} ${p.lastName?.default ?? ""}`.trim(), pos: p.positionCode, h: p.headshot, num: p.sweaterNumber, sh: p.shootsCatches, t: teamByAbbr[abbr], cur: 1 };
  }
});
const nameIx = new Map(Object.entries(players).map(([id, p]) => [`${fold(p.n)}|${p.t}`, Number(id)]));
const fullName = new Map(Object.entries(teams).map(([id, t]) => [fold(t.n), Number(id)]));
let injured = 0;
try {
  const inj = await getUrl("https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/injuries");
  for (const t of inj?.injuries ?? []) {
    const tid = fullName.get(fold(t.displayName));
    for (const i of t.injuries ?? []) {
      const pid = nameIx.get(`${fold(i.athlete?.displayName)}|${tid}`);
      if (!pid) continue;
      players[pid].inj = [i.status ?? "", i.shortComment ?? i.longComment ?? "", i.date ?? ""];
      injured++;
    }
  }
} catch (e) { console.warn("injuries", String(e)); }
console.log("injuries matched", injured);

/* ------------------------------------------------------------ fixtures, odds, predictions */

const upcoming = [...games.values()].filter((g) => !["OFF", "FINAL"].includes(g.gameState) && Date.parse(g.startTimeUTC) < now + 7 * DAY && Date.parse(g.startTimeUTC) > now - 6 * HOUR)
  .sort((a, b) => Date.parse(a.startTimeUTC) - Date.parse(b.startTimeUTC));
const bzzLeague = KEY ? (await cached("bzz-leagues", 7 * DAY, () => bzzAll("/leagues/", { include_inactive: true })))?.find((l) => l.name === "NHL") : null;
const bzzMatches = bzzLeague ? await bzzAll("/matches/", { league: bzzLeague.id, date_from: new Date(now - DAY).toISOString().slice(0, 10), date_to: new Date(now + 8 * DAY).toISOString().slice(0, 10) }) : [];
const preds = new Map();
if (KEY) for (const p of await bzzAll("/predictions/", {})) preds.set(p.match?.id, [r2(p.home_win_prob / 100), r2(p.away_win_prob / 100)]);
const findBzz = (g) => {
  const h = fold(teams[g.homeTeam.id]?.n), a = fold(teams[g.awayTeam.id]?.n), t = Date.parse(g.startTimeUTC);
  return bzzMatches.find((m) => fold(m.home_team?.name) === h && fold(m.away_team?.name) === a && Math.abs(Date.parse(m.match_date) - t) < 12 * HOUR);
};

/**
 * Every market the books offer, compacted: "kind|family|line|period" -> selection -> [best price,
 * best bookmaker, median price, books].
 */
function compactOdds(o) {
  const res = {};
  for (const m of o?.markets ?? []) {
    const key = `${m.market_kind}|${m.market_family ?? ""}|${m.market_line ?? ""}|${m.market_period ?? "FT"}`;
    const sel = {};
    for (const s of m.selections ?? []) {
      const prices = (m.bookmakers ?? []).map((b) => ({ p: n(b.prices?.[s]?.price), by: b.bookmaker })).filter((x) => x.p > 1);
      if (!prices.length) continue;
      const best = bestOf(prices);
      if (!best) continue;
      sel[s] = [best.p, best.by, r2(median(prices.map((x) => x.p))), prices.length];
    }
    if (Object.keys(sel).length) res[key] = sel;
  }
  return res;
}

const fixtures = await pool(upcoming, 4, async (g) => {
  const b = findBzz(g);
  const [odds, h2h] = b ? await Promise.all([bzz(`/matches/${b.id}/odds/`), cached(`h2h-${b.id}`, 12 * HOUR, () => bzz(`/matches/${b.id}/h2h/`))]) : [null, null];
  const hh = h2h?.head_to_head;
  return {
    id: g.id, bz: b?.id ?? null, t: Date.parse(g.startTimeUTC) / 1000, h: g.homeTeam.id, a: g.awayTeam.id,
    state: g.gameState, venue: g.venue?.default ?? "", po: g.gameType === 3 ? 1 : 0,
    odds: compactOdds(odds), books: odds?.bookmakers_count ?? 0,
    pred: b ? preds.get(b.id) ?? null : null,
    h2h: hh ? { n: hh.total_matches, w: [hh.home_wins, hh.away_wins], g: [hh.home_goals, hh.away_goals], recent: (hh.recent_matches ?? []).slice(0, 8).map((r) => [Date.parse(r.date) / 1000, r.home_goals, r.away_goals]) } : null,
  };
});
console.log("fixtures", fixtures.length, "with odds", fixtures.filter((f) => f && Object.keys(f.odds).length).length);
const kinds = new Set(fixtures.flatMap((f) => Object.keys(f?.odds ?? {}).map((k) => k.split("|").filter((_, i) => i !== 2).join("|"))));
console.log("market kinds", [...kinds].join(", "));

/* ------------------------------------------------------------ write */

// Only players who played this season or are on a roster now.
const seen = new Set([...apps.map((r) => r[1]), ...gapps.map((r) => r[1])]);
const keep = Object.fromEntries(Object.entries(players).filter(([id, p]) => seen.has(Number(id)) || p.cur).map(([id, p]) => [id, { n: p.n, pos: p.pos, t: p.t, h: p.h, num: p.num, ...(p.sh ? { sh: p.sh } : {}), inj: p.inj ?? null }]));
const data = {
  v: 1, generatedAt: new Date(now).toISOString(), season, source: "NHL stats API, Bzzoiro Hockey API, ESPN injuries",
  teams, players: keep, standings, games: out, apps, goalies: gapps, fixtures: fixtures.filter(Boolean),
};
await mkdir("public/data", { recursive: true });
await writeFile("public/data/nhl.json", JSON.stringify(data));
await writeFile("public/data/nhl-shots.json", JSON.stringify({ v: 1, generatedAt: data.generatedAt, shots }));
console.log(`wrote nhl.json ${(JSON.stringify(data).length / 1e6).toFixed(2)} MB, nhl-shots.json ${(JSON.stringify(shots).length / 1e6).toFixed(2)} MB, ${calls} calls`);
