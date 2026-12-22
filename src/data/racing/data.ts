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
  prizes?: string[];
  runners: Runner[];
}
/** [date, track, furlongs, going, surface, position, field, odds, class, status, country, draw, race id] */
export type PastRun = [string, string, number | null, string, string, number | null, number | null, number | null, string, string | null, string?, (number | null)?, (number | null)?];
export interface Horse { n: string; sex: string; foaled: string | null; form: string; cc?: string; runs: PastRun[] }
/** Settled rides in a window: [rides, wins, top three]. */
export interface Person { n: string; d14: [number, number, number]; d30: [number, number, number]; cc?: string; spark?: (number | null)[] }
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

/* ------------------------------------------------------------------ money, cloths, ratings */

const CUR: Record<string, string> = { GBP: "£", EUR: "€", USD: "$", AUD: "A$", NZD: "NZ$", HKD: "HK$", ZAR: "R", AED: "AED ", JPY: "¥" };
/** "5991.0 GBP" as [amount, currency]. */
export function parseMoney(s: string | null | undefined): [number, string] | null {
  const m = /([\d.]+)\s*([A-Z]{3})?/.exec(s ?? "");
  return m ? [Number(m[1]), m[2] ?? ""] : null;
}
export function money(s: string | null | undefined, short = false) {
  const p = parseMoney(s);
  if (!p) return "";
  const [v, c] = p;
  const sym = CUR[c] ?? (c ? `${c} ` : "");
  const n = short && v >= 1000 ? `${(v / 1000).toFixed(v >= 100000 ? 0 : 1).replace(/\.0$/, "")}k` : Math.round(v).toLocaleString("en-AU");
  return `${sym}${n}`;
}
/** Total prize fund of a set of races in their most common currency. */
export function fund(races: Race[]) {
  const by = new Map<string, number>();
  for (const r of races) for (const p of r.prizes ?? (r.prize ? [r.prize] : [])) { const x = parseMoney(p); if (x) by.set(x[1], (by.get(x[1]) ?? 0) + x[0]); }
  const top = [...by].sort((a, b) => b[1] - a[1])[0];
  return top ? money(`${top[1]} ${top[0]}`, true) : "";
}

/** Saddle-cloth colours by number (background, text), as used on racecourses. */
const CLOTH: [string, string][] = [
  ["#e11d2e", "#fff"], ["#f5f5f4", "#111"], ["#2563eb", "#fff"], ["#facc15", "#111"], ["#16a34a", "#fff"], ["#111111", "#facc15"],
  ["#f97316", "#111"], ["#f9a8d4", "#111"], ["#2dd4bf", "#111"], ["#7c3aed", "#fff"], ["#9ca3af", "#b91c1c"], ["#a3e635", "#111"],
  ["#78350f", "#fff"], ["#7f1d1d", "#fde047"], ["#c8b88a", "#111"], ["#7dd3fc", "#b91c1c"], ["#1e3a8a", "#fff"], ["#14532d", "#fde047"],
  ["#1e40af", "#f87171"], ["#c026d3", "#fde047"],
];
export const cloth = (n: number | null | undefined): [string, string] => (n ? CLOTH[(n - 1) % CLOTH.length] : ["#3f3f46", "#fff"]);

export interface Rated { r: Runner; form: FormView; p: number | null; rating: number | null; rank: number; value: boolean }
/** Each runner with its form, market chance, form rating (0-100 within the race) and a flag when form beats price. */
export function rate(w: RawRacing, race: Race, m: Meeting | undefined): Rated[] {
  const ch = marketChances(race);
  const list: Rated[] = race.runners.map((r) => ({ r, form: formOf(w, r, race, m), p: ch.get(r.id) ?? null, rating: null, rank: 99, value: false }));
  // Few runs say little, so short records are pulled towards an average score of 3.
  const shrink = (x: Rated) => (x.form.score! * x.form.figs.length + 3 * 2) / (x.form.figs.length + 2);
  const raw = list.map((x) => x.form.score == null ? null : shrink(x) + 1.5 * Math.min(2, x.form.course[0]) + Math.min(2, x.form.distance[0]) + Math.min(2, x.form.going[0]));
  const top = Math.max(0.1, ...raw.filter((v): v is number => v != null));
  list.forEach((x, i) => { x.rating = raw[i] == null ? null : Math.round((raw[i]! / top) * 100); });
  [...list].filter((x) => running(x.r)).sort((a, b) => (b.p ?? -1) - (a.p ?? -1)).forEach((x, i) => { x.rank = i + 1; });
  list.forEach((x) => { x.value = running(x.r) && x.rating != null && x.rating >= 70 && x.rank > 3 && x.form.runs >= 3; });
  return list;
}

/** Class of the last run against today's: positive when the horse drops in class (a lower grade, higher number). */
export function classMove(h: Horse | undefined, race: Race) {
  const last = Number(h?.runs[0]?.[8]), now = Number(race.cls);
  return last && now ? now - last : 0;
}

export interface CourseStats { runs: number; byDraw: { label: string; runs: number; wins: number }[]; favRaces: number; favWins: number; avgWinPrice: number | null }
/** What the data shows about a course: wins by draw third from past runs there, and how favourites fare. */
export function courseStats(w: RacingWorld, track: string): CourseStats {
  const seen = new Set<string>();
  const thirds = [{ label: "Low", runs: 0, wins: 0 }, { label: "Middle", runs: 0, wins: 0 }, { label: "High", runs: 0, wins: 0 }];
  let runs = 0;
  for (const [id, h] of Object.entries(w.horses)) for (const x of h.runs) {
    if (x[1] !== track) continue;
    const key = `${id}-${x[0]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    runs++;
    const draw = x[11], field = x[6];
    if (draw && field && field >= 6 && (x[5] != null || x[9] == null)) {
      const t = thirds[Math.min(2, Math.floor(((draw - 1) / field) * 3))];
      t.runs++;
      if (x[5] === 1) t.wins++;
    }
  }
  // Favourites from this week's results here, where the whole field's prices are known.
  const done = w.races.filter((r) => w.meeting.get(r.meeting)?.track.name === track && settled(r));
  const px = (x: Runner) => x.sp ?? x.odds ?? null;
  const favWins = done.filter((r) => { const f = r.runners.filter((x) => px(x)).sort((a, b) => px(a)! - px(b)!)[0]; return f?.pos === 1; }).length;
  const wins = done.map((r) => r.runners.find((x) => x.pos === 1)).map((x) => (x ? px(x) : null)).filter((v): v is number => v != null);
  return {
    runs, byDraw: thirds, favRaces: done.length, favWins,
    avgWinPrice: wins.length ? wins.reduce((a, b) => a + b, 0) / wins.length : null,
  };
}

/**
 * Chance of each runner finishing 1st to 4th, from the win chances (Harville): once a horse has taken a place,
 * the rest share the next place in proportion to their win chances. It tends to flatter favourites a little.
 */
export function placeChances(p: number[]): number[][] {
  const n = p.length;
  const out = p.map((x) => [x, 0, 0, 0]);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    if (b === a) continue;
    const pab = p[a] * p[b] / (1 - p[a]);
    out[b][1] += pab;
    for (let c = 0; c < n; c++) {
      if (c === a || c === b) continue;
      const rest = 1 - p[a] - p[b];
      if (rest <= 0) continue;
      const pabc = pab * p[c] / rest;
      out[c][2] += pabc;
      const rest2 = rest - p[c];
      if (rest2 <= 0) continue;
      for (let d = 0; d < n; d++) if (d !== a && d !== b && d !== c) out[d][3] += pabc * p[d] / rest2;
    }
  }
  return out;
}
