/*
 * Sport-agnostic stats engine: filter -> games -> metrics.
 * Adapters turn their source data into GameRecord lists; every hit rate, average and split in the
 * UI is computed here from the filtered set, never stored.
 */

export type StatLine = Record<string, number>;

export interface GameRecord {
  id: string;
  date: string; // ISO
  season: "current" | "last";
  postseason: boolean;
  teamId: string;
  opp: string;
  home: boolean;
  win: boolean;
  margin: number; // team score minus opponent score
  teamScore: number;
  oppScore: number;
  minutes: number;
  starter: boolean;
  rest: number | null; // full days off before this game, null for a team's first game
  total: number | null; // main game total line
  spread: number | null; // this team's line, negative when favoured
  stats: StatLine;
  withIds: string[]; // teammates who played
}

export type Range = "l5" | "l10" | "l15" | "l20" | "l30" | "season" | "last" | "h2h" | "all" | "custom";
export type Tier = "tough" | "solid" | "soft";

export interface GameFilter {
  range: Range;
  from?: string; // custom range, YYYY-MM-DD
  to?: string;
  opp: string | null; // a specific team
  tiers: Tier[]; // opponent defence tier against this player and market
  location: "home" | "away" | null;
  rest: ("b2b" | "1" | "2+")[];
  result: "W" | "L" | null;
  margin: "close" | "blowout" | null;
  totalMin: number | null;
  totalMax: number | null;
  fav: "fav" | "dog" | null;
  spreadMin: number | null;
  spreadMax: number | null;
  role: "starter" | "bench" | null;
  minutes: [number, number] | null;
  usage: [number, number] | null;
  thresholds: { stat: string; min: number | null; max: number | null }[];
  with: string[];
  without: string[];
  seasonType: "regular" | "post" | null;
}

export const EMPTY_FILTER: GameFilter = {
  range: "l10", opp: null, tiers: [], location: null, rest: [], result: null, margin: null,
  totalMin: null, totalMax: null, fav: null, spreadMin: null, spreadMax: null, role: null,
  minutes: null, usage: null, thresholds: [], with: [], without: [], seasonType: null,
};

export const RANGES: { value: Range; label: string }[] = [
  { value: "l5", label: "L5" }, { value: "l10", label: "L10" }, { value: "l15", label: "L15" },
  { value: "l20", label: "L20" }, { value: "l30", label: "L30" }, { value: "season", label: "Season" },
  { value: "last", label: "Last season" }, { value: "h2h", label: "H2H" }, { value: "all", label: "All" },
];

export interface FilterContext {
  /** Tonight's opponent, for H2H. */
  tonightOpp: string;
  /** Opponent defence rank for this player and market, 1 = toughest. */
  oppRank: (teamId: string) => number;
}

/** Games in the chosen timeframe, newest first. This is the pool the other filters narrow. */
export function timeframe(games: GameRecord[], f: GameFilter, ctx: FilterContext): GameRecord[] {
  const n = { l5: 5, l10: 10, l15: 15, l20: 20, l30: 30 } as Record<string, number>;
  if (n[f.range]) return games.slice(0, n[f.range]);
  switch (f.range) {
    case "season": return games.filter((g) => g.season === "current");
    case "last": return games.filter((g) => g.season === "last");
    case "h2h": return games.filter((g) => g.opp === ctx.tonightOpp);
    case "custom": return games.filter((g) => (!f.from || g.date.slice(0, 10) >= f.from) && (!f.to || g.date.slice(0, 10) <= f.to));
    default: return games;
  }
}

export const tierOf = (rank: number): Tier => (rank <= 10 ? "tough" : rank <= 20 ? "solid" : "soft");

const inRange = (v: number, r: [number, number] | null) => !r || (v >= r[0] && v <= r[1]);

export function matches(g: GameRecord, f: GameFilter, ctx: FilterContext): boolean {
  if (f.opp && g.opp !== f.opp) return false;
  if (f.tiers.length && !f.tiers.includes(tierOf(ctx.oppRank(g.opp)))) return false;
  if (f.location && (f.location === "home") !== g.home) return false;
  if (f.rest.length) {
    if (g.rest === null) return false;
    const r = g.rest === 0 ? "b2b" : g.rest === 1 ? "1" : "2+";
    if (!f.rest.includes(r)) return false;
  }
  if (f.result && (f.result === "W") !== g.win) return false;
  if (f.margin === "close" && Math.abs(g.margin) > 10) return false;
  if (f.margin === "blowout" && Math.abs(g.margin) < 15) return false;
  if (f.totalMin !== null && (g.total === null || g.total < f.totalMin)) return false;
  if (f.totalMax !== null && (g.total === null || g.total > f.totalMax)) return false;
  if (f.fav && (g.spread === null || (f.fav === "fav" ? g.spread >= 0 : g.spread <= 0))) return false;
  if (f.spreadMin !== null && (g.spread === null || g.spread < f.spreadMin)) return false;
  if (f.spreadMax !== null && (g.spread === null || g.spread > f.spreadMax)) return false;
  if (f.role && (f.role === "starter") !== g.starter) return false;
  if (!inRange(g.minutes, f.minutes)) return false;
  if (!inRange(g.stats.usg ?? 0, f.usage)) return false;
  for (const t of f.thresholds) {
    const v = g.stats[t.stat] ?? 0;
    if (t.min !== null && v < t.min) return false;
    if (t.max !== null && v > t.max) return false;
  }
  if (f.with.some((id) => !g.withIds.includes(id))) return false;
  if (f.without.some((id) => g.withIds.includes(id))) return false;
  if (f.seasonType && (f.seasonType === "post") !== g.postseason) return false;
  return true;
}

