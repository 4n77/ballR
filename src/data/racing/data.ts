/** Racing snapshot from scripts/build-racing.mjs, and what's worked out from it. */

export interface Weather { rain48: number; hours: [number, number, number, number | null, number, number][] }
export interface Meeting {
  id: number; date: string; going: string; surface: string;
  track: { id: number; name: string; cc: string; country: string; odds: string };
  races: number[]; wx: Weather | null;
}
export interface Runner {
  id: number; no: number | null; draw: number | null; pos: number | null; horse: number | null; name: string;
  jockey: number | null; jn: string; trainer: number | null; tn: string;
  odds: number | null; frac: string; fav: boolean; status: string; age: number | null; wt: string; kg: number | null;
  gear: { name: string; symbol: string }[] | string | null; silk: string | null; note: string; sp: number | null; cas: string | null; owner: string;
  best: { p: number; by: string } | null; nBooks: number; ew: [number, string] | null;
}
export interface Race {
  id: number; meeting: number; name: string; t: number; dist: string; f: number | null; cls: string; type: string; surface: string;
  stage: string; age: string; hcap: boolean; forecast: string; verdict: string; tips: string[]; book: number | null; prize: string | null; books: number;
  lastYear: { horse: string; odds: string; jockey: string; trainer: string; weight: string } | null;
  runners: Runner[];
}
/** [date, track, furlongs, going, surface, position, field, odds, class, status] */
export type PastRun = [string, string, number | null, string, string, number | null, number | null, number | null, string, string | null];
export interface Horse { n: string; sex: string; foaled: string | null; form: string; runs: PastRun[] }
/** Settled rides in a window: [rides, wins, top three]. */
export interface Person { n: string; d14: [number, number, number]; d30: [number, number, number]; wins: number | null; rate: number | null }
export interface RawRacing {
  generatedAt: string; source: string; meetings: Meeting[]; races: Race[];
  horses: Record<string, Horse>; jockeys: Record<string, Person>; trainers: Record<string, Person>;
}

export interface RacingWorld extends RawRacing {
  race: Map<number, Race>;
  meeting: Map<number, Meeting>;
}

let p: Promise<RacingWorld> | null = null;
export function racingWorld(): Promise<RacingWorld> {
  p ??= fetch(`${import.meta.env.BASE_URL}data/racing.json`, { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error("No racing data yet. It refreshes every hour."); return r.json() as Promise<RawRacing>; })
    .then((raw) => ({ ...raw, race: new Map(raw.races.map((r) => [r.id, r])), meeting: new Map(raw.meetings.map((m) => [m.id, m])) }));
  p.catch(() => { p = null; });
  return p;
}

/* ------------------------------------------------------------------ derived */

export const running = (r: Runner) => r.status !== "NONRUNNER" && r.status !== "WITHDRAWN";
export const settled = (race: Race) => race.runners.some((r) => r.pos != null);
export const price = (r: Runner) => r.best?.p ?? r.odds ?? null;

/** Each runner's chance from the prices, with the bookmakers' margin taken out. */
export function marketChances(race: Race): Map<number, number> {
  const rs = race.runners.filter(running).map((r) => [r.id, price(r)] as const).filter(([, p]) => p && p > 1);
  const sum = rs.reduce((a, [, p]) => a + 1 / p!, 0);
  return new Map(rs.map(([id, p]) => [id, 1 / p! / sum]));
}

/** Points for a finishing place: 1st 10, 2nd 7, 3rd 5, 4th 3, 5th-6th 1, worse or failed to finish 0. */
const PTS = (pos: number | null) => (pos == null ? 0 : pos === 1 ? 10 : pos === 2 ? 7 : pos === 3 ? 5 : pos === 4 ? 3 : pos <= 6 ? 1 : 0);
const GOING_ORDER = ["hard", "firm", "good to firm", "good", "good to soft", "yielding", "soft", "soft to heavy", "heavy"];
export const goingIdx = (g: string) => GOING_ORDER.indexOf(g.toLowerCase().replace(/\s*\(.*\)/, "").trim());

