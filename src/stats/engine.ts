import { SKY_FILTERS, skyKinds, type GameWeather, type SkyFilter } from "@/lib/weather";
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
  venue: string; // home team's id: the arena the game was played in
  tipHour: number; // local tip-off hour at the arena, 0 to 23
  total: number | null; // main game total line
  spread: number | null; // this team's line, negative when favoured
  stats: StatLine;
  withIds: string[]; // teammates who played
  /** NFL: the weather on the day, kick-off to full time. */
  weather?: GameWeather;
}

import { avgOf, bandLabel, inBand, minsOk, type Band, type MinRange } from "./bands";

export type Range = "l5" | "l10" | "l15" | "l20" | "l30" | "season" | "last" | "h2h" | "all" | "custom";
export type Tier = "tough" | "solid" | "soft";

/** Basketball counts days off; the NFL plays weekly, so a short week (4 days or fewer), a normal one or a bye (10+). */
export type RestKey = "b2b" | "1" | "2" | "3+" | "2+" | "short" | "normal" | "bye";
/** Day games tip before 5pm local. */
export const isDayGame = (g: { tipHour: number }) => g.tipHour < 17;

export interface GameFilter {
  range: Range;
  from?: string; // custom range, YYYY-MM-DD
  to?: string;
  opp: string | null; // a specific team
  tiers: Tier[]; // opponent defence tier against this player and market
  location: "home" | "away" | null;
  rest: RestKey[];
  venue: string | null; // home team id of the arena
  tip: "day" | "night" | null;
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
  /** Several opponents at once, and opponents by strength band. */
  opps: string[];
  band: Band | null;
  /** Minutes window in minutes or as % of his average (replaces `minutes` when set). */
  mins: MinRange | null;
  /** NFL: games in this weather only (any of them). */
  sky?: SkyFilter[];
}

