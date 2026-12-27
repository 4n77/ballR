// Builds public/data/nba-shots.json: shot locations, shot types and play types for the current season.
//
// Runs after build-data.mjs and reads its public/data/nba.json to match NBA ids to the site's players and teams.
// Sources, both public NBA feeds (Bzzoiro has no shot locations or play types):
//   - cdn.nba.com play-by-play: every field goal with its court location, shot type and assist.
//   - stats.nba.com Synergy play types (spot up, pick and roll...). That site often refuses cloud servers,
//     so this part is optional: if it fails the file says so and the site hides play types.
// Nothing here ever stops the main build: on any failure the script writes what it has and exits 0.
//
//   node scripts/build-shots.mjs
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const SNAP = "public/data/nba.json";
const OUT = "public/data/nba-shots.json";
const PERIODS_OUT = "public/data/nba-periods.json";
const ONCOURT_OUT = "public/data/nba-oncourt.json";
const CACHE = ".cache/nba";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const HEADERS = { "User-Agent": UA, Referer: "https://www.nba.com/", Origin: "https://www.nba.com", Accept: "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9" };

/** Court zones. X is sideways from the hoop, Y is towards half court, both in feet. */
export const ZONES = ["ra", "paint", "midL", "midC", "midR", "c3L", "c3R", "ab3L", "ab3C", "ab3R"];
/** Shot types from the play-by-play wording. A shot can be in several. */
export const TYPES = [
  ["jump", "Jump shots"], ["layup", "Layups"], ["dunk", "Dunks"], ["hook", "Hooks"],
  ["pullup", "Pull-ups"], ["stepback", "Step-backs"], ["driving", "Drives"], ["cutting", "Cuts"],
  ["floating", "Floaters"], ["fade", "Fadeaways"], ["putback", "Putbacks"], ["alleyoop", "Alley-oops"],
  ["fastbreak", "Fast break"], ["second", "Second chance"],
];
const PLAY_TYPES = [
  ["Spotup", "Spot up"], ["PRBallHandler", "P&R ball handler"], ["PRRollman", "P&R roll man"], ["Isolation", "Isolation"],
  ["Transition", "Transition"], ["Postup", "Post up"], ["Handoff", "Handoff"], ["Cut", "Cut"], ["OffScreen", "Off screen"],
  ["OffRebound", "Putbacks"],
];

export function zoneOf(X, Y, three) {
  const a = (Math.atan2(X, Y) * 180) / Math.PI; // 0 = straight out from the hoop
  const side = a < -36 ? "L" : a > 36 ? "R" : "C";
  if (three) {
    if (Y <= 9 && Math.abs(X) >= 21) return X < 0 ? "c3L" : "c3R";
    return `ab3${side}`;
  }
  if (Math.hypot(X, Y) <= 4) return "ra";
  if (Math.abs(X) <= 8 && Y <= 13.75) return "paint";
  return `mid${side}`;
}

export function typesOf(act) {
  const sub = String(act.subType ?? "").toLowerCase();
  const d = String(act.descriptor ?? "").toLowerCase();
  const q = (act.qualifiers ?? []).map((x) => String(x).toLowerCase());
  const t = [];
  if (sub.includes("jump")) t.push("jump");
  if (sub.includes("layup")) t.push("layup");
  if (sub.includes("dunk")) t.push("dunk");
  if (sub.includes("hook")) t.push("hook");
  if (d.includes("pullup") || d.includes("pull-up")) t.push("pullup");
  if (d.includes("step back") || d.includes("stepback")) t.push("stepback");
  if (d.includes("driving")) t.push("driving");
  if (d.includes("cutting")) t.push("cutting");
  if (d.includes("float")) t.push("floating");
  if (d.includes("fadeaway") || d.includes("turnaround")) t.push("fade");
  if (d.includes("putback") || d.includes("tip") || sub.includes("tip")) t.push("putback");
  if (d.includes("alley")) t.push("alleyoop");
  if (q.includes("fastbreak")) t.push("fastbreak");
  if (q.includes("2ndchance")) t.push("second");
  return t;
}

