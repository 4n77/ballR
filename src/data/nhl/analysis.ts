import type { StatWebData, WebAxis } from "@/data/types";
import { avgOf, inBand, minsOk, type Band, type MinRange } from "@/stats/bands";
import type { NhlWorld, Skate } from "./world";
import { reg } from "./world";
import type { RawGame, RawNhlShots, RawShot } from "./types";
import { summarise, tierOf, rankWords, type Tier } from "@/data/soccer/analysis";

export { summarise, tierOf, rankWords, type Tier };

/* ------------------------------------------------------------------ positions and DvP */

export type PosKey = "C" | "W" | "D" | "G" | "T";
export const POSITIONS: { key: PosKey; label: string; plural: string }[] = [
  { key: "C", label: "Centres", plural: "centres" },
  { key: "W", label: "Wingers", plural: "wingers" },
  { key: "D", label: "Defence", plural: "defencemen" },
  { key: "G", label: "Goalies", plural: "goalies" },
  { key: "T", label: "Team", plural: "teams" },
];
/** Skater position codes 0 C, 1 L, 2 R, 3 D. */
export const posKey = (p: number | string): PosKey => (p === 0 || p === "C" ? "C" : p === 3 || p === "D" ? "D" : p === "G" ? "G" : "W");

export const DVP_STATS: { key: string; label: string; pos: PosKey[] }[] = [
  { key: "goals", label: "Goals", pos: ["C", "W", "D", "T"] },
  { key: "assists", label: "Assists", pos: ["C", "W", "D"] },
  { key: "points", label: "Points", pos: ["C", "W", "D"] },
  { key: "sog", label: "Shots on goal", pos: ["C", "W", "D", "T"] },
  { key: "hits", label: "Hits", pos: ["C", "W", "D", "T"] },
  { key: "blocks", label: "Blocks", pos: ["C", "W", "D", "T"] },
  { key: "ppp", label: "Power-play points", pos: ["C", "W", "D"] },
  { key: "fow", label: "Faceoffs won", pos: ["C"] },
  { key: "ppg", label: "Power-play goals", pos: ["T"] },
  { key: "pim", label: "Penalty minutes", pos: ["T"] },
  { key: "saves", label: "Saves", pos: ["G"] },
  { key: "ga", label: "Goals against", pos: ["G"] },
  { key: "so", label: "Shutouts", pos: ["G"] },
];

export interface DvpCell { allowed: number; rank: number; vsLeague: number }
export interface DvpRow { team: number; games: number; stats: Record<string, DvpCell> }