export const EMPTY_FILTER: GameFilter = {
  range: "l10", opp: null, tiers: [], location: null, rest: [], venue: null, tip: null, result: null, margin: null,
  totalMin: null, totalMax: null, fav: null, spreadMin: null, spreadMax: null, role: null,
  minutes: null, usage: null, thresholds: [], with: [], without: [], seasonType: null, opps: [], band: null, mins: null,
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
  /** The player's average minutes, for a minutes window in %. Set by applyFilter. */
  avgMin?: number;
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
  if (f.opps.length && !f.opps.includes(g.opp)) return false;
  if (f.band && !inBand({ rank: ctx.oppRank(g.opp), n: 30 }, f.band)) return false;
  if (f.mins && !minsOk(f.mins.unit === "count" ? g.stats.snaps ?? 0 : g.minutes, ctx.avgMin ?? 0, f.mins)) return false;
  if (f.tiers.length && !f.tiers.includes(tierOf(ctx.oppRank(g.opp)))) return false;
  if (f.location && (f.location === "home") !== g.home) return false;
  if (f.rest.length) {
    if (g.rest === null) return false;
    const r = g.rest;
    const ok = f.rest.some((k) => (k === "b2b" ? r === 0 : k === "1" ? r === 1 : k === "2" ? r === 2 : k === "short" ? r <= 4 : k === "normal" ? r >= 5 && r <= 9 : k === "bye" ? r >= 10 : r >= (k === "3+" ? 3 : 2)));
    if (!ok) return false;
  }
  if (f.venue && g.venue !== f.venue) return false;
  if (f.tip && (f.tip === "day") !== isDayGame(g)) return false;
  if (f.result && (f.result === "W") !== g.win) return false;
  if (f.sky?.length) { const k = skyKinds(g.weather); if (!f.sky.some((x) => k.includes(x))) return false; }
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
  const c = f.mins?.unit === "pct" ? { ...ctx, avgMin: avgOf(games.filter((g) => g.season === "current").map((g) => g.minutes)) || avgOf(games.map((g) => g.minutes)) } : ctx;
  return { pool, games: pool.filter((g) => matches(g, f, c)) };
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
export function activeChips(f: GameFilter, names: { team: (id: string) => string; venue?: (id: string) => string; player: (id: string) => string; stat: (k: string) => string; minUnit?: string }) {
  const chips: { key: string; label: string; clear: Partial<GameFilter> }[] = [];
  if (f.range === "custom") chips.push({ key: "range", label: `${f.from ?? "start"} to ${f.to ?? "now"}`, clear: { range: "l10", from: undefined, to: undefined } });
  if (f.opp) chips.push({ key: "opp", label: `vs ${names.team(f.opp)}`, clear: { opp: null } });
  if (f.opps.length) chips.push({ key: "opps", label: `vs ${f.opps.map(names.team).join(", ")}`, clear: { opps: [] } });
  if (f.band) chips.push({ key: "band", label: bandLabel(f.band), clear: { band: null } });
  if (f.mins) chips.push({ key: "mins", label: f.mins.unit === "pct" ? `${f.mins.lo}-${f.mins.hi}% of avg ${names.minUnit === "%" ? "snaps" : "min"}` : f.mins.unit === "count" ? `${f.mins.lo}-${f.mins.hi} snaps` : `${f.mins.lo}-${f.mins.hi}${names.minUnit ?? " min"}`, clear: { mins: null } });
  if (f.tiers.length) chips.push({ key: "tiers", label: `${f.tiers.join(" / ")} D`, clear: { tiers: [] } });
  if (f.location) chips.push({ key: "loc", label: f.location === "home" ? "Home" : "Away", clear: { location: null } });
  if (f.rest.length) chips.push({ key: "rest", label: f.rest.map((r) => ({ b2b: "B2B", short: "Short week", normal: "Normal week", bye: "Off a bye" } as Record<string, string>)[r] ?? `${r} rest`).join(", "), clear: { rest: [] } });
  if (f.venue) chips.push({ key: "venue", label: `At ${names.venue?.(f.venue) ?? names.team(f.venue)}`, clear: { venue: null } });
  if (f.tip) chips.push({ key: "tip", label: f.tip === "day" ? "Day games" : "Night games", clear: { tip: null } });
  if (f.result) chips.push({ key: "result", label: f.result === "W" ? "Wins" : "Losses", clear: { result: null } });
  if (f.sky?.length) chips.push({ key: "sky", label: f.sky.map((k) => SKY_FILTERS.find((x) => x.key === k)?.label ?? k).join(", "), clear: { sky: [] } });
  if (f.margin) chips.push({ key: "margin", label: f.margin === "close" ? "Within 10" : "Blowouts 15+", clear: { margin: null } });
  if (f.totalMin !== null) chips.push({ key: "tmin", label: `Total ${f.totalMin}+`, clear: { totalMin: null } });
  if (f.totalMax !== null) chips.push({ key: "tmax", label: `Total under ${f.totalMax}`, clear: { totalMax: null } });
  if (f.fav) chips.push({ key: "fav", label: f.fav === "fav" ? "Favoured" : "Underdog", clear: { fav: null } });
  if (f.spreadMin !== null || f.spreadMax !== null) chips.push({ key: "spread", label: `Spread ${f.spreadMin ?? "any"} to ${f.spreadMax ?? "any"}`, clear: { spreadMin: null, spreadMax: null } });
  if (f.role) chips.push({ key: "role", label: f.role === "starter" ? "Started" : "Off the bench", clear: { role: null } });
  if (f.minutes) chips.push({ key: "min", label: `${f.minutes[0]} to ${f.minutes[1]}${names.minUnit ?? " min"}`, clear: { minutes: null } });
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
/**
 * The line a bookmaker would post: the half-point where over and under are as close to even as it gets,
 * so neither side is easy, but set on form rather than our full matchup read, which is where value shows up.
 *
 * 1. Role check: are his minutes over the last 5 well off his season (25% or more)? Then his role has changed
 *    and books move fast, so recent games lead. If not, a hot or cold run is mostly luck that fades, so the
 *    season anchors the line.
 * 2. Form: steady role 35% season, 25% last 20, 25% last 10, 15% last 5; changed role 15/15/35/35.
 * 3. Minutes: his rate per minute times the minutes he's playing now. Bench players' output follows their
 *    minutes, so this counts for more when he averages under 24 a game.
 * 4. History: 70/30 with the median of his recent games (last 20, or last 7 after a role change), since a few
 *    huge nights lift an average but not a median.
 * 5. Matchup and game script: `adj` carries what a book would price in (callers pass most of our matchup read
 *    and a trim for starters when a big spread points to a blowout).
 * 6. The line: the half-point where the chance of the over is closest to 49%, judged 65% on that estimate and
 *    35% on how often he cleared it lately. Books shade a hair high because the public leans over.
 */
export function modelLine(valuesNewestFirst: number[], minsNewestFirst?: number[], adj = 1) {
  const vals = valuesNewestFirst;
  if (!vals.length) return 0.5;
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const mins = minsNewestFirst && minsNewestFirst.length === vals.length && minsNewestFirst.some((m) => m > 0) ? minsNewestFirst : null;
  const shift = mins && avg(mins) > 0 ? Math.min(1, Math.abs(avg(mins.slice(0, 5)) / avg(mins) - 1) / 0.25) : 0;
  const mix = (a: number, b: number) => a + (b - a) * shift;
  const form = mix(0.35, 0.15) * avg(vals) + mix(0.25, 0.15) * avg(vals.slice(0, 20)) + mix(0.25, 0.35) * avg(vals.slice(0, 10)) + mix(0.15, 0.35) * avg(vals.slice(0, 5));
  let est = form;
  if (mins) {
    const rate = (k: number) => {
      const m = mins.slice(0, k).reduce((a, x) => a + x, 0);
      return m > 0 ? vals.slice(0, k).reduce((a, x) => a + x, 0) / m : 0;
    };
    const perMin = mix(0.15, 0.3) * rate(5) + 0.35 * rate(10) + mix(0.5, 0.35) * rate(vals.length);
    const minsNow = mix(0.4, 0.6) * avg(mins.slice(0, 5)) + 0.3 * avg(mins.slice(0, 10)) + mix(0.3, 0.1) * avg(mins);
    const w = avg(mins) < 24 ? 0.55 : 0.35;
    est = (1 - w) * form + w * perMin * minsNow;
  }
  const window = shift >= 0.5 ? 7 : 20;
  const recentSorted = [...vals.slice(0, window)].sort((a, b) => a - b);
  const k = recentSorted.length;
  const median = k % 2 ? recentSorted[(k - 1) / 2] : (recentSorted[k / 2 - 1] + recentSorted[k / 2]) / 2;
  const target = (0.7 * est + 0.3 * median) * adj;
  const recent = vals.slice(0, shift >= 0.5 ? 10 : 20);
  const spread = Math.max(0.8, stdDev(recent));
  const pOver = (l: number) => 0.65 * (1 - phi((l - target) / spread)) + 0.35 * (recent.filter((v) => v > l).length + 1) / (recent.length + 2);
  let best = 0.5, gap = Infinity;
  for (let l = Math.max(0.5, Math.floor(target) - 2.5); l <= Math.floor(target) + 3.5; l += 1) {
    const g = Math.abs(pOver(l) - 0.49) + Math.abs(l - target) * 0.005;
    if (g < gap) { gap = g; best = l; }
  }
  return best;
}

/* ---------------------------------------------------------------- model prices at any line */

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

/** Standard normal CDF. */
export function phi(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

export function stdDev(values: number[]) {
  const m = mean(values);
  return Math.sqrt(mean(values.map((x) => (x - m) ** 2)));
}

/** Form projection with no matchup: 50% last 10, 30% season, 20% last 5. Values newest first. */
export function projectionOf(valuesNewestFirst: number[]) {
  return 0.5 * mean(valuesNewestFirst.slice(0, 10)) + 0.3 * mean(valuesNewestFirst) + 0.2 * mean(valuesNewestFirst.slice(0, 5));
}

export interface LineProbs { over: number; under: number; push: number }

/**
 * Chance of over, under and push at any line: 60% a normal curve around the projection,
 * 40% how often the season's games landed on each side (smoothed). Whole-number stats get a
 * continuity correction, so a whole-number line has a real push chance.
 */
export function lineProbs(seasonValues: number[], projection: number, sd: number, line: number): LineProbs {
  const s = Math.max(0.8, sd);
  const whole = seasonValues.every(Number.isInteger);
  const overAt = whole ? Math.floor(line) + 0.5 : line;
  const underAt = whole ? Math.ceil(line) - 0.5 : line;
  const n = seasonValues.length;
  const eOver = (seasonValues.filter((v) => v > line).length + 1) / (n + 2);
  const eUnder = (seasonValues.filter((v) => v < line).length + 1) / (n + 2);
  let over = 0.6 * (1 - phi((overAt - projection) / s)) + 0.4 * eOver;
  let under = 0.6 * phi((underAt - projection) / s) + 0.4 * eUnder;
  if (!whole || !Number.isInteger(line)) {
    const t = over + under;
    return { over: over / t, under: under / t, push: 0 };
  }
  if (over + under > 1) {
    const t = over + under;
    over /= t;
    under /= t;
  }
  return { over, under, push: Math.max(0, 1 - over - under) };
}

/** Yes/no markets: smoothed season rate of yes. */
export function yesProbs(seasonValues: number[]): LineProbs {
  const over = (seasonValues.filter((v) => v > 0).length + 1) / (seasonValues.length + 2);
  return { over, under: 1 - over, push: 0 };
}

/** Fair decimal odds for one side. With a push refunded, fair odds are (1 - push) / p. */
export function fairOdds(p: number, push = 0) {
  return Math.round(((1 - push) / Math.min(0.97, Math.max(0.03, p))) * 100) / 100;
}

/** Keep a line on the half-point grid, between 0.5 and the market's ceiling. */
export function clampLine(v: number, max: number) {
  if (!Number.isFinite(v)) return 0.5;
  return Math.min(max, Math.max(0.5, Math.round(v * 2) / 2));
}