/** One field goal from a play-by-play action, or null. Coordinates in feet from the hoop. */
export function shotOf(act) {
  if (!act || !act.isFieldGoal || !act.personId) return null;
  let X, Y;
  if (Number.isFinite(act.xLegacy) && Number.isFinite(act.yLegacy)) {
    X = act.xLegacy / 10; Y = act.yLegacy / 10;
  } else if (Number.isFinite(act.x) && Number.isFinite(act.y)) {
    // x and y are percentages of the full court (94 by 50 ft); the hoop is 5.25 ft in from the baseline.
    const along = act.side === "right" ? 94 - (act.x / 100) * 94 - 5.25 : (act.x / 100) * 94 - 5.25;
    X = (act.y / 100) * 50 - 25; Y = along;
  } else return null;
  const three = act.actionType === "3pt";
  return {
    person: act.personId, team: act.teamId, X, Y, three,
    made: act.shotResult === "Made" ? 1 : 0,
    assisted: act.shotResult === "Made" && !!act.assistPersonId ? 1 : 0,
    zone: zoneOf(X, Y, three),
    types: typesOf(act),
  };
}

/**
 * First-quarter and first-half lines per player, and who scored the game's first field goal.
 * per[personId] = [Q1 pts, Q1 reb, Q1 ast, 1H pts, 1H reb, 1H ast, Q1 fouls, 1H fouls]. Team rebounds (no player)
 * and technical fouls (not personal fouls) are skipped.
 */
export function periodsOf(actions) {
  const per = {};
  let fb = null;
  const row = (id) => (per[id] ??= [0, 0, 0, 0, 0, 0, 0, 0]);
  const bump = (id, q, i, n = 1) => { const r = row(id); if (q === 1) r[i] += n; r[i + 3] += n; };
  for (const a of actions) {
    const q = a.period;
    if (!q || q > 2) continue;
    const made = a.shotResult === "Made";
    const pts = a.isFieldGoal && made ? (a.actionType === "3pt" ? 3 : 2) : a.actionType === "freethrow" && made ? 1 : 0;
    if (pts && a.personId) bump(a.personId, q, 0, pts);
    if (a.isFieldGoal && made && a.assistPersonId) bump(a.assistPersonId, q, 2);
    if (a.actionType === "rebound" && a.personId) bump(a.personId, q, 1);
    if (a.actionType === "foul" && a.personId && !String(a.subType ?? "").toLowerCase().includes("technical")) { const r = row(a.personId); if (q === 1) r[6]++; r[7]++; }
    if (fb == null && a.isFieldGoal && made && a.personId) fb = a.personId;
  }
  return { per, fb };
}

/** Seconds since tip-off for an action: 12-minute quarters, 5-minute overtimes. */
function elapsed(period, clock) {
  const m = String(clock ?? "").match(/PT(\d+)M([\d.]+)S/);
  const rem = m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  const len = period <= 4 ? 720 : 300;
  const start = period <= 4 ? (period - 1) * 720 : 2880 + (period - 5) * 300;
  return { t: start + len - rem, start, end: start + len };
}

/**
 * Who was on the floor together. Lineups come from substitutions: a player whose first action in a period is
 * coming on was on the bench at its start; anyone else who appears was on the floor. A player with no action
 * in a period keeps his place from the end of the last one when his team is short.
 * Returns rows [a, b, seconds, aFgm, aFga, aPts, bFgm, bFga, bPts] for each pair of opponents who shared the
 * floor for a minute or more: a and b are NBA person ids, and each side's shooting is while the other was on.
 */