/** What each team gives up to a position, per game. Rank 1 allows the least. */
/** `each`: per opposing player of the position with a real role (5+ minutes, a goalie 20+), not the position's combined total. */
export function dvpTable(w: NhlWorld, pos: PosKey, last: number | null = null, each = false): DvpRow[] {
  const stats = DVP_STATS.filter((s) => s.pos.includes(pos)).map((s) => s.key);
  const rows: DvpRow[] = [];
  // Per game, what the opponents of each team put up.
  const byGame = new Map<number, Map<number, Record<string, number>>>();
  const bump = (g: number, team: number, k: string, v: number) => {
    if (!byGame.has(g)) byGame.set(g, new Map());
    const m = byGame.get(g)!;
    if (!m.has(team)) m.set(team, {});
    const r = m.get(team)!;
    r[k] = (r[k] ?? 0) + v;
  };
  if (pos === "G") {
    for (const list of w.goalieGames.values()) for (const x of list) { bump(x.game, x.opp, "saves", x.saves); bump(x.game, x.opp, "ga", x.ga); bump(x.game, x.opp, "so", x.started && x.ga === 0 && x.toi >= 58 ? 1 : 0); bump(x.game, x.opp, "_n", x.toi >= 20 ? 1 : 0); }
  } else if (pos === "T") {
    for (const g of w.games) for (const [team, s] of [[g.h, 1], [g.a, 0]] as const) {
      const [rh, ra] = reg(g);
      bump(g.id, team, "goals", s ? ra : rh); bump(g.id, team, "sog", g.st[s][0]); bump(g.id, team, "hits", g.st[s][1]);
      bump(g.id, team, "blocks", g.st[s][2]); bump(g.id, team, "pim", g.st[s][3]); bump(g.id, team, "ppg", g.st[s][4]);
    }
  } else {
    for (const list of w.skates.values()) for (const x of list) {
      if (posKey(x.pos) !== pos) continue;
      for (const k of stats) bump(x.game, x.opp, k, x[k as keyof Skate] as number);
      bump(x.game, x.opp, "_n", x.toi >= 5 ? 1 : 0);
    }
  }
  for (const [team, games] of w.byTeam) {
    const gs = games.filter((g) => !g.po).slice(0, last ?? undefined);
    if (gs.length < 3) continue;
    const sums: Record<string, number> = {};
    for (const g of gs) {
      const r = byGame.get(g.id)?.get(team) ?? {};
      for (const k of [...stats, "_n"]) sums[k] = (sums[k] ?? 0) + (r[k] ?? 0);
    }
    const per = each && pos !== "T" && sums._n ? sums._n : gs.length;
    rows.push({ team, games: gs.length, stats: Object.fromEntries(stats.map((k) => [k, { allowed: sums[k] / per, rank: 0, vsLeague: 0 }])) });
  }
  for (const k of stats) {
    const lg = rows.reduce((s, r) => s + r.stats[k].allowed, 0) / (rows.length || 1);
    const sorted = rows.slice().sort((a, b) => a.stats[k].allowed - b.stats[k].allowed);
    sorted.forEach((r, i) => { r.stats[k].rank = i + 1; r.stats[k].vsLeague = lg ? r.stats[k].allowed / lg - 1 : 0; });
  }
  return rows;
}

/** The games behind one team's DvP row, newest first: the opponents' total and each player from the position. */
export function dvpGames(w: NhlWorld, pos: PosKey, team: number, last: number | null = null) {
  const stats = DVP_STATS.filter((s) => s.pos.includes(pos)).map((s) => s.key);
  const games = (w.byTeam.get(team) ?? []).filter((g) => !g.po).slice(0, last ?? undefined);
  const ids = new Set(games.map((g) => g.id));
  const people = new Map<number, { id: number; stats: Record<string, number> }[]>();
  const add = (gid: number, id: number, st: Record<string, number>) => { if (!people.has(gid)) people.set(gid, []); people.get(gid)!.push({ id, stats: st }); };
  if (pos === "G") {
    for (const [pid, list] of w.goalieGames) for (const x of list) if (x.opp === team && ids.has(x.game)) add(x.game, pid, { saves: x.saves, ga: x.ga, so: x.started && x.ga === 0 && x.toi >= 58 ? 1 : 0, toi: x.toi });
  } else if (pos !== "T") {
    for (const [pid, list] of w.skates) for (const x of list) if (x.opp === team && ids.has(x.game) && posKey(x.pos) === pos) add(x.game, pid, { ...Object.fromEntries(stats.map((k) => [k, x[k as keyof Skate] as number])), toi: x.toi });
  }
  return games.map((g) => {
    const home = g.h === team;
    const ps = (people.get(g.id) ?? []).sort((a, b) => (b.stats.toi ?? 0) - (a.stats.toi ?? 0));
    let total: Record<string, number>;
    if (pos === "T") {
      const s = home ? 1 : 0; const [rh, ra] = reg(g);
      total = { goals: home ? ra : rh, sog: g.st[s][0], hits: g.st[s][1], blocks: g.st[s][2], pim: g.st[s][3], ppg: g.st[s][4] };
    } else total = Object.fromEntries(stats.map((k) => [k, ps.reduce((a, p) => a + (p.stats[k] ?? 0), 0)]));
    return { id: g.id, t: g.t, opp: home ? g.a : g.h, home, score: home ? `${g.s[0]}-${g.s[1]}` : `${g.s[1]}-${g.s[0]}`, total, players: ps.map((p) => ({ id: p.id, name: w.players.get(p.id)?.name ?? String(p.id), stats: p.stats })) };
  });
}

