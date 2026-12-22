import { shortBook } from "@/data/soccer/markets";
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
  extra?: {
    insights?: { type: string }[];
    horse_lifetime_stats?: { run_count: string; win_count: string; place_count: string }[];
    race_history_stats?: { type: string; value: string }[];
  };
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
    .then((raw) => {
      // Short bookmaker names: "Betfair Sportsbook" and "Sky Bet v2" read as Betfair and Sky Bet.
      for (const race of raw.races) for (const r of race.runners) {
        if (r.best) r.best.by = shortBook(r.best.by.replace(/\s+v\d+$/i, ""));
      }
      return raw;
    })
    .then((raw) => ({ ...raw, race: new Map(raw.races.map((r) => [r.id, r])), meeting: new Map(raw.meetings.map((m) => [m.id, m])) }));
  p.catch(() => { p = null; });
  return p;
}

/* ------------------------------------------------------------------ derived */

/** A past run with a result: a finishing place, or a fall, pull-up and the like. Non-runners and runs with no result recorded are left out. */
export const known = (x: PastRun) => x[5] != null || (x[9] != null && !/NON|WITHDRAWN/i.test(x[9]));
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
  const done = runs.filter(known);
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

/**
 * A true debut, not just a horse whose earlier runs aren't in the feed: the racecard comment says so,
 * or it's young and the comment mentions no earlier runs.
 */
export function isDebut(r: Runner, form: FormView) {
  if (form.runs) return false;
  const life = lifetime(r);
  if (life) return life[0] === 0;
  const note = r.note ?? "";
  if (/debut|newcomer|first (run|start|time out)|unraced|makes? (his|her) bow/i.test(note)) return true;
  if (/last time|previous|ran |runs|won |placed|second|third|fourth|beaten|finished|start/i.test(note)) return false;
  return (r.age ?? 9) <= 3;
}