export function onCourtOf(actions) {
  const teamOf = new Map();
  for (const a of actions) if (a.personId && a.teamId) teamOf.set(a.personId, a.teamId);
  const teams = [...new Set(teamOf.values())];
  if (teams.length !== 2) return [];
  const [tA, tB] = teams;
  const people = (a) => [a.personId, a.assistPersonId, a.foulDrawnPersonId, a.blockPersonId, a.stealPersonId].filter((x) => x && teamOf.has(x));
  const byPeriod = new Map();
  for (const a of actions) if (a.period) (byPeriod.get(a.period) ?? byPeriod.set(a.period, []).get(a.period)).push(a);
  const pairs = new Map(); // "a|b" -> [sec, aFgm, aFga, aPts, bFgm, bFga, bPts]
  const row = (a, b) => pairs.get(`${a}|${b}`) ?? pairs.set(`${a}|${b}`, [0, 0, 0, 0, 0, 0, 0]).get(`${a}|${b}`);
  let prevEnd = { [tA]: new Set(), [tB]: new Set() };
  for (const [period, list] of [...byPeriod].sort((x, y) => x[0] - y[0])) {
    // First involvement of each player in the period.
    const first = new Map();
    for (const a of list) for (const pid of people(a)) if (!first.has(pid)) first.set(pid, a.actionType === "substitution" && a.personId === pid ? a.subType : "play");
    const on = { [tA]: new Set(), [tB]: new Set() };
    for (const [pid, kind] of first) if (kind !== "in") on[teamOf.get(pid)].add(pid);
    for (const t of [tA, tB]) for (const pid of prevEnd[t]) if (on[t].size < 5 && !first.has(pid)) on[t].add(pid);
    const { start, end } = elapsed(period, "PT0M0S");
    let last = start;
    const tick = (t) => {
      const dt = t - last;
      if (dt > 0) for (const a of on[tA]) for (const b of on[tB]) row(a, b)[0] += dt;
      if (t > last) last = t;
    };
    for (const act of list) {
      tick(Math.min(end, Math.max(start, elapsed(period, act.clock).t)));
      const pid = act.personId;
      const team = teamOf.get(pid);
      if (!team) continue;
      if (act.actionType === "substitution") {
        if (act.subType === "out") on[team].delete(pid);
        else if (act.subType === "in") on[team].add(pid);
        continue;
      }
      const made = act.shotResult === "Made";
      const fg = !!act.isFieldGoal;
      const pts = fg && made ? (act.actionType === "3pt" ? 3 : 2) : act.actionType === "freethrow" && made ? 1 : 0;
      if (!fg && !pts) continue;
      const opp = team === tA ? tB : tA;
      for (const o of on[opp]) {
        const r = team === tA ? row(pid, o) : row(o, pid);
        const k = team === tA ? 1 : 4;
        if (fg) { r[k + 1]++; if (made) r[k]++; }
        r[k + 2] += pts;
      }
    }
    tick(end);
    prevEnd = on;
  }
  const out = [];
  for (const [k, r] of pairs) {
    if (r[0] < 60) continue;
    const [a, b] = k.split("|").map(Number);
    out.push([a, b, Math.round(r[0]), ...r.slice(1)]);
  }
  return out;
}