/* ------------------------------------------------------------------ player games and filters */

export interface Game extends Skate {
  gf: number; ga: number;
  /** W, L, or O for an overtime or shootout loss. */
  result: "W" | "L" | "O";
  ot: 0 | 1 | 2;
  rest: number | null;
  mates: Set<number>;
  stats: Record<string, number>;
}

const restCache = new WeakMap<NhlWorld, Map<string, number | null>>();
/** Days off before each team game: 0 is the second of a back-to-back. */
export function restDays(w: NhlWorld, team: number, game: number): number | null {
  let m = restCache.get(w);
  if (!m) {
    m = new Map();
    for (const [t, gs] of w.byTeam) gs.forEach((g, i) => { const prev = gs[i + 1]; m!.set(`${t}|${g.id}`, prev ? Math.max(0, Math.round((g.t - prev.t) / 86400) - 1) : null); });
    restCache.set(w, m);
  }
  return m.get(`${team}|${game}`) ?? null;
}

export function playerGames(w: NhlWorld, pid: number): Game[] {
  const out: Game[] = [];
  const goalie = w.goalieGames.get(pid);
  const list: Skate[] = goalie
    ? goalie.map((x) => ({ game: x.game, t: x.t, team: x.team, opp: x.opp, home: x.home, pos: 4, toi: x.toi, goals: 0, assists: 0, points: 0, sog: 0, hits: 0, blocks: 0, pim: 0, ppg: 0, ppp: 0, pm: 0, shifts: 0, fow: 0, fol: 0, give: 0, take: 0, saves: x.saves, ga: x.ga, sa: x.sa, started: x.started ? 1 : 0 } as Skate))
    : w.skates.get(pid) ?? [];
  for (const s of list) {
    const g = w.game.get(s.game);
    if (!g) continue;
    const gf = s.home ? g.s[0] : g.s[1], ga = s.home ? g.s[1] : g.s[0];
    const r = s as Skate & { saves?: number; ga?: number; sa?: number; started?: number };
    out.push({
      ...s, gf, ga, ot: g.ot, result: gf > ga ? "W" : g.ot ? "O" : "L", rest: restDays(w, s.team, s.game),
      mates: w.dressed.get(s.game)?.get(s.team) ?? new Set(),
      stats: { points: s.points, goals: s.goals, assists: s.assists, sog: s.sog, hits: s.hits, blocks: s.blocks, ppp: s.ppp, fow: s.fow, toi: Math.round(s.toi * 10) / 10, saves: r.saves ?? 0, ga: r.ga ?? 0, sa: r.sa ?? 0, started: r.started ?? 0, so: r.started && r.ga === 0 && s.toi >= 58 ? 1 : 0, pim: s.pim, pm: s.pm },
    });
  }
  return out;
}

export type Range = "l5" | "l10" | "l20" | "szn";
export const RANGES: { value: Range; label: string; n: number }[] = [
  { value: "l5", label: "L5", n: 5 }, { value: "l10", label: "L10", n: 10 }, { value: "l20", label: "L20", n: 20 }, { value: "szn", label: "Season", n: Infinity },
];
export type RestKey = "b2b" | "one" | "two";
export const REST: { value: RestKey; label: string; test: (d: number) => boolean }[] = [
  { value: "b2b", label: "Back-to-back", test: (d) => d === 0 },
  { value: "one", label: "1 day", test: (d) => d === 1 },
  { value: "two", label: "2+ days", test: (d) => d >= 2 },
];

