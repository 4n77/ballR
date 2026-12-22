import { ordinal } from "@/lib/format";
import type { App, RawMatch } from "./types";
import type { SoccerWorld } from "./world";

/** Player research for soccer: defence vs position, match context, and game filters. */

export type Pos = "G" | "D" | "M" | "F";
export const POSITIONS: { key: Pos | "T"; label: string; plural: string }[] = [
  { key: "F", label: "Forwards", plural: "forwards" },
  { key: "M", label: "Midfielders", plural: "midfielders" },
  { key: "D", label: "Defenders", plural: "defenders" },
  { key: "G", label: "Goalkeepers", plural: "goalkeepers" },
  { key: "T", label: "Team", plural: "teams" },
];

/** Stats a team allows to opposing players of one position, per match. */
export const DVP_STATS: { key: string; label: string; pos?: Pos[] }[] = [
  { key: "goals", label: "G" },
  { key: "assists", label: "A" },
  { key: "xg", label: "xG" },
  { key: "shots", label: "SH" },
  { key: "sot", label: "SOT" },
  { key: "fouled", label: "FLD" },
  { key: "fouls", label: "FLS" },
  { key: "tackles", label: "TKL" },
  { key: "yellow", label: "YC" },
  { key: "saves", label: "SV", pos: ["G"] },
];

/** What a team allows as a side, per match: from each match's team stats. */
export const TEAM_STATS: { key: string; label: string; value: (m: RawMatch, opp: boolean, home: boolean) => number | null }[] = [
  { key: "goals", label: "GA", value: (m, _o, home) => (home ? m.s[1] : m.s[0]) },
  { key: "xg", label: "xGA", value: (m, _o, home) => side(m, !home)?.[6] ?? null },
  { key: "shots", label: "SH", value: (m, _o, home) => side(m, !home)?.[3] ?? null },
  { key: "sot", label: "SOT", value: (m, _o, home) => side(m, !home)?.[4] ?? null },
  { key: "corners", label: "CRN", value: (m, _o, home) => side(m, !home)?.[0] ?? null },
  { key: "yellow", label: "YC", value: (m, _o, home) => side(m, !home)?.[1] ?? null },
  { key: "fouls", label: "FLS", value: (m, _o, home) => side(m, !home)?.[5] ?? null },
  { key: "pens", label: "PEN", value: (m, _o, home) => (home ? m.pens[1] : m.pens[0]) },
];

const side = (m: RawMatch, home: boolean) => (home ? m.sh : m.sa);

/** Domestic leagues by time zone, for day and night kick-offs. */
const LEAGUE_TZ: Record<number, string> = {
  1: "Europe/London", 12: "Europe/London", 13: "Europe/London", 3: "Europe/Madrid", 4: "Europe/Rome",
  5: "Europe/Berlin", 6: "Europe/Paris", 10: "Europe/Amsterdam", 2: "Europe/Lisbon", 104: "Australia/Sydney", 18: "America/New_York",
};
export const EUROPE = new Set([7, 8]);

/* ------------------------------------------------------------------ indexes, worked out once per data load */

interface Index {
  /** match -> team -> appearances */
  byMatch: Map<number, Map<number, { pid: number; a: App }[]>>;
  /** Each team's domestic league, where one is covered. */
  home: Map<number, number>;
  /** team -> match -> days since that team's previous match */
  rest: Map<number, Map<number, number | null>>;
  /** player -> team -> first appearance time */
  since: Map<number, Map<number, number>>;
}

const idx = new WeakMap<SoccerWorld, Index>();
export function index(w: SoccerWorld): Index {
  let x = idx.get(w);
  if (x) return x;
  const byMatch: Index["byMatch"] = new Map();
  const since: Index["since"] = new Map();
  for (const [pid, list] of w.apps) {
    for (const a of list) {
      let m = byMatch.get(a.match);
      if (!m) byMatch.set(a.match, (m = new Map()));
      let t = m.get(a.team);
      if (!t) m.set(a.team, (t = []));
      t.push({ pid, a });
      let s = since.get(pid);
      if (!s) since.set(pid, (s = new Map()));
      s.set(a.team, Math.min(s.get(a.team) ?? Infinity, a.t));
    }
  }
  const home = new Map<number, number>();
  const rest: Index["rest"] = new Map();
  for (const [team, ms] of w.byTeam) {
    const dom = ms.find((m) => !EUROPE.has(m.l));
    if (dom) home.set(team, dom.l);
    const r = new Map<number, number | null>();
    // byTeam is newest first: the previous match is the next one in the list.
    ms.forEach((m, i) => r.set(m.id, ms[i + 1] ? Math.floor((m.t - ms[i + 1].t) / 86400) : null));
    rest.set(team, r);
  }
  x = { byMatch, home, rest, since };
  idx.set(w, x);
  return x;
}

