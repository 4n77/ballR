import type { StatWebData, WebAxis } from "@/data/types";
import { avgOf, inBand, minsOk, type Band, type MinRange } from "@/stats/bands";
import { ordinal } from "@/lib/format";
import type { App, RawMatch, RawShots, Shot } from "./types";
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
  { key: "obsot", label: "OB SOT" },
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
  39: "Europe/London", 40: "Europe/London",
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
/** `each`: per opposing player of the position who played 30+ minutes, not the position's combined total. */
export function dvpTable(w: SoccerWorld, league: number | null, pos: Pos | "T", last: number | null = null, each = false): DvpRow[] {
  let c = dvpCache.get(w);
  if (!c) dvpCache.set(w, (c = new Map()));
  const key = `${league}|${pos}|${last}|${each}`;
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
      const role = opp.filter(({ pid, a }) => w.players.get(pid)?.pos === pos && a.min >= 30).length;
      if (each && !role) continue;
      for (const k of keys) {
        let v = 0;
        for (const { pid, a } of opp) if (w.players.get(pid)?.pos === pos) v += a.stats[k as keyof App["stats"]] ?? 0;
        if (!Number.isFinite(v)) continue; // no shot map for this match
        sums[k] = (sums[k] ?? 0) + v;
        n[k] = (n[k] ?? 0) + (each ? role : 1);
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
  opps: number[];
  band: Band | null;
  mins: MinRange | null;
}

export const EMPTY: Filter = {
  range: "szn", location: null, ground: null, opp: null, tiers: [], rest: [], ko: null, comp: null, result: null, role: null, minMin: null, with: [], without: [], opps: [], band: null, mins: null,
};

export interface FilterCtx {
  /** Rank of an opponent for the stat on screen, and the table size. */
  oppRank: (team: number, league: number) => { rank: number; n: number } | null;
  /** League table place in that competition. */
  tableRank: (team: number, league: number) => { rank: number; n: number } | null;
  /** When a teammate joined the club, to tell "without him" from "before he arrived". */
  since: (pid: number) => number;
}

/** Games in the range and those that pass every other filter. Newest first. */
export function applyFilter(games: Game[], f: Filter, ctx: FilterCtx, range = f.range) {
  const pool = games.slice(0, RANGES.find((r) => r.value === range)!.n);
  const avg = f.mins?.unit === "pct" ? avgOf(games.map((g) => g.min)) : 0;
  const out = pool.filter((g) => {
    if (f.opps.length && !f.opps.includes(g.opp)) return false;
    if (f.band && !inBand(f.band.by === "dvp" ? ctx.oppRank(g.opp, g.league) : ctx.tableRank(g.opp, g.league), f.band)) return false;
    if (f.mins && !minsOk(g.min, avg, f.mins)) return false;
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

/* ------------------------------------------------------------------ team profiles, ranked within a league */

/** Style columns written by the pipeline, per side. */
export const STYLE = { poss: 0, passes: 1, acc: 2, crosses: 3, long: 4, big: 5, inBox: 6, outBox: 7, touches: 8, tackles: 9, ints: 10, clear: 11, dribbles: 12, aerial: 13, f3: 14, xgot: 15 } as const;

export interface ProfileStat { key: string; label: string; value: number; rank: number; n: number; better: "high" | "low"; fmt?: "pct" | "int" | "dec" }
export interface TeamProfile {
  team: number;
  games: number;
  /** Per-game numbers and rates, each ranked in the league (1 = most). */
  stats: Record<string, ProfileStat>;
  /** Venue-only versions of the main ones. */
  home: Record<string, number>;
  away: Record<string, number>;
  style: boolean;
  tags: string[];
}

const DEFS: { key: string; label: string; better: "high" | "low"; fmt?: "pct" | "int" | "dec"; get: (m: RawMatch, home: boolean) => number | null }[] = [
  { key: "gf", label: "Goals scored", better: "high", get: (m, h) => (h ? m.s[0] : m.s[1]) },
  { key: "ga", label: "Goals conceded", better: "low", get: (m, h) => (h ? m.s[1] : m.s[0]) },
  { key: "xgf", label: "xG for", better: "high", get: (m, h) => side(m, h)?.[6] ?? null },
  { key: "xga", label: "xG against", better: "low", get: (m, h) => side(m, !h)?.[6] ?? null },
  { key: "shf", label: "Shots", better: "high", get: (m, h) => side(m, h)?.[3] ?? null },
  { key: "sha", label: "Shots faced", better: "low", get: (m, h) => side(m, !h)?.[3] ?? null },
  { key: "sotf", label: "On target", better: "high", get: (m, h) => side(m, h)?.[4] ?? null },
  { key: "sota", label: "On target faced", better: "low", get: (m, h) => side(m, !h)?.[4] ?? null },
  { key: "cf", label: "Corners won", better: "high", get: (m, h) => side(m, h)?.[0] ?? null },
  { key: "ca", label: "Corners conceded", better: "low", get: (m, h) => side(m, !h)?.[0] ?? null },
  { key: "yf", label: "Yellow cards", better: "low", get: (m, h) => side(m, h)?.[1] ?? null },
  { key: "fouls", label: "Fouls", better: "low", get: (m, h) => side(m, h)?.[5] ?? null },
  { key: "cs", label: "Clean sheets", better: "high", fmt: "pct", get: (m, h) => ((h ? m.s[1] : m.s[0]) === 0 ? 1 : 0) },
  { key: "fts", label: "Failed to score", better: "low", fmt: "pct", get: (m, h) => ((h ? m.s[0] : m.s[1]) === 0 ? 1 : 0) },
  { key: "o25", label: "Over 2.5 goals", better: "high", fmt: "pct", get: (m) => (m.s[0] + m.s[1] > 2.5 ? 1 : 0) },
  { key: "btts", label: "Both teams scored", better: "high", fmt: "pct", get: (m) => (m.s[0] > 0 && m.s[1] > 0 ? 1 : 0) },
  { key: "g1h", label: "Conceded first half", better: "low", get: (m, h) => (m.s1[0] == null ? null : (h ? m.s1[1] : m.s1[0])) },
  // Style, from the richer match stats.
  { key: "poss", label: "Possession", better: "high", fmt: "pct", get: (m, h) => st(m, h, STYLE.poss, 100) },
  { key: "passes", label: "Passes", better: "high", fmt: "int", get: (m, h) => st(m, h, STYLE.passes) },
  { key: "passPct", label: "Pass accuracy", better: "high", fmt: "pct", get: (m, h) => { const s = m.st?.[h ? 0 : 1]; return s && s[1] ? s[2] / s[1] : null; } },
  { key: "long", label: "Long balls", better: "high", get: (m, h) => st(m, h, STYLE.long) },
  { key: "crosses", label: "Crosses", better: "high", get: (m, h) => st(m, h, STYLE.crosses) },
  { key: "big", label: "Big chances", better: "high", get: (m, h) => st(m, h, STYLE.big) },
  { key: "bigA", label: "Big chances allowed", better: "low", get: (m, h) => st(m, !h, STYLE.big) },
  { key: "boxShare", label: "Shots from inside the box", better: "high", fmt: "pct", get: (m, h) => { const s = m.st?.[h ? 0 : 1]; return s && s[6] + s[7] ? s[6] / (s[6] + s[7]) : null; } },
  { key: "touches", label: "Touches in the box", better: "high", get: (m, h) => st(m, h, STYLE.touches) },
  { key: "f3", label: "Final third entries", better: "high", get: (m, h) => st(m, h, STYLE.f3) },
  { key: "def", label: "Tackles + interceptions", better: "high", get: (m, h) => { const s = m.st?.[h ? 0 : 1]; return s ? s[9] + s[10] : null; } },
  { key: "dribbles", label: "Dribbles tried", better: "high", get: (m, h) => st(m, h, STYLE.dribbles) },
  { key: "aerial", label: "Aerial duels won", better: "high", fmt: "pct", get: (m, h) => st(m, h, STYLE.aerial, 100) },
];
function st(m: RawMatch, home: boolean, i: number, div = 1) {
  const s = m.st?.[home ? 0 : 1];
  return s ? s[i] / div : null;
}

const profCache = new WeakMap<SoccerWorld, Map<number, Map<number, TeamProfile>>>();
/** Every team in a competition with per-game numbers from that competition, ranked 1 (most) to n. */
export function leagueProfiles(w: SoccerWorld, league: number): Map<number, TeamProfile> {
  let c = profCache.get(w);
  if (!c) profCache.set(w, (c = new Map()));
  const hit = c.get(league);
  if (hit) return hit;
  const raw: { team: number; games: number; v: Record<string, number | null>; home: Record<string, number>; away: Record<string, number>; style: boolean }[] = [];
  for (const [team, all] of w.byTeam) {
    const ms = all.filter((m) => m.l === league);
    if (ms.length < 3) continue;
    const mean = (list: RawMatch[], d: (typeof DEFS)[number]) => {
      const xs = list.map((m) => d.get(m, m.h === team)).filter((x): x is number => x != null);
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    };
    const v: Record<string, number | null> = {};
    const home: Record<string, number> = {}, away: Record<string, number> = {};
    for (const d of DEFS) {
      v[d.key] = mean(ms, d);
      const hm = mean(ms.filter((m) => m.h === team), d), am = mean(ms.filter((m) => m.a === team), d);
      if (hm != null) home[d.key] = hm;
      if (am != null) away[d.key] = am;
    }
    raw.push({ team, games: ms.length, v, home, away, style: ms.some((m) => m.st) });
  }
  const out = new Map<number, TeamProfile>();
  for (const r of raw) out.set(r.team, { team: r.team, games: r.games, stats: {}, home: r.home, away: r.away, style: r.style, tags: [] });
  for (const d of DEFS) {
    const have = raw.filter((r) => r.v[d.key] != null).sort((a, b) => b.v[d.key]! - a.v[d.key]!);
    have.forEach((r, i) => { out.get(r.team)!.stats[d.key] = { key: d.key, label: d.label, value: r.v[d.key]!, rank: i + 1, n: have.length, better: d.better, fmt: d.fmt }; });
  }
  for (const p of out.values()) p.tags = styleTags(p);
  c.set(league, out);
  return out;
}

/** Plain labels for how a team plays, from where it ranks in its league. Top or bottom quarter only. */
function styleTags(p: TeamProfile): string[] {
  const s = p.stats;
  const top = (k: string) => s[k] && s[k].rank <= Math.ceil(s[k].n / 4);
  const bottom = (k: string) => s[k] && s[k].rank > s[k].n - Math.ceil(s[k].n / 4);
  const tags: string[] = [];
  if (top("poss") && top("passes")) tags.push("Keeps the ball");
  if (bottom("poss") && top("long")) tags.push("Direct, long balls");
  else if (bottom("poss")) tags.push("Happy without the ball");
  if (top("crosses")) tags.push("Crosses a lot");
  if (top("boxShare")) tags.push("Shoots from close in");
  if (bottom("boxShare") && s.boxShare) tags.push("Shoots from distance");
  if (top("def")) tags.push("Presses and wins it back");
  if (top("dribbles")) tags.push("Takes players on");
  if (top("aerial")) tags.push("Strong in the air");
  if (bottom("ga")) tags.push("Tight at the back");
  if (top("ga")) tags.push("Leaky defence");
  if (top("gf")) tags.push("Scores freely");
  if (top("cf")) tags.push("Wins lots of corners");
  if (top("yf")) tags.push("Picks up cards");
  return tags.slice(0, 6);
}

/* ------------------------------------------------------------------ shot zones */

export type ZoneKey = "six" | "boxC" | "boxL" | "boxR" | "edge" | "wideL" | "wideR" | "long";
/** Zones on a half pitch, x metres-as-percent from the goal line (0-50), y across (0-100). */
export const ZONES: { key: ZoneKey; label: string; x: [number, number]; y: [number, number] }[] = [
  { key: "six", label: "Six-yard box", x: [0, 5.2], y: [36.8, 63.2] },
  { key: "boxC", label: "Middle of the box", x: [5.2, 15.7], y: [36.8, 63.2] },
  { key: "boxL", label: "Box, left side", x: [0, 15.7], y: [20.4, 36.8] },
  { key: "boxR", label: "Box, right side", x: [0, 15.7], y: [63.2, 79.6] },
  { key: "edge", label: "Edge of the box", x: [15.7, 25], y: [20.4, 79.6] },
  { key: "wideL", label: "Wide left", x: [0, 25], y: [0, 20.4] },
  { key: "wideR", label: "Wide right", x: [0, 25], y: [79.6, 100] },
  { key: "long", label: "Long range", x: [25, 100], y: [0, 100] },
];
export function zoneOf(x: number, y: number): ZoneKey {
  for (const z of ZONES) if (x >= z.x[0] && x < z.x[1] && y >= z.y[0] && y <= z.y[1]) return z.key;
  return x >= 25 ? "long" : y < 50 ? "wideL" : "wideR";
}

export interface ZoneRow { shots: number; xg: number; goals: number; rank: number; n: number }
export interface ShotProfile { games: number; zones: Record<ZoneKey, ZoneRow>; total: ZoneRow; shots: Shot[] }

/**
 * Shots each team took (for) or faced (against) in one competition, per game by zone, ranked in
 * that league. Rank 1 takes or allows the most.
 */
export function shotProfiles(w: SoccerWorld, shots: RawShots, league: number, against: boolean): Map<number, ShotProfile> {
  const out = new Map<number, ShotProfile>();
  for (const [team, all] of w.byTeam) {
    const ms = all.filter((m) => m.l === league && shots.shots[m.id]);
    if (ms.length < 3) continue;
    const zones = Object.fromEntries(ZONES.map((z) => [z.key, { shots: 0, xg: 0, goals: 0, rank: 0, n: 0 }])) as Record<ZoneKey, ZoneRow>;
    const total = { shots: 0, xg: 0, goals: 0, rank: 0, n: 0 };
    const list: Shot[] = [];
    for (const m of ms) {
      const homeSide = m.h === team ? 1 : 0;
      for (const s of shots.shots[m.id]) {
        const mine = s[3] === homeSide;
        if (mine === against) continue;
        if (s[5] === 3) continue; // penalties tell you little about shape
        const z = zones[zoneOf(s[0], s[1])];
        z.shots++; z.xg += s[2] / 100; z.goals += s[4] === 0 ? 1 : 0;
        total.shots++; total.xg += s[2] / 100; total.goals += s[4] === 0 ? 1 : 0;
        list.push(s);
      }
    }
    for (const z of Object.values(zones)) { z.shots /= ms.length; z.xg /= ms.length; z.goals /= ms.length; }
    total.shots /= ms.length; total.xg /= ms.length; total.goals /= ms.length;
    out.set(team, { games: ms.length, zones, total, shots: list });
  }
  const rank = (get: (p: ShotProfile) => ZoneRow) => {
    const all = [...out.values()].sort((a, b) => get(b).shots - get(a).shots);
    all.forEach((p, i) => { get(p).rank = i + 1; get(p).n = all.length; });
  };
  for (const z of ZONES) rank((p) => p.zones[z.key]);
  rank((p) => p.total);
  return out;
}

/* ------------------------------------------------------------------ market hit rates in each side's season */

/** How often an outcome happened in a team's matches this season: [hits, games]. Null where history says nothing. */
export function marketHistory(w: SoccerWorld, team: number, isHome: boolean, market: string, key: string, line?: number): [number, number] | null {
  const ms = w.byTeam.get(team) ?? [];
  const test = (m: RawMatch): boolean | null => {
    const h = m.h === team;
    const gf = h ? m.s[0] : m.s[1], ga = h ? m.s[1] : m.s[0];
    const tot = m.s[0] + m.s[1];
    const ov = (v: number | null | undefined) => (v == null || line == null ? null : key.startsWith("over") ? v > line : v < line);
    const sum = (i: number) => (m.sh && m.sa ? m.sh[i] + m.sa[i] : null);
    const mine = (i: number) => (h ? m.sh : m.sa)?.[i] ?? null;
    switch (market) {
      case "1x2": return key === "DRAW" ? gf === ga : key === (isHome ? "HOME" : "AWAY") ? gf > ga : gf < ga;
      case "goals": return ov(tot);
      case "btts": return key === "yes" ? m.s[0] > 0 && m.s[1] > 0 : !(m.s[0] > 0 && m.s[1] > 0);
      case "tth": case "tta": return ov(gf);
      case "1hgoals": return m.s1[0] == null ? null : ov(m.s1[0] + (m.s1[1] ?? 0));
      case "2hgoals": return m.s1[0] == null ? null : ov(tot - m.s1[0] - (m.s1[1] ?? 0));
      case "corners": return ov(sum(0));
      case "corh": case "cora": return ov(mine(0));
      case "cards": return ov(sum(1));
      case "cardh": case "carda": return ov(mine(1));
      case "red": return sum(2) == null ? null : key === "yes" ? sum(2)! > 0 : sum(2) === 0;
      case "pen": return key === "yes" ? m.pens[0] + m.pens[1] > 0 : m.pens[0] + m.pens[1] === 0;
      case "cs": return ga === 0;
      default: return null;
    }
  };
  let hits = 0, n = 0;
  for (const m of ms) { const r = test(m); if (r == null) continue; n++; if (r) hits++; }
  return n ? [hits, n] : null;
}

/* ------------------------------------------------------------------ stat web */

const SOCCER_WEB: Record<string, [string, string][]> = {
  F: [["goals", "Goals"], ["xg", "xG"], ["shots", "Shots"], ["sot", "On target"], ["assists", "Assists"], ["fouled", "Fouls won"]],
  M: [["assists", "Assists"], ["shots", "Shots"], ["sot", "On target"], ["tackles", "Tackles"], ["fouled", "Fouls won"], ["fouls", "Fouls"]],
  D: [["tackles", "Tackles"], ["fouls", "Fouls"], ["yellow", "Cards"], ["shots", "Shots"], ["fouled", "Fouls won"], ["assists", "Assists"]],
};

/**
 * Per 90 against regulars at his position in the competition (450+ minutes there), and per match what the
 * opponent gives up to the position in it (percentile of its teams, 100 = gives up the most).
 */
export function soccerStatWeb(w: SoccerWorld, pid: number, pos: Pos, league: number, opp: number | null): StatWebData | null {
  const keys = SOCCER_WEB[pos];
  if (!keys) return null;
  const sums = new Map<number, { min: number; s: Record<string, number> }>();
  for (const [id, apps] of w.apps) {
    if (w.players.get(id)?.pos !== pos) continue;
    const r = { min: 0, s: {} as Record<string, number> };
    for (const a of apps) {
      if (w.match.get(a.match)?.l !== league) continue;
      r.min += a.min;
      for (const [k] of keys) r.s[k] = (r.s[k] ?? 0) + ((a.stats as Record<string, number>)[k] ?? 0);
    }
    if (r.min) sums.set(id, r);
  }
  const me = sums.get(pid);
  if (!me || me.min < 90) return null;
  const pool = [...sums.entries()].filter(([id, p]) => id === pid || p.min >= 450);
  const dvp = dvpTable(w, league, pos);
  const mine = opp != null ? dvp.find((r) => r.team === opp) : undefined;
  const pct = (x: number, vals: number[]) => (vals.length > 1 ? (vals.filter((v) => v < x).length / (vals.length - 1)) * 100 : 50);
  const axes: WebAxis[] = keys.map(([k, label]) => {
    const v = (me.s[k] ?? 0) * 90 / me.min;
    const vals = pool.map(([, p]) => (p.s[k] ?? 0) * 90 / p.min);
    const cell = mine?.stats[k];
    return {
      key: k, label, player: v, playerPct: pct(v, vals), playerRank: vals.filter((x) => x > v).length + 1,
      ...(cell ? { def: cell.allowed, defRank: cell.rank, defPct: ((cell.rank - 1) / Math.max(1, dvp.length - 1)) * 100 } : {}),
    };
  });
  return { pos, axes, pool: pool.length, teams: dvp.length };
}