export interface Filter {
  range: Range;
  location: "home" | "away" | null;
  opp: number | null;
  tiers: Tier[];
  rest: RestKey[];
  result: "W" | "L" | null;
  toiMin: number | null;
  started: boolean | null;
  with: number[];
  without: number[];
  opps: number[];
  band: Band | null;
  toi: MinRange | null;
}
export const EMPTY: Filter = { range: "l10", location: null, opp: null, tiers: [], rest: [], result: null, toiMin: null, started: null, with: [], without: [], opps: [], band: null, toi: null };
export interface FilterCtx {
  oppRank: (team: number) => { rank: number; n: number } | null;
  /** League table place by points. */
  tableRank: (team: number) => { rank: number; n: number } | null;
  since: (id: number) => number;
}

export function applyFilter(games: Game[], f: Filter, ctx: FilterCtx, range = f.range) {
  const n = RANGES.find((r) => r.value === range)!.n;
  const pool = games.slice(0, n === Infinity ? undefined : n);
  const avg = f.toi?.unit === "pct" ? avgOf(games.map((g) => g.toi)) : 0;
  const out = pool.filter((g) => {
    if (f.opps.length && !f.opps.includes(g.opp)) return false;
    if (f.band && !inBand(f.band.by === "dvp" ? ctx.oppRank(g.opp) : ctx.tableRank(g.opp), f.band)) return false;
    if (f.toi && !minsOk(g.toi, avg, f.toi)) return false;
    if (f.location && (f.location === "home") !== g.home) return false;
    if (f.opp != null && g.opp !== f.opp) return false;
    if (f.tiers.length) { const r = ctx.oppRank(g.opp); if (!r || !f.tiers.includes(tierOf(r.rank, r.n))) return false; }
    if (f.rest.length && (g.rest == null || !f.rest.some((k) => REST.find((x) => x.value === k)!.test(g.rest!)))) return false;
    if (f.result === "W" && g.result !== "W") return false;
    if (f.result === "L" && g.result === "W") return false;
    if (f.toiMin != null && g.toi < f.toiMin) return false;
    if (f.started != null && (g.stats.started === 1) !== f.started) return false;
    if (f.with.some((id) => !g.mates.has(id))) return false;
    if (f.without.some((id) => g.mates.has(id) || g.t < ctx.since(id))) return false;
    return true;
  });
  return { pool, games: out };
}

/** When each player first dressed for each team. */
const sinceCache = new WeakMap<NhlWorld, Map<number, Map<number, number>>>();
export function since(w: NhlWorld) {
  let m = sinceCache.get(w);
  if (m) return m;
  m = new Map();
  for (const [pid, list] of w.skates) for (const s of list) { if (!m.has(pid)) m.set(pid, new Map()); const x = m.get(pid)!; x.set(s.team, Math.min(x.get(s.team) ?? Infinity, s.t)); }
  for (const [pid, list] of w.goalieGames) for (const s of list) { if (!m.has(pid)) m.set(pid, new Map()); const x = m.get(pid)!; x.set(s.team, Math.min(x.get(s.team) ?? Infinity, s.t)); }
  sinceCache.set(w, m);
  return m;
}

/* ------------------------------------------------------------------ team profiles */