/** Local kick-off hour at the home ground, from the home side's domestic league. */
export function localHour(w: SoccerWorld, m: { t: number; l: number; h: number }) {
  const lg = EUROPE.has(m.l) ? index(w).home.get(m.h) : m.l;
  const tz = LEAGUE_TZ[lg ?? -1] ?? "Europe/Paris";
  const h = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: tz }).format(new Date(m.t * 1000));
  return Number(h) % 24;
}

/* ------------------------------------------------------------------ defence vs position */

export interface DvpCell { allowed: number; rank: number; vsLeague: number }
export interface DvpRow { team: number; games: number; stats: Record<string, DvpCell> }

const dvpCache = new WeakMap<SoccerWorld, Map<string, DvpRow[]>>();

/**
 * Per match, what each team allows to opposing players of one position (or as a side, "T"),
 * in one competition or all of them. Rank 1 allows the least.
 */
export function dvpTable(w: SoccerWorld, league: number | null, pos: Pos | "T", last: number | null = null): DvpRow[] {
  let c = dvpCache.get(w);
  if (!c) dvpCache.set(w, (c = new Map()));
  const key = `${league}|${pos}|${last}`;
  const hit = c.get(key);
  if (hit) return hit;
  const { byMatch } = index(w);
  const keys = pos === "T" ? TEAM_STATS.map((s) => s.key) : DVP_STATS.map((s) => s.key);
  const rows: { team: number; games: number; sums: Record<string, number>; n: Record<string, number> }[] = [];
  for (const [team, all] of w.byTeam) {
    let ms = league == null ? all : all.filter((m) => m.l === league);
    if (last) ms = ms.slice(0, last);
    const sums: Record<string, number> = {}, n: Record<string, number> = {};
    let games = 0;
    for (const m of ms) {
      const home = m.h === team;
      if (pos === "T") {
        games++;
        for (const s of TEAM_STATS) {
          const v = s.value(m, true, home);
          if (v == null) continue;
          sums[s.key] = (sums[s.key] ?? 0) + v;
          n[s.key] = (n[s.key] ?? 0) + 1;
        }
        continue;
      }
      const opp = byMatch.get(m.id)?.get(home ? m.a : m.h);
      if (!opp?.length) continue;
      games++;
      for (const k of keys) {
        let v = 0;
        for (const { pid, a } of opp) if (w.players.get(pid)?.pos === pos) v += a.stats[k as keyof App["stats"]] ?? 0;
        sums[k] = (sums[k] ?? 0) + v;
        n[k] = (n[k] ?? 0) + 1;
      }
    }
    if (games >= 3) rows.push({ team, games, sums, n });
  }
  const out: DvpRow[] = rows.map((r) => ({ team: r.team, games: r.games, stats: {} }));
  for (const k of keys) {
    const vals = rows.map((r) => (r.n[k] ? r.sums[k] / r.n[k] : 0));
    const lg = vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
    const order = vals.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
    order.forEach(([v, i], r) => { out[i].stats[k] = { allowed: v, rank: r + 1, vsLeague: lg ? v / lg - 1 : 0 }; });
  }
  c.set(key, out);
  return out;
}

/** Tough, middle or soft, by thirds of the table. */
export type Tier = "tough" | "middle" | "soft";
export const tierOf = (rank: number, n: number): Tier => (rank <= n / 3 ? "tough" : rank > (2 * n) / 3 ? "soft" : "middle");
export const rankWords = (rank: number, n: number) => (rank <= n / 2 ? `${ordinal(rank)} toughest of ${n}` : `${ordinal(n + 1 - rank)} softest of ${n}`);

/* ------------------------------------------------------------------ one player's games, in context */

export interface Game extends App {
  league: number;
  gf: number;
  gaa: number;
  result: "W" | "D" | "L";
  rest: number | null;
  hour: number;
  /** Teammates who played in this match. */
  mates: Set<number>;
}