/** Apply a filter: the timeframe pool and the games that match within it, both newest first. */
export function applyFilter(games: GameRecord[], f: GameFilter, ctx: FilterContext) {
  const pool = timeframe(games, f, ctx);
  return { pool, games: pool.filter((g) => matches(g, f, ctx)) };
}

export interface Summary {
  n: number;
  hits: number;
  pushes: number;
  hitRate: number; // 0 to 1, pushes count as misses
  avg: number;
  median: number;
  diff: number; // average minus line
  streak: { side: "over" | "under" | "push"; count: number } | null;
}

/** Metrics for values (newest first) against a line. */
export function summarise(values: number[], line: number): Summary {
  const n = values.length;
  const hits = values.filter((v) => v > line).length;
  const pushes = values.filter((v) => v === line).length;
  const avg = n ? values.reduce((a, b) => a + b, 0) / n : 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const median = n ? (n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2) : 0;
  let streak: Summary["streak"] = null;
  if (n) {
    const side = (v: number) => (v > line ? "over" : v < line ? "under" : "push") as "over" | "under" | "push";
    const first = side(values[0]);
    let count = 0;
    while (count < n && side(values[count]) === first) count++;
    streak = { side: first, count };
  }
  return { n, hits, pushes, hitRate: n ? hits / n : 0, avg, median, diff: avg - line, streak };
}

/** Labels for every active filter, each with a patch that removes it. */
export function activeChips(f: GameFilter, names: { team: (id: string) => string; player: (id: string) => string; stat: (k: string) => string }) {
  const chips: { key: string; label: string; clear: Partial<GameFilter> }[] = [];
  if (f.range === "custom") chips.push({ key: "range", label: `${f.from ?? "start"} to ${f.to ?? "now"}`, clear: { range: "l10", from: undefined, to: undefined } });
  if (f.opp) chips.push({ key: "opp", label: `vs ${names.team(f.opp)}`, clear: { opp: null } });
  if (f.tiers.length) chips.push({ key: "tiers", label: `${f.tiers.join(" / ")} D`, clear: { tiers: [] } });
  if (f.location) chips.push({ key: "loc", label: f.location === "home" ? "Home" : "Away", clear: { location: null } });
  if (f.rest.length) chips.push({ key: "rest", label: f.rest.map((r) => (r === "b2b" ? "B2B" : r === "1" ? "1 day rest" : "2+ days rest")).join(", "), clear: { rest: [] } });
  if (f.result) chips.push({ key: "result", label: f.result === "W" ? "Wins" : "Losses", clear: { result: null } });
  if (f.margin) chips.push({ key: "margin", label: f.margin === "close" ? "Within 10" : "Blowouts 15+", clear: { margin: null } });
  if (f.totalMin !== null) chips.push({ key: "tmin", label: `Total ${f.totalMin}+`, clear: { totalMin: null } });
  if (f.totalMax !== null) chips.push({ key: "tmax", label: `Total under ${f.totalMax}`, clear: { totalMax: null } });
  if (f.fav) chips.push({ key: "fav", label: f.fav === "fav" ? "Favoured" : "Underdog", clear: { fav: null } });
  if (f.spreadMin !== null || f.spreadMax !== null) chips.push({ key: "spread", label: `Spread ${f.spreadMin ?? "any"} to ${f.spreadMax ?? "any"}`, clear: { spreadMin: null, spreadMax: null } });
  if (f.role) chips.push({ key: "role", label: f.role === "starter" ? "Started" : "Off the bench", clear: { role: null } });
  if (f.minutes) chips.push({ key: "min", label: `${f.minutes[0]} to ${f.minutes[1]} min`, clear: { minutes: null } });
  if (f.usage) chips.push({ key: "usg", label: `Usage ${f.usage[0]} to ${f.usage[1]}%`, clear: { usage: null } });
  f.thresholds.forEach((t, i) =>
    chips.push({
      key: `th${i}`,
      label: `${names.stat(t.stat)} ${t.min !== null ? `≥ ${t.min}` : ""}${t.min !== null && t.max !== null ? ", " : ""}${t.max !== null ? `≤ ${t.max}` : ""}`,
      clear: { thresholds: f.thresholds.filter((_, j) => j !== i) },
    }),
  );
  f.with.forEach((id) => chips.push({ key: `w${id}`, label: `With ${names.player(id)}`, clear: { with: f.with.filter((x) => x !== id) } }));
  f.without.forEach((id) => chips.push({ key: `wo${id}`, label: `Without ${names.player(id)}`, clear: { without: f.without.filter((x) => x !== id) } }));
  if (f.seasonType) chips.push({ key: "st", label: f.seasonType === "post" ? "Postseason" : "Regular season", clear: { seasonType: null } });
  return chips;
}

/**
 * Model line for a value series: the half point near recent form that splits the last 20 games
 * most evenly between overs and unders.
 */
export function modelLine(valuesNewestFirst: number[]) {
  const l10 = valuesNewestFirst.slice(0, 10);
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const form = 0.6 * avg(l10) + 0.4 * avg(valuesNewestFirst);
  const recent = valuesNewestFirst.slice(0, 20);
  if (!recent.length) return 0.5;
  const base = Math.floor(form) + 0.5;
  const candidates = [base - 2, base - 1, base, base + 1, base + 2].filter((l) => l >= 0.5);
  const score = (l: number) => Math.abs(recent.filter((v) => v > l).length / recent.length - 0.5) + Math.abs(l - form) * 0.01;
  return candidates.sort((x, y) => score(x) - score(y))[0];
}