export interface ProfileStat { label: string; value: number; rank: number; n: number; better: "high" | "low"; fmt?: "pct" | "int" | "dec" }
type Get = (g: RawGame, s: 0 | 1) => number | null;
const PROFILE: { key: string; label: string; better: "high" | "low"; fmt?: "pct" | "int" | "dec"; get?: Get; agg?: "pp" | "pk" | "fo" }[] = [
  { key: "gf", label: "Goals a game (60 min)", better: "high", get: (g, s) => reg(g)[s] },
  { key: "ga", label: "Goals against", better: "low", get: (g, s) => reg(g)[1 - s] },
  { key: "sf", label: "Shots on goal", better: "high", get: (g, s) => g.st[s][0] },
  { key: "sa", label: "Shots against", better: "low", get: (g, s) => g.st[1 - s][0] },
  { key: "pp", label: "Power play", better: "high", fmt: "pct", agg: "pp" },
  { key: "pk", label: "Penalty kill", better: "high", fmt: "pct", agg: "pk" },
  { key: "ppo", label: "Power plays a game", better: "high", get: (g, s) => g.st[s][5] },
  { key: "ppoA", label: "Times short-handed", better: "low", get: (g, s) => g.st[1 - s][5] },
  { key: "fo", label: "Faceoffs won", better: "high", fmt: "pct", agg: "fo" },
  { key: "hits", label: "Hits", better: "high", get: (g, s) => g.st[s][1] },
  { key: "blocks", label: "Blocked shots", better: "high", get: (g, s) => g.st[s][2] },
  { key: "pim", label: "Penalty minutes", better: "low", get: (g, s) => g.st[s][3] },
  { key: "give", label: "Giveaways", better: "low", get: (g, s) => g.st[s][8] },
  { key: "take", label: "Takeaways", better: "high", get: (g, s) => g.st[s][9] },
  { key: "p1f", label: "1st period goals", better: "high", get: (g, s) => g.p[0]?.[s] ?? 0 },
  { key: "p1a", label: "1st period against", better: "low", get: (g, s) => g.p[0]?.[1 - s] ?? 0 },
  { key: "p3f", label: "3rd period goals", better: "high", get: (g, s) => g.p[2]?.[s] ?? 0 },
  { key: "p3a", label: "3rd period against", better: "low", get: (g, s) => g.p[2]?.[1 - s] ?? 0 },
  { key: "ot", label: "Games to overtime", better: "high", fmt: "pct", get: (g) => (g.ot ? 1 : 0) },
  { key: "o55", label: "Over 5.5 (incl. OT)", better: "high", fmt: "pct", get: (g) => (g.s[0] + g.s[1] > 5.5 ? 1 : 0) },
  { key: "first", label: "Scored first", better: "high", fmt: "pct", get: (g, s) => (g.goals.length ? ((g.goals[0][2] === 1) === (s === 0) ? 1 : 0) : null) },
  { key: "en", label: "Empty-net goals", better: "high", get: (g, s) => g.goals.filter((x) => x[6] === 3 && (x[2] === 1) === (s === 0)).length },
];

export interface TeamProfile { team: number; games: number; stats: Record<string, ProfileStat>; home: Record<string, number>; away: Record<string, number>; tags: string[] }

const profCache = new WeakMap<NhlWorld, Map<number, TeamProfile>>();
export function profiles(w: NhlWorld): Map<number, TeamProfile> {
  const hit = profCache.get(w);
  if (hit) return hit;
  const raw: { team: number; games: number; v: Record<string, number>; home: Record<string, number>; away: Record<string, number> }[] = [];
  for (const [team, all] of w.byTeam) {
    const gs = all.filter((g) => !g.po);
    if (!gs.length) continue;
    const side = (g: RawGame) => (g.h === team ? 0 : 1) as 0 | 1;
    const mean = (list: RawGame[], get: Get) => { const xs = list.map((g) => get(g, side(g))).filter((x): x is number => x != null); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0; };
    const ratio = (num: (g: RawGame, s: 0 | 1) => number, den: (g: RawGame, s: 0 | 1) => number) => { const d = gs.reduce((s, g) => s + den(g, side(g)), 0); return d ? gs.reduce((s, g) => s + num(g, side(g)), 0) / d : 0; };
    const v: Record<string, number> = {};
    for (const p of PROFILE) {
      if (p.agg === "pp") v[p.key] = ratio((g, s) => g.st[s][4], (g, s) => g.st[s][5]);
      else if (p.agg === "pk") v[p.key] = 1 - ratio((g, s) => g.st[1 - s][4], (g, s) => g.st[1 - s][5]);
      else if (p.agg === "fo") v[p.key] = ratio((g, s) => g.st[s][6], (g, s) => g.st[s][7]);
      else v[p.key] = mean(gs, p.get!);
    }
    const venue = (home: boolean) => { const l = gs.filter((g) => (g.h === team) === home); return { gf: mean(l, (g, s) => reg(g)[s]), ga: mean(l, (g, s) => reg(g)[1 - s]), n: l.length }; };
    raw.push({ team, games: gs.length, v, home: venue(true), away: venue(false) });
  }
  const out = new Map<number, TeamProfile>();
  for (const r of raw) {
    const stats: Record<string, ProfileStat> = {};
    for (const p of PROFILE) {
      const rank = 1 + raw.filter((o) => o.v[p.key] > r.v[p.key]).length;
      stats[p.key] = { label: p.label, value: r.v[p.key], rank, n: raw.length, better: p.better, fmt: p.fmt };
    }
    const top = (k: string) => stats[k].rank <= 6, low = (k: string) => stats[k].rank > raw.length - 6;
    const tags = [
      top("gf") && "Scores a lot", low("gf") && "Struggles to score", low("ga") && "Tight defence", top("ga") && "Leaky defence",
      top("pp") && "Deadly power play", low("pp") && "Weak power play", top("pk") && "Strong penalty kill", low("pk") && "Weak penalty kill",
      top("sf") && "Shoots a lot", top("hits") && "Physical", top("blocks") && "Blocks shots", top("fo") && "Wins faceoffs", top("pim") && "Takes penalties",
      top("p3f") && "Strong 3rd periods", top("first") && "Starts fast",
    ].filter((x): x is string => !!x).slice(0, 5);
    out.set(r.team, { team: r.team, games: r.games, stats, home: r.home, away: r.away, tags });
  }
  profCache.set(w, out);
  return out;
}