/** Career record from the racecard: [runs, wins, places]. */
export function lifetime(r: Runner): [number, number, number] | null {
  const l = r.extra?.horse_lifetime_stats?.[0];
  return l ? [Number(l.run_count) || 0, Number(l.win_count) || 0, Number(l.place_count) || 0] : null;
}
/** Racecard badges: C course winner, D distance, CD both, BF beaten favourite last time. */
export function badges(r: Runner): { k: string; n: number; label: string }[] {
  const m = new Map((r.extra?.race_history_stats ?? []).map((x) => [x.type, Number(x.value) || 1]));
  const out: { k: string; n: number; label: string }[] = [];
  if (m.has("CourseDistance")) out.push({ k: "CD", n: m.get("CourseDistance")!, label: "Course and distance winner" });
  else {
    if (m.has("Course")) out.push({ k: "C", n: m.get("Course")!, label: "Course winner" });
    if (m.has("Distance")) out.push({ k: "D", n: m.get("Distance")!, label: "Distance winner" });
  }
  if (m.has("CourseDistance") && m.has("Distance") && m.get("Distance")! > m.get("CourseDistance")!) out.push({ k: "D", n: m.get("Distance")!, label: "Distance winner" });
  if (m.has("BeatenFavourite")) out.push({ k: "BF", n: m.get("BeatenFavourite")!, label: "Beaten favourite last time out" });
  return out;
}
const INSIGHT: Record<string, [string, "good" | "info"]> = {
  HOT_TRAINER: ["Hot trainer: the yard is in form", "good"],
  FIRST_TIME_CHEEK_PIECES: ["First-time cheekpieces: a change to sharpen it up", "info"],
  FIRST_TIME_BLINKERS: ["First-time blinkers: a change to sharpen it up", "info"],
  FIRST_TIME_VISOR: ["First-time visor: a change to sharpen it up", "info"],
  FIRST_TIME_TONGUE_STRAP: ["First-time tongue strap", "info"],
  FIRST_TIME_HOOD: ["First-time hood", "info"],
  WIND_SURGERY_SINCE_LAST_RUN: ["Wind surgery since its last run", "info"],
  TRAVELLERS_CHECK: ["Trainer has sent it a long way to run here", "info"],
};
export const insightText = (t: string) => INSIGHT[t]?.[0] ?? t.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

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
    if (draw && field && field >= 6 && known(x)) {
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

/* ------------------------------------------------------------------ the case for and against */

export type FactorKind = "market" | "tip" | "form" | "course" | "class" | "fresh" | "rider" | "trainer" | "draw" | "history" | "weight" | "trip" | "debut";
export interface Factor { kind: FactorKind; text: string; tone: "good" | "bad" | "info" }

/** Prices in the betting forecast, by horse name, as decimal odds. */
export function forecastPrices(race: Race): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of race.forecast.matchAll(/([^,(]+?)\s*\((\d+)\/(\d+)\)/g)) out.set(m[1].trim().toLowerCase(), Number(m[2]) / Number(m[3]) + 1);
  for (const m of race.forecast.matchAll(/([^,(]+?)\s*\(evens?\)/gi)) out.set(m[1].trim().toLowerCase(), 2);
  return out;
}
const decToFrac = (d: number) => {
  const v = d - 1;
  if (Math.abs(v - 1) < 0.05) return "evens";
  const dens = [1, 2, 3, 4, 5, 6, 8, 10, 11, 13];
  let best = [Math.round(v), 1];
  for (const den of dens) { const num = Math.round(v * den); if (Math.abs(num / den - v) < Math.abs(best[0] / best[1] - v)) best = [num, den]; }
  return `${best[0]}/${best[1]}`;
};
const ord = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/**
 * Why a runner is fancied, or isn't: the market and its move since the forecast, the tipster, recent form,
 * course, trip and going, class, freshness, jockey and trainer form, draw, weight and last year's race.
 */
export function caseFor(w: RacingWorld, race: Race, m: Meeting | undefined, x: Rated, rows: Rated[], course?: CourseStats | null): Factor[] {
  const out: Factor[] = [];
  const { r, form } = x;
  const horse = r.horse != null ? w.horses[r.horse] : undefined;
  const runs = horse?.runs ?? [];
  const done = runs.filter(known);
  const field = rows.filter((y) => running(y.r));
  const p = price(r);

  // Market.
  if (x.rank === 1 && x.p != null) out.push({ kind: "market", tone: "info", text: `Favourite: ${pct(x.p)} chance at ${p?.toFixed(2)}${r.nBooks > 1 ? `, ${r.nBooks} bookmakers` : ""}` });
  else if (x.rank <= 3 && x.p != null) out.push({ kind: "market", tone: "info", text: `${ord(x.rank)} in the betting: ${pct(x.p)} chance` });
  const fc = forecastPrices(race).get(r.name.toLowerCase());
  if (fc && p) {
    if (p < fc * 0.85) out.push({ kind: "market", tone: "good", text: `Backed: forecast ${decToFrac(fc)}, now ${decToFrac(p)}` });
    else if (p > fc * 1.25) out.push({ kind: "market", tone: "bad", text: `Drifting: forecast ${decToFrac(fc)}, now ${decToFrac(p)}` });
  }
  // Tipster.
  const tip = race.tips.findIndex((t) => t.replace(/\s*\(\w+\)$/, "").toLowerCase() === r.name.toLowerCase());
  if (tip === 0) out.push({ kind: "tip", tone: "good", text: "The racecard tipster's top pick" });
  else if (tip > 0) out.push({ kind: "tip", tone: "info", text: `Tipster's ${ord(tip + 1)} pick` });

  const life = lifetime(r);
  if (life && life[0] > 0) {
    const [n, wn, pl] = life;
    const txt = `Career: ${wn} win${wn === 1 ? "" : "s"} from ${n} run${n === 1 ? "" : "s"}, placed ${pl === 1 ? "once" : `${pl} times`}`;
    if (n >= 4 && wn / n >= 0.25) out.push({ kind: "form", tone: "good", text: txt });
    else if (n >= 6 && wn === 0) out.push({ kind: "form", tone: "bad", text: `Still a maiden after ${n} runs (placed ${pl})` });
    else out.push({ kind: "form", tone: "info", text: txt });
  }
  for (const i of r.extra?.insights ?? []) {
    const [text, tone] = INSIGHT[i.type] ?? [insightText(i.type), "info"];
    out.push({ kind: i.type.includes("TRAINER") ? "trainer" : i.type.includes("FIRST_TIME") ? "class" : "history", tone, text });
  }
  const bd = badges(r);
  for (const b of bd) {
    if (b.k === "BF") out.push({ kind: "market", tone: "info", text: "Beaten favourite last time: well thought of, but didn't deliver" });
    else out.push({ kind: b.k === "D" ? "trip" : "course", tone: "good", text: `${b.label}${b.n > 1 ? ` (${b.n} wins)` : ""}` });
  }
  const hasC = bd.some((b) => b.k === "C" || b.k === "CD"), hasD = bd.some((b) => b.k === "D" || b.k === "CD");
  if (!done.length) {
    out.push(isDebut(r, form)
      ? { kind: "debut", tone: "info", text: "Debut: no form to go on, so the price rests on reputation and breeding" }
      : { kind: "debut", tone: "info", text: "Earlier runs aren't in the feed, so form here is judged on the racecard comment" });
  } else {
    const last = done[0];
    if (last[5] === 1) out.push({ kind: "form", tone: "good", text: `Won last time out at ${last[1]}${last[7] ? ` (${last[7].toFixed(1)})` : ""}` });
    else if (last[5] != null && last[5] <= 3) out.push({ kind: "form", tone: "good", text: `${ord(last[5])} of ${last[6] ?? "?"} last time at ${last[1]}` });
    else if (last[5] != null && last[5] >= 5) out.push({ kind: "form", tone: "bad", text: `Only ${ord(last[5])} of ${last[6] ?? "?"} last time` });
    else if (last[5] == null && last[9]) out.push({ kind: "form", tone: "bad", text: `Didn't finish last time: ${last[9].toLowerCase()}` });
    const six = done.slice(0, 6);
    const placed = six.filter((y) => y[5] != null && y[5] <= 3).length;
    if (six.length >= 3 && placed >= Math.ceil(six.length * 0.6)) out.push({ kind: "form", tone: "good", text: `Consistent: placed in ${placed} of the last ${six.length}` });
    else if (six.length >= 4 && placed === 0) out.push({ kind: "form", tone: "bad", text: `Not placed in the last ${six.length} runs` });
    if (!life && form.wins >= 3) out.push({ kind: "form", tone: "good", text: `${form.wins} wins from ${form.runs} runs in the feed` });
    const best = Math.max(...rows.map((y) => y.rating ?? -1));
    if (x.rating != null && x.rating === best && field.length > 2) out.push({ kind: "form", tone: "good", text: "Best recent form in the race" });
  }

  // Course, trip and going.
  if (form.course[0] > 0 && !hasC) out.push({ kind: "course", tone: "good", text: `Course winner: ${form.course[0]} from ${form.course[1]} here` });
  else if (form.course[1] >= 3 && !hasC) out.push({ kind: "course", tone: "bad", text: `0 from ${form.course[1]} at this course` });
  if (form.distance[0] > 0 && !hasD) out.push({ kind: "trip", tone: "good", text: `Won over this trip (${form.distance[0]} from ${form.distance[1]})` });
  const lastF = done[0]?.[2];
  if (race.f && lastF && Math.abs(race.f - lastF) >= 2) out.push({ kind: "trip", tone: "info", text: `${race.f > lastF ? "Up" : "Down"} ${Math.abs(Math.round(race.f - lastF))}f in trip from last time` });
  if (form.going[0] > 0) out.push({ kind: "course", tone: "good", text: `Has won on ${m?.going.toLowerCase() || "this"} ground` });
  else if (form.going[1] >= 3) out.push({ kind: "course", tone: "bad", text: `0 from ${form.going[1]} on similar going` });

  // Class and freshness.
  const cm = classMove(horse, race);
  if (cm > 0) out.push({ kind: "class", tone: "good", text: `Drops ${cm} class${cm > 1 ? "es" : ""} from last time` });
  if (cm < 0) out.push({ kind: "class", tone: "bad", text: `Steps up ${-cm} class${cm < -1 ? "es" : ""}` });
  if (form.daysOff != null && done.length) {
    if (form.daysOff > 120) out.push({ kind: "fresh", tone: "bad", text: `Off the track for ${form.daysOff} days` });
    else if (form.daysOff >= 10 && form.daysOff <= 50) out.push({ kind: "fresh", tone: "good", text: `Fresh and fit: ran ${form.daysOff} days ago` });
    else if (form.daysOff < 7) out.push({ kind: "fresh", tone: "info", text: `Quick turnaround: ran ${form.daysOff} days ago` });
  }

  // Connections.
  const jk = r.jockey != null ? w.jockeys[r.jockey] : undefined;
  const tr = r.trainer != null ? w.trainers[r.trainer] : undefined;
  const sr = (pp?: Person) => (pp && pp.d30[0] >= 10 ? pp.d30[1] / pp.d30[0] : null);
  const js = sr(jk), ts = sr(tr);
  if (js != null && js >= 0.18) out.push({ kind: "rider", tone: "good", text: `${r.jn} is in form: ${jk!.d30[1]} wins from ${jk!.d30[0]} rides (${pct(js)})` });
  else if (js != null && js < 0.05) out.push({ kind: "rider", tone: "bad", text: `${r.jn}: ${jk!.d30[1]} from ${jk!.d30[0]} in 30 days` });
  if (ts != null && ts >= 0.18) out.push({ kind: "trainer", tone: "good", text: `Trainer ${r.tn} is hot: ${pct(ts)} strike rate` });
  else if (ts != null && ts < 0.05) out.push({ kind: "trainer", tone: "bad", text: `Trainer ${r.tn} is cold: ${tr!.d30[1]} from ${tr!.d30[0]}` });

  // Draw.
  if (course && r.draw && field.length >= 6) {
    const rates = course.byDraw.map((d) => (d.runs >= 10 ? d.wins / d.runs : null));
    const third = Math.min(2, Math.floor(((r.draw - 1) / field.length) * 3));
    const valid = rates.filter((v): v is number => v != null);
    if (valid.length === 3) {
      const hi = Math.max(...valid), lo = Math.min(...valid);
      if (hi - lo >= 0.06 && rates[third] === hi) out.push({ kind: "draw", tone: "good", text: `Gate ${r.draw} is in the best-performing third here` });
      if (hi - lo >= 0.06 && rates[third] === lo) out.push({ kind: "draw", tone: "bad", text: `Gate ${r.draw} is in the weakest third here` });
    }
  }

  // Weight in handicaps.
  const kgs = field.map((y) => y.r.kg).filter((v): v is number => v != null);
  if (race.hcap && r.kg && kgs.length >= 4) {
    const max = Math.max(...kgs), min = Math.min(...kgs);
    if (r.kg === max) out.push({ kind: "weight", tone: "info", text: "Top weight: the highest rated in the handicap" });
    else if (r.kg === min && max - min >= 3) out.push({ kind: "weight", tone: "good", text: `Bottom weight: ${(max - r.kg).toFixed(1)}kg less than top weight` });
  }

  // History.
  if (race.lastYear?.horse && race.lastYear.horse.toLowerCase() === r.name.toLowerCase()) out.push({ kind: "history", tone: "good", text: "Won this race last year" });
  else if (race.lastYear?.trainer && r.tn && race.lastYear.trainer.split(" ").pop() === r.tn.split(" ").pop()) out.push({ kind: "history", tone: "info", text: `Trainer won this race last year with ${race.lastYear.horse}` });
  return out;
}

/** One line on why a runner is where it is in the market. */
export function caseSummary(f: Factor[]) {
  const good = f.filter((x) => x.tone === "good").map((x) => x.text.split(":")[0].replace(/^The racecard tipster's top pick$/, "Tipster's pick"));
  return good.slice(0, 3).join(" · ");
}

/* ------------------------------------------------------------------ hit rates */

export type RunMarket = "win" | "place" | "top4" | "top8";
export const RUN_MARKETS: { key: RunMarket; label: string; short: string; n: number }[] = [
  { key: "win", label: "Win", short: "W", n: 1 }, { key: "place", label: "Place (top 3)", short: "P", n: 3 },
  { key: "top4", label: "Top 4", short: "T4", n: 4 }, { key: "top8", label: "Top 8", short: "T8", n: 8 },
];
export type RunWindow = "l5" | "l10" | "l15" | "l30" | "d30" | "d90" | "d180" | "d365" | "all";
export const RUN_WINDOWS: { key: RunWindow; label: string }[] = [
  { key: "l5", label: "L5" }, { key: "l10", label: "L10" }, { key: "l15", label: "L15" }, { key: "l30", label: "L30" },
  { key: "d30", label: "Month" }, { key: "d90", label: "3 mths" }, { key: "d180", label: "6 mths" }, { key: "d365", label: "Year" }, { key: "all", label: "All" },
];
/** Runs that started (non-runners left out), newest first, inside a window counted in runs or days before a date. */
export function runsIn(runs: PastRun[], win: RunWindow, before = Date.now()): PastRun[] {
  const ran = runs.filter(known);
  if (win.startsWith("l")) return ran.slice(0, Number(win.slice(1)));
  if (win === "all") return ran;
  const days = Number(win.slice(1));
  return ran.filter((x) => Date.parse(x[0]) >= before - days * 86400000);
}
/** Did a run land the market: finished within the top n. Falling or pulling up is a miss. */
export const hit = (x: PastRun, m: RunMarket) => x[5] != null && x[5] <= RUN_MARKETS.find((y) => y.key === m)!.n;
/** Racing's shorthand for a run: W won, P placed (2nd or 3rd), N neither. */
export const wpn = (x: PastRun) => (x[5] === 1 ? "W" : x[5] != null && x[5] <= 3 ? "P" : "N");