export interface FormView {
  /** Last six settled runs, newest first: the figure (1-9, 0 for 10th or worse, or a letter). */
  figs: { f: string; pos: number | null; run: PastRun }[];
  /** 0 to 10, recent runs weigh more. Null with no runs. */
  score: number | null;
  runs: number; wins: number; places: number;
  course: [number, number]; distance: [number, number]; going: [number, number];
  daysOff: number | null;
}
const LETTER: Record<string, string> = { FELL: "F", "PULLED UP": "P", "UNSEATED RIDER": "U", REFUSED: "R", "BROUGHT DOWN": "B", NONRUNNER: "-", WITHDRAWN: "-" };
export function formOf(w: RawRacing, r: Runner, race: Race, m: Meeting | undefined): FormView {
  const runs = (r.horse != null ? w.horses[r.horse]?.runs : null) ?? [];
  const done = runs.filter((x) => x[9] == null || x[5] != null);
  const fig = (x: PastRun) => (x[5] != null ? (x[5] >= 10 ? "0" : String(x[5])) : LETTER[(x[9] ?? "").toUpperCase()] ?? "U");
  const figs = done.slice(0, 6).map((x) => ({ f: fig(x), pos: x[5], run: x }));
  const weights = [1, 0.85, 0.7, 0.55, 0.45, 0.35];
  const score = figs.length ? figs.reduce((a, x, i) => a + PTS(x.pos) * weights[i], 0) / weights.slice(0, figs.length).reduce((a, b) => a + b, 0) : null;
  const tally = (f: (x: PastRun) => boolean): [number, number] => { const xs = done.filter(f); return [xs.filter((x) => x[5] === 1).length, xs.length]; };
  const gi = m ? goingIdx(m.going) : -1;
  return {
    figs, score: score == null ? null : Math.round(score * 10) / 10,
    runs: done.length, wins: done.filter((x) => x[5] === 1).length, places: done.filter((x) => x[5] != null && x[5] <= 3).length,
    course: tally((x) => !!m && x[1] === m.track.name),
    distance: tally((x) => race.f != null && x[2] != null && Math.abs(x[2] - race.f) <= 1),
    going: tally((x) => gi >= 0 && Math.abs(goingIdx(x[3]) - gi) <= 1 && goingIdx(x[3]) >= 0),
    daysOff: runs[0]?.[0] ? Math.round((Date.parse(`${(new Date(race.t * 1000)).toISOString().slice(0, 10)}`) - Date.parse(runs[0][0])) / 86400000) : null,
  };
}

/** Colour classes for a form figure. */
export function figClass(f: string) {
  if (f === "1") return "bg-accent text-accent-ink";
  if (f === "2") return "bg-pos-soft text-pos";
  if (f === "3") return "bg-yellow-soft text-yellow";
  if (/[4-9]/.test(f)) return "bg-card-3 text-ink-2";
  if (f === "-") return "bg-card-2 text-ink-3";
  return "bg-neg-soft text-neg";
}
/** Ground from firm (fast, yellow) to heavy (slow, red). */
export function goingClass(g: string) {
  const i = goingIdx(g);
  if (i < 0) return "bg-card-3 text-ink-2";
  return i <= 2 ? "bg-yellow-soft text-yellow" : i === 3 ? "bg-pos-soft text-pos" : i <= 5 ? "bg-accent-soft text-accent" : i <= 6 ? "bg-warn-soft text-warn" : "bg-neg-soft text-neg";
}
export const flag = (cc: string) => (cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "🏁");
/** WMO weather code as an emoji. */
export const wxIcon = (code: number) => (code === 0 ? "☀️" : code <= 2 ? "⛅" : code === 3 ? "☁️" : code <= 48 ? "🌫️" : code <= 67 || (code >= 80 && code <= 82) ? "🌧️" : code <= 77 || code === 85 || code === 86 ? "🌨️" : "⛈️");
/** The forecast hour nearest the off. */
export function wxAt(m: Meeting | undefined, t: number) {
  const hs = m?.wx?.hours ?? [];
  if (!hs.length) return null;
  return hs.reduce((a, b) => (Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a));
}
export const pct = (p: number) => `${Math.round(p * 100)}%`;