async function getJson(url, ms = 20000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { headers: HEADERS, signal: ctl.signal });
    if (!res.ok) throw new Error(`${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx], idx); }
  }));
  return out;
}

const key = (s) => String(s).toLowerCase().replace(/[^a-z]/g, "");
const zeros = (n) => Array.from({ length: n }, () => [0, 0]);
const add = (cell, made) => { cell[1]++; if (made) cell[0]++; };

export async function main() {
  const status = { pbp: "not run", playTypes: "not run" };
  const snap = JSON.parse(await readFile(SNAP, "utf8"));
  await mkdir(CACHE, { recursive: true });
  // Older caches lack period lines, fouls or floor time; the current one is pbp4-.
  for (const f of await readdir(CACHE)) if (/^pbp[23]?-/.test(f)) await unlink(`${CACHE}/${f}`).catch(() => {});

  // Site ids for NBA ids.
  const byNbaPerson = new Map();
  const posOf = new Map();
  for (const [id, , pos, , , , nbaId] of snap.players) {
    if (nbaId) byNbaPerson.set(nbaId, id);
    posOf.set(id, pos);
  }
  const teamByNick = new Map(snap.teams.map((t) => [key(t.short), t.id]));
  const teamFor = (city, nick) => teamByNick.get(key(nick)) ?? snap.teams.find((t) => key(t.name).endsWith(key(nick)))?.id ?? null;

  // Finished regular-season games this season, from the league schedule.
  const sched = await getJson("https://cdn.nba.com/static/json/staticData/scheduleLeagueV2.json");
  const nbaTeam = new Map(); // NBA team id -> site team id
  const finished = [];
  for (const d of sched.leagueSchedule?.gameDates ?? []) {
    for (const g of d.games ?? []) {
      for (const t of [g.homeTeam, g.awayTeam]) if (t?.teamId && !nbaTeam.has(t.teamId)) nbaTeam.set(t.teamId, teamFor(t.teamCity, t.teamName));
      if (g.gameStatus === 3 && String(g.gameId).startsWith("002")) finished.push({ id: g.gameId, ts: Date.parse(g.gameDateTimeUTC ?? g.gameDateUTC ?? 0), home: g.homeTeam.teamId, away: g.awayTeam.teamId });
    }
  }
  finished.sort((a, b) => a.ts - b.ts);
  const seasonYear = sched.leagueSchedule?.seasonYear ?? `${snap.season.year}-${String((snap.season.year + 1) % 100).padStart(2, "0")}`;

  // Shots per game. Finished games never change, so the compact shot list is cached.
  let failed = 0;
  // Cached per game as { s: shots, p: period lines and fouls, fb: first basket }.
  const perGameFull = await pool(finished, 8, async (g) => {
    const file = `${CACHE}/pbp4-${g.id}.json`;
    if (existsSync(file)) return JSON.parse(await readFile(file, "utf8"));
    try {
      const pbp = await getJson(`https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_${g.id}.json`);
      const actions = pbp.game?.actions ?? [];
      const { per, fb } = periodsOf(actions);
      const out = { s: actions.map(shotOf).filter(Boolean), p: per, fb, o: onCourtOf(actions) };
      if (out.s.length) await writeFile(file, JSON.stringify(out));
      return out;
    } catch {
      failed++;
      return { s: [], p: {}, fb: null, o: [] };
    }
  });
  const perGame = perGameFull.map((x) => x.s);
  const withShots = perGame.filter((s) => s.length).length;

  // Period lines keyed by the snapshot's game and player ids.
  const periods = {};
  const oncourt = {};
  finished.forEach((g, gi) => {
    const full = perGameFull[gi];
    if (!full.s.length) return;
    const h = nbaTeam.get(g.home), a = nbaTeam.get(g.away);
    const sg = snap.games.find((x) => x[2] === h && x[3] === a && Math.abs(x[1] - g.ts / 1000) < 36 * 3600);
    if (!sg) return;
    const p = {};
    for (const [person, r] of Object.entries(full.p)) { const pid = byNbaPerson.get(Number(person)); if (pid) p[pid] = r; }
    periods[sg[0]] = { p, fb: full.fb != null ? byNbaPerson.get(full.fb) ?? null : null };
    const rows = (full.o ?? []).map(([a, b, ...r]) => [byNbaPerson.get(a), byNbaPerson.get(b), ...r]).filter((r) => r[0] && r[1]);
    if (rows.length) oncourt[sg[0]] = rows;
  });
  // Shared floor time and shooting by pairs of opponents, read by the Likely defenders card.
  await writeFile(ONCOURT_OUT, JSON.stringify({ v: 1, generatedAt: new Date().toISOString(), games: oncourt }));
  console.log(`Wrote ${ONCOURT_OUT}: ${Object.keys(oncourt).length} games.`);
  await writeFile(PERIODS_OUT, JSON.stringify({ v: 1, generatedAt: new Date().toISOString(), games: periods }));
  console.log(`Wrote ${PERIODS_OUT}: ${Object.keys(periods).length} games.`);
  status.pbp = `${withShots} of ${finished.length} games${failed ? `, ${failed} failed` : ""}`;

  // Aggregate: league, each player (with chronological game index for last-10 views) and each defence.
  const T = TYPES.map(([k]) => k);
  const league = { z: zeros(ZONES.length), t: zeros(T.length) };
  const players = {};
  const teams = {};
  const teamRec = (id) => (teams[id] ??= { z: zeros(ZONES.length), zp: { G: zeros(ZONES.length), F: zeros(ZONES.length), C: zeros(ZONES.length) }, t: zeros(T.length), n: 0 });
  finished.forEach((g, gi) => {
    const shots = perGame[gi];
    if (!shots.length) return;
    const homeSite = nbaTeam.get(g.home), awaySite = nbaTeam.get(g.away);
    if (homeSite) teamRec(homeSite).n++;
    if (awaySite) teamRec(awaySite).n++;
    const seen = new Set();
    for (const s of shots) {
      const zi = ZONES.indexOf(s.zone);
      add(league.z[zi], s.made);
      const tis = s.types.map((t) => T.indexOf(t)).filter((i) => i >= 0);
      for (const ti of tis) add(league.t[ti], s.made);

      const defId = s.team === g.home ? awaySite : homeSite;
      const pid = byNbaPerson.get(s.person);
      if (defId) {
        const d = teamRec(defId);
        add(d.z[zi], s.made);
        for (const ti of tis) add(d.t[ti], s.made);
        const pos = pid ? posOf.get(pid) : null;
        if (pos && d.zp[pos]) add(d.zp[pos][zi], s.made);
      }
      if (!pid) continue;
      const p = (players[pid] ??= { g: 0, z: zeros(ZONES.length), t: zeros(T.length), ast: [0, 0], s: [], games: [] });
      if (!seen.has(pid)) { seen.add(pid); p.games.push(gi); }
      add(p.z[zi], s.made);
      for (const ti of tis) add(p.t[ti], s.made);
      if (s.made) { p.ast[1]++; if (s.assisted) p.ast[0]++; }
      // Flat list: x and y in half feet, flags (1 = made, 2 = three), player game number.
      p.s.push(Math.round(s.X * 2), Math.round(s.Y * 2), s.made | (s.three ? 2 : 0), p.games.length - 1);
    }
  });
  for (const p of Object.values(players)) { p.g = p.games.length; delete p.games; }

  // Play types. Optional: stats.nba.com often refuses cloud servers.
  let play = null;
  try {
    const rows = async (type, who, grouping) => {
      const qs = new URLSearchParams({ LeagueID: "00", PerMode: "Totals", PlayType: type, PlayerOrTeam: who, SeasonType: "Regular Season", SeasonYear: seasonYear, TypeGrouping: grouping });
      const j = await getJson(`https://stats.nba.com/stats/synergyplaytypes?${qs}`, 25000);
      const set = j.resultSets?.[0] ?? j.resultSet;
      return set.rowSet.map((r) => Object.fromEntries(set.headers.map((h, i) => [h, r[i]])));
    };
    const pl = {}, tm = {};
    for (const [ti, [type]] of PLAY_TYPES.entries()) {
      for (const r of await rows(type, "P", "offensive")) {
        const pid = byNbaPerson.get(r.PLAYER_ID);
        if (!pid) continue;
        (pl[pid] ??= PLAY_TYPES.map(() => null))[ti] = [round(r.POSS_PCT, 3), round(r.PPP, 3), round(r.FG_PCT, 3), r.POSS ?? 0, round(r.PERCENTILE, 3)];
      }
      for (const r of await rows(type, "T", "defensive")) {
        const tid = nbaTeam.get(r.TEAM_ID);
        if (!tid) continue;
        (tm[tid] ??= PLAY_TYPES.map(() => null))[ti] = [round(r.POSS_PCT, 3), round(r.PPP, 3), round(r.FG_PCT, 3), r.POSS ?? 0];
      }
    }
    play = { types: PLAY_TYPES.map(([, label]) => label), players: pl, teams: tm };
    status.playTypes = `${Object.keys(pl).length} players, ${Object.keys(tm).length} teams`;
  } catch (e) {
    status.playTypes = `unavailable (${e.name === "AbortError" ? "timed out" : e.message})`;
  }

  await writeFile(OUT, JSON.stringify({
    v: 1, generatedAt: new Date().toISOString(), season: seasonYear, games: withShots, status,
    zones: ZONES, types: TYPES.map(([, label]) => label), league, players, teams, play,
  }));
  console.log(`Wrote ${OUT}: shots ${status.pbp}; play types ${status.playTypes}.`);
}

const round = (n, d) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(async (e) => {
    console.warn(`Shot data skipped: ${e.message}`);
    await writeFile(OUT, JSON.stringify({ v: 1, generatedAt: new Date().toISOString(), status: { pbp: `failed (${e.message})`, playTypes: "not run" }, games: 0 })).catch(() => {});
  });
}