/* ------------------------------------------------------------------ shot zones */

export type ZoneKey = "crease" | "slot" | "high" | "circL" | "circR" | "lowL" | "lowR" | "point" | "long";
/** Zones in rink feet, attacking the net at x = 89 (y across, -42.5 to 42.5). */
export const ZONES: { key: ZoneKey; label: string }[] = [
  { key: "crease", label: "Crease" }, { key: "slot", label: "Low slot" }, { key: "high", label: "High slot" },
  { key: "circL", label: "Left circle" }, { key: "circR", label: "Right circle" },
  { key: "lowL", label: "Left boards, low" }, { key: "lowR", label: "Right boards, low" },
  { key: "point", label: "Point" }, { key: "long", label: "Outside the zone" },
];
export function zoneOf(x: number, y: number): ZoneKey {
  if (x < 25) return "long";
  if (x < 54) return "point";
  const ay = Math.abs(y);
  if (x >= 80 && ay <= 6) return "crease";
  if (ay <= 9) return x >= 69 ? "slot" : "high";
  if (ay <= 22) return y > 0 ? "circL" : "circR";
  return y > 0 ? "lowL" : "lowR";
}
export interface ZoneRow { shots: number; goals: number; rank: number; n: number }
export interface ShotProfile { games: number; zones: Record<ZoneKey, ZoneRow>; total: ZoneRow; shots: RawShot[] }

/** Shots on goal (goals included) each team took or faced, per game by zone, ranked in the league (1 = most). */
/** `pos` keeps only shots by skaters at that position (C, W or D). */
export function shotProfiles(w: NhlWorld, data: RawNhlShots, against: boolean, attempts = false, pos?: PosKey): Map<number, ShotProfile> {
  const only = pos === "C" || pos === "W" || pos === "D" ? pos : null;
  const out = new Map<number, ShotProfile>();
  for (const [team, all] of w.byTeam) {
    const gs = all.filter((g) => !g.po && data.shots[g.id]);
    if (gs.length < 3) continue;
    const zones = Object.fromEntries(ZONES.map((z) => [z.key, { shots: 0, goals: 0, rank: 0, n: 0 }])) as Record<ZoneKey, ZoneRow>;
    const total = { shots: 0, goals: 0, rank: 0, n: 0 };
    const list: RawShot[] = [];
    for (const g of gs) {
      const home = g.h === team;
      for (const s of data.shots[g.id]) {
        if (!attempts && s[2] > 1) continue;
        if (only) { const sp = w.players.get(s[3])?.pos; if (!sp || posKey(sp) !== only) continue; }
        const mine = (s[4] === 1) === home;
        if (mine === against) continue;
        const z = zones[zoneOf(s[0], s[1])];
        z.shots++; total.shots++;
        if (s[2] === 0) { z.goals++; total.goals++; }
        list.push(s);
      }
    }
    for (const z of Object.values(zones)) { z.shots /= gs.length; z.goals /= gs.length; }
    total.shots /= gs.length; total.goals /= gs.length;
    out.set(team, { games: gs.length, zones, total, shots: list });
  }
  const n = out.size;
  for (const z of ZONES) {
    const sorted = [...out.values()].sort((a, b) => b.zones[z.key].shots - a.zones[z.key].shots);
    sorted.forEach((p, i) => { p.zones[z.key].rank = i + 1; p.zones[z.key].n = n; });
  }
  const sorted = [...out.values()].sort((a, b) => b.total.shots - a.total.shots);
  sorted.forEach((p, i) => { p.total.rank = i + 1; p.total.n = n; });
  return out;
}