export function playerGames(w: SoccerWorld, pid: number): Game[] {
  const { byMatch, rest } = index(w);
  return (w.apps.get(pid) ?? []).map((a) => {
    const m = w.match.get(a.match)!;
    const gf = a.home ? m.s[0] : m.s[1];
    const gaa = a.home ? m.s[1] : m.s[0];
    return {
      ...a, league: m.l, gf, gaa, result: gf > gaa ? "W" : gf < gaa ? "L" : "D",
      rest: rest.get(a.team)?.get(a.match) ?? null,
      hour: localHour(w, m),
      mates: new Set((byMatch.get(a.match)?.get(a.team) ?? []).map((x) => x.pid).filter((x) => x !== pid)),
    };
  });
}

export type Range = "l5" | "l10" | "l20" | "szn";
export const RANGES: { value: Range; label: string; n: number }[] = [
  { value: "l5", label: "L5", n: 5 }, { value: "l10", label: "L10", n: 10 }, { value: "l20", label: "L20", n: 20 }, { value: "szn", label: "Season", n: Infinity },
];
export type RestKey = "short" | "mid" | "long";
export const REST: { value: RestKey; label: string; test: (d: number) => boolean }[] = [
  { value: "short", label: "2-3 days", test: (d) => d <= 3 },
  { value: "mid", label: "4-5 days", test: (d) => d >= 4 && d <= 5 },
  { value: "long", label: "6+ days", test: (d) => d >= 6 },
];
/** Kick-off at 5pm local or later counts as night. */
export const NIGHT_FROM = 17;

export interface Filter {
  range: Range;
  location: "home" | "away" | null;
  /** Home ground: only games played there. */
  ground: number | null;
  opp: number | null;
  tiers: Tier[];
  rest: RestKey[];
  ko: "day" | "night" | null;
  comp: "league" | "europe" | null;
  result: "W" | "D" | "L" | null;
  role: "start" | "sub" | null;
  minMin: number | null;
  with: number[];
  without: number[];
}

export const EMPTY: Filter = {
  range: "szn", location: null, ground: null, opp: null, tiers: [], rest: [], ko: null, comp: null, result: null, role: null, minMin: null, with: [], without: [],
};

export interface FilterCtx {
  /** Rank of an opponent for the stat on screen, and the table size. */
  oppRank: (team: number, league: number) => { rank: number; n: number } | null;
  /** When a teammate joined the club, to tell "without him" from "before he arrived". */
  since: (pid: number) => number;
}

/** Games in the range and those that pass every other filter. Newest first. */
export function applyFilter(games: Game[], f: Filter, ctx: FilterCtx, range = f.range) {
  const pool = games.slice(0, RANGES.find((r) => r.value === range)!.n);
  const out = pool.filter((g) => {
    if (f.location && (f.location === "home") !== g.home) return false;
    if (f.ground != null && (g.home ? g.team : g.opp) !== f.ground) return false;
    if (f.opp != null && g.opp !== f.opp) return false;
    if (f.comp && (f.comp === "europe") !== EUROPE.has(g.league)) return false;
    if (f.result && g.result !== f.result) return false;
    if (f.role && (f.role === "start") !== g.started) return false;
    if (f.minMin != null && g.min < f.minMin) return false;
    if (f.ko && (f.ko === "night") !== g.hour >= NIGHT_FROM) return false;
    if (f.rest.length && (g.rest == null || !f.rest.some((k) => REST.find((r) => r.value === k)!.test(g.rest!)))) return false;
    if (f.tiers.length) {
      const r = ctx.oppRank(g.opp, g.league);
      if (!r || !f.tiers.includes(tierOf(r.rank, r.n))) return false;
    }
    for (const id of f.with) if (!g.mates.has(id)) return false;
    for (const id of f.without) if (g.mates.has(id) || g.t < ctx.since(id)) return false;
    return true;
  });
  return { pool, games: out };
}

export function activeCount(f: Filter) {
  return [f.location, f.ground, f.opp, f.ko, f.comp, f.result, f.role, f.minMin].filter((x) => x != null).length
    + (f.tiers.length ? 1 : 0) + (f.rest.length ? 1 : 0) + f.with.length + f.without.length;
}

export interface Summary { n: number; hits: number; avg: number; median: number; streak: { side: "over" | "under"; count: number } | null }
export function summarise(values: number[], line: number): Summary {
  const n = values.length;
  const hits = values.filter((v) => v > line).length;
  const sorted = values.slice().sort((a, b) => a - b);
  const median = n ? (n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2) : 0;
  let streak: Summary["streak"] = null;
  if (n) {
    const s = values[0] > line ? "over" : "under";
    let c = 0;
    while (c < n && (values[c] > line ? "over" : "under") === s) c++;
    streak = { side: s, count: c };
  }
  return { n, hits, avg: n ? values.reduce((a, b) => a + b, 0) / n : 0, median, streak };
}