/* ------------------------------------------------------------------ stat web */

const NHL_WEB: Record<string, string[]> = {
  C: ["goals", "assists", "points", "sog", "ppp", "fow", "hits"],
  W: ["goals", "assists", "points", "sog", "ppp", "hits", "blocks"],
  D: ["points", "assists", "sog", "blocks", "hits", "ppp"],
  G: ["saves", "ga", "so"],
};

/**
 * His numbers as percentiles among regulars at his position (10+ games), and what tonight's opponent
 * allows to the position as percentiles of all teams (100 = gives up the most).
 */
export function nhlStatWeb(w: NhlWorld, pid: number, pos: PosKey, opp: number | null): StatWebData | null {
  const keys = NHL_WEB[pos];
  if (!keys) return null;
  const goalie = pos === "G";
  // Per player: games and per-stat sums.
  const sums = new Map<number, { n: number; toi: number; s: Record<string, number> }>();
  if (goalie) {
    for (const [id, list] of w.goalieGames) {
      const gs = list.filter((x) => x.started);
      sums.set(id, { n: gs.length, toi: 60, s: { saves: gs.reduce((a, x) => a + x.saves, 0), ga: gs.reduce((a, x) => a + x.ga, 0), so: gs.filter((x) => x.ga === 0 && x.toi >= 58).length } });
    }
  } else {
    for (const [id, list] of w.skates) {
      const gs = list.filter((x) => posKey(x.pos) === pos);
      if (!gs.length) continue;
      const s: Record<string, number> = {};
      for (const k of keys) s[k] = gs.reduce((a, x) => a + ((x as unknown as Record<string, number>)[k] ?? 0), 0);
      sums.set(id, { n: gs.length, toi: gs.reduce((a, x) => a + x.toi, 0) / gs.length, s });
    }
  }
  const me = sums.get(pid);
  if (!me?.n) return null;
  const minToi = goalie ? 0 : pos === "D" ? 14 : 10;
  const pool = [...sums.entries()].filter(([id, p]) => id === pid || (p.n >= 10 && p.toi >= minToi));
  const dvp = dvpTable(w, pos);
  const mine = opp != null ? dvp.find((r) => r.team === opp) : undefined;
  const pct = (x: number, vals: number[]) => (vals.length > 1 ? (vals.filter((v) => v < x).length / (vals.length - 1)) * 100 : 50);
  const axes: WebAxis[] = keys.map((k) => {
    const v = me.s[k] / me.n;
    const vals = pool.map(([, p]) => p.s[k] / p.n);
    const cell = mine?.stats[k];
    const label = k === "ga" ? "Goals against" : k === "so" ? "Shutouts" : DVP_STATS.find((s) => s.key === k)?.label ?? k;
    return {
      key: k, label, player: v, playerPct: pct(v, vals), playerRank: vals.filter((x) => x > v).length + 1,
      ...(cell ? { def: cell.allowed, defRank: cell.rank, defPct: ((cell.rank - 1) / Math.max(1, dvp.length - 1)) * 100 } : {}),
    };
  });
  return { pos, axes, pool: pool.length, teams: dvp.length };
}
