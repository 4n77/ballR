/**
 * Darts model. One number drives the match: the chance player 1 wins any leg, `q`. It is solved so the
 * match-win chance matches a blend of the bookmakers' prices (margin removed), the feed's ELO chance and
 * a stats read from the two players' recent averages. From `q` every result market follows exactly:
 * sets, legs, correct scores, handicaps, totals and the first set.
 *
 * Scoring props use each player's recent rate per leg (180s, 140+, 100+), times the legs this match
 * should run. Averages and checkout % come from recent matches, weighted to the newest. Highest
 * checkout uses each player's own recent highest checkouts. Only the match winner has real prices;
 * everything else is the model's fair price.
 */
import { gradeProp, type GradeResult } from "@/stats/grade";
import { phi } from "@/stats/engine";
import { isSets, raceLegs, type DartsWorld, type PlayerMatch, type RawFixture, type StatRow } from "./world";

export interface BookPrice { best: number; by: string; median: number; books: number; implied: number }
export interface DOutcome { key: string; label: string; p: number; fair: number; line?: number; book?: BookPrice; ev?: number }
export type DGroup = "Result" | "Sets" | "Legs" | "180s" | "Checkouts" | "Averages";
export const D_GROUPS: DGroup[] = ["Result", "Sets", "Legs", "180s", "Checkouts", "Averages"];
export interface DMarket { id: string; group: DGroup; title: string; note?: string; outcomes: DOutcome[]; lined?: boolean }

/* ---------------------------------------------------------------- books */

const GLOBAL = new Set(["bet365", "pinnacle", "betfair", "williamhill", "unibet", "888sport", "betway", "betvictor", "paddypower", "skybet", "ladbrokes", "coral", "1xbet", "betsson", "bwin", "marathonbet", "10bet", "betmgm", "draftkings", "fanduel", "sportsbet", "tab", "neds", "pointsbet", "betano"]);
const PRETTY: Record<string, string> = { "888sport": "888sport", "10bet": "10bet", bwin: "bwin", "1xbet": "1xBet", tab: "TAB", unibet: "Unibet", betway: "Betway", betsson: "Betsson", bet365: "bet365" };
const bkey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const SKIP = /consensus|average|oddssafari/i;
const pretty = (s: string) => PRETTY[bkey(s)] ?? s;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };

/** Best price among the big books (any real book if none of them), the median and how many priced it. */
function bookPrice(list: { by: string; p: number }[]): BookPrice | undefined {
  const real = list.filter((x) => !SKIP.test(x.by) && x.p > 1);
  if (!real.length) return undefined;
  const big = real.filter((x) => GLOBAL.has(bkey(x.by)));
  const pool = big.length ? big : real;
  const b = pool.reduce((a, c) => (c.p > a.p ? c : a));
  const med = median(real.map((x) => x.p));
  return { best: b.p, by: pretty(b.by), median: med, books: real.length, implied: 1 / med };
}

/** The books' chance for player 1, margin removed book by book, then the median. */
export function marketP1(f: RawFixture) {
  const fair = (b: RawFixture["books"][number]) => (1 / b[1]) / (1 / b[1] + 1 / b[2]);
  const ok = f.books.filter((b) => b[1] > 1 && b[2] > 1);
  const real = ok.filter((b) => !SKIP.test(b[0]));
  // With no bookmaker yet, the market consensus still tells us the chance (it is never shown as a price to take).
  const ps = (real.length ? real : ok).map(fair);
  return ps.length ? median(ps) : null;
}

/* ---------------------------------------------------------------- races */

const comb = (n: number, k: number) => { let c = 1; for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i; return c; };
/** Chance the q side wins a race to n. */
export function race(n: number, q: number) {
  let s = 0;
  for (let k = 0; k < n; k++) s += comb(n - 1 + k, k) * q ** n * (1 - q) ** k;
  return s;
}
/** Every final score of a race to n: [a, b, chance]. */
export function raceScores(n: number, q: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let k = 0; k < n; k++) {
    const c = comb(n - 1 + k, k);
    out.push([n, k, c * q ** n * (1 - q) ** k]);
    out.push([k, n, c * (1 - q) ** n * q ** k]);
  }
  return out;
}

export interface Format { sets: boolean; nSets: number; nLegs: number; label: string }
export function formatOf(f: { bs: number | null; bl: number | null }): Format {
  const sets = isSets(f);
  const nLegs = Math.ceil((f.bl ?? (sets ? 5 : 11)) / 2);
  const nSets = sets ? Math.ceil((f.bs ?? 1) / 2) : 1;
  return { sets, nSets, nLegs, label: sets ? `First to ${nSets} sets · sets first to ${nLegs} legs` : `First to ${nLegs} legs` };
}
const matchP = (fm: Format, q: number) => (fm.sets ? race(fm.nSets, race(fm.nLegs, q)) : race(fm.nLegs, q));

/** The leg chance that gives this match chance, by bisection. */
function solveQ(fm: Format, p: number) {
  let lo = 0.01, hi = 0.99;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (matchP(fm, mid) < p) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/** Final scores with total legs: sets (or legs) for each side, total legs, chance. */
function scoreDist(fm: Format, q: number) {
  if (!fm.sets) return raceScores(fm.nLegs, q).map(([a, b, p]) => ({ a, b, legs: a + b, p }));
  const set = raceScores(fm.nLegs, q).map(([a, b, p]) => ({ w: a > b ? 0 : 1, legs: a + b, p }));
  // State: sets each, and total legs so far.
  let states = new Map<string, number>([["0|0|0", 1]]);
  const done: { a: number; b: number; legs: number; p: number }[] = [];
  for (let step = 0; step < 2 * fm.nSets; step++) {
    const next = new Map<string, number>();
    for (const [k, p] of states) {
      const [a, b, l] = k.split("|").map(Number);
      for (const s of set) {
        const na = a + (s.w === 0 ? 1 : 0), nb = b + (s.w === 1 ? 1 : 0), nl = l + s.legs, np = p * s.p;
        if (na === fm.nSets || nb === fm.nSets) done.push({ a: na, b: nb, legs: nl, p: np });
        else { const kk = `${na}|${nb}|${nl}`; next.set(kk, (next.get(kk) ?? 0) + np); }
      }
    }
    states = next;
    if (!states.size) break;
  }
  return done;
}

/* ---------------------------------------------------------------- player form */

export interface Form {
  n: number;
  avg: number; avgSd: number; co: number; coSd: number;
  /** Per leg. */
  r180: number; r140: number; r100: number;
  hc: number[];
  /** Share of matches with a 170 finish. */
  p170: number;
  legsShare: number;
}

/** Recent form with stats, newest weighted most (each match back counts 0.92 as much), pulled to the league when the sample is thin. */
export function formOf(w: DartsWorld, id: number, before = Infinity): Form {
  const L = w.league;
  const list = (w.byPlayer.get(id) ?? []).filter((m) => m.stats && m.t < before).slice(0, 30);
  let ws = 0, avg = 0, co = 0, wc = 0, nc = 0, l180 = 0, l140 = 0, l100 = 0, legs = 0, share = 0;
  list.forEach((m, i) => {
    const k = 0.92 ** i, s = m.stats!;
    ws += k; avg += k * s[0]; if (s[1] != null) { co += k * s[1]; wc += k; nc++; } l180 += k * s[2]; l140 += k * s[3]; l100 += k * s[4]; legs += k * m.legs;
    share += k * (m.for / Math.max(1, m.for + m.against));
  });
  const n = list.length, prior = 3;
  const sh = (x: number, base: number) => (ws ? (x / ws * n + base * prior) / (n + prior) : base);
  const sdOf = (xs: number[], floor: number) => { if (xs.length < 3) return floor * 1.3; const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.max(floor, Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1))); };
  const per = (x: number, base: number) => (legs > 0 ? (x / legs * n + base * prior) / (n + prior) : base);
  const p = w.players.get(id);
  return {
    n,
    avg: sh(avg, p?.avg ?? L.avg), avgSd: sdOf(list.map((m) => m.stats![0]), 3),
    co: wc ? (co / wc * nc + (p?.co ?? L.co) * prior) / (nc + prior) : p?.co ?? L.co,
    coSd: sdOf(list.flatMap((m) => (m.stats![1] == null ? [] : [m.stats![1]])), 6),
    r180: per(l180, L.per180), r140: per(l140, L.per140), r100: per(l100, L.per100),
    hc: list.map((m) => m.stats![5]).filter((x) => x > 0),
    p170: (list.filter((m) => m.stats![5] === 170).length + L.p170 * 10) / (n + 10),
    legsShare: ws ? share / ws : 0.5,
  };
}

/* ---------------------------------------------------------------- counts */

/** Negative binomial pmf with mean mu and size r (more spread than Poisson). */
function nbPmf(mu: number, r: number, max: number) {
  const out: number[] = [];
  const pr = r / (r + mu);
  let v = pr ** r;
  for (let k = 0; k <= max; k++) {
    out.push(v);
    v = v * ((k + r) / (k + 1)) * (1 - pr);
  }
  return out;
}
const tailOver = (pmf: number[], line: number) => pmf.reduce((a, p, k) => (k > line ? a + p : a), 0);
const SIZE = { 180: 9, 140: 12, 100: 14 } as const;

/** Bookie-style half-point: closest to a 49% over. */
function halfLine(over: (l: number) => number, centre: number, step = 1) {
  let best = Math.max(0.5, Math.round(centre) - 0.5), gap = Infinity;
  for (let l = Math.max(0.5, Math.floor(centre) - 4.5); l <= centre + 5; l += step) {
    const g = Math.abs(over(l) - 0.49);
    if (g < gap) { gap = g; best = l; }
  }
  return best;
}

/* ---------------------------------------------------------------- the model */

export interface DModel {
  f: RawFixture;
  fm: Format;
  q: number;
  p1: number;
  sources: { market: number | null; elo: number | null; stats: number };
  forms: [Form, Form];
  expLegs: number;
  markets: DMarket[];
}

const out = (key: string, label: string, p: number, extra: Partial<DOutcome> = {}): DOutcome => ({ key, label, p, fair: p > 0 ? 1 / p : Infinity, ...extra });
const withEv = (o: DOutcome) => (o.book ? { ...o, ev: o.p * o.book.median - 1 } : o);

export function dartsModel(w: DartsWorld, f: RawFixture): DModel {
  const fm = formatOf(f);
  const before = f.st === "finished" ? f.t : Infinity;
  const forms: [Form, Form] = [formOf(w, f.p[0], before), formOf(w, f.p[1], before)];
  const qStats = Math.min(0.92, Math.max(0.08, 0.5 + w.legSlope * (forms[0].avg - forms[1].avg)));
  const sStats = matchP(fm, qStats);
  const market = marketP1(f);
  const elo = f.pred ? f.pred[0] / 100 : null;
  const parts: [number | null, number][] = market != null ? [[market, 0.7], [elo, 0.15], [sStats, 0.15]] : [[elo, 0.5], [sStats, 0.5]];
  const tw = parts.filter(([x]) => x != null).reduce((a, [, k]) => a + k, 0);
  const p1 = parts.filter(([x]) => x != null).reduce((a, [x, k]) => a + x! * k, 0) / tw;
  const q = solveQ(fm, p1);
  const dist = scoreDist(fm, q);
  const expLegs = dist.reduce((a, d) => a + d.legs * d.p, 0);
  const markets: DMarket[] = [];
  const P = (pred: (d: (typeof dist)[number]) => boolean) => dist.reduce((a, d) => (pred(d) ? a + d.p : a), 0);
  const unit = fm.sets ? "sets" : "legs";

  // Match winner, with every real book.
  const b1 = bookPrice(f.books.map((b) => ({ by: b[0], p: b[1] })));
  const b2 = bookPrice(f.books.map((b) => ({ by: b[0], p: b[2] })));
  markets.push({ id: "ml", group: "Result", title: "Match winner", outcomes: [withEv(out("p1", "{1}", p1, { book: b1 })), withEv(out("p2", "{2}", 1 - p1, { book: b2 }))] });

  // Correct score and winning margin.
  const n = fm.sets ? fm.nSets : fm.nLegs;
  const cs: DOutcome[] = [];
  for (let k = 0; k < n; k++) cs.push(out(`cs${n}-${k}`, `{1} ${n}-${k}`, P((d) => d.a === n && d.b === k)));
  for (let k = n - 1; k >= 0; k--) cs.push(out(`cs${k}-${n}`, `{2} ${n}-${k}`, P((d) => d.a === k && d.b === n)));
  markets.push({ id: "cs", group: fm.sets ? "Sets" : "Legs", title: `Correct score (${unit})`, outcomes: cs });
  const wm: DOutcome[] = [];
  for (const side of [0, 1] as const) for (let mgn = 1; mgn <= n; mgn++) {
    const p = P((d) => (side === 0 ? d.a - d.b : d.b - d.a) === mgn);
    if (p > 0.001) wm.push(out(`wm${side}-${mgn}`, `{${side + 1}} by ${mgn}`, p));
  }
  markets.push({ id: "wm", group: fm.sets ? "Sets" : "Legs", title: `Winning margin (${unit})`, outcomes: wm });

  // Handicaps on sets (or legs), both ways.
  const hc: DOutcome[] = [];
  for (let l = 1.5; l < n; l += 1) {
    const p1c = P((d) => d.a - d.b > l), p2c = P((d) => d.b - d.a > l);
    hc.push(out(`h1-${l}`, `{1} -${l}`, p1c, { line: -l }), out(`h2+${l}`, `{2} +${l}`, 1 - p1c, { line: l }));
    hc.push(out(`h2-${l}`, `{2} -${l}`, p2c, { line: -l }), out(`h1+${l}`, `{1} +${l}`, 1 - p2c, { line: l }));
  }
  if (hc.length) markets.push({ id: "hc", group: fm.sets ? "Sets" : "Legs", title: `${fm.sets ? "Set" : "Leg"} handicap`, outcomes: hc, lined: true });

  // Total sets.
  if (fm.sets) {
    const ts: DOutcome[] = [];
    for (let l = n + 0.5; l < 2 * n - 1; l += 1) { const p = P((d) => d.a + d.b > l); ts.push(out(`ts-o${l}`, `Over ${l}`, p, { line: l }), out(`ts-u${l}`, `Under ${l}`, 1 - p, { line: l })); }
    markets.push({ id: "ts", group: "Sets", title: "Total sets", outcomes: ts, lined: true });
  }

  // Total legs: the lines nearest even money.
  {
    const legsMed = halfLine((l) => P((d) => d.legs > l), expLegs);
    const tl: DOutcome[] = [];
    for (let l = Math.max(fm.nLegs + 0.5, legsMed - (fm.sets ? 4 : 2)); l <= legsMed + (fm.sets ? 4 : 2); l += fm.sets ? 2 : 1) {
      const p = P((d) => d.legs > l);
      tl.push(out(`tl-o${l}`, `Over ${l}`, p, { line: l }), out(`tl-u${l}`, `Under ${l}`, 1 - p, { line: l }));
    }
    markets.push({ id: "tl", group: "Legs", title: "Total legs", note: fm.sets ? "Across every set" : undefined, outcomes: tl, lined: true });
  }

  // First set.
  if (fm.sets) {
    const set = raceScores(fm.nLegs, q);
    const ps = race(fm.nLegs, q);
    markets.push({ id: "s1", group: "Sets", title: "To win the 1st set", outcomes: [out("s1-1", "{1}", ps), out("s1-2", "{2}", 1 - ps)] });
    const sl: DOutcome[] = [];
    for (let l = fm.nLegs + 0.5; l < 2 * fm.nLegs - 1; l += 1) { const p = set.reduce((a, [x, y, pp]) => (x + y > l ? a + pp : a), 0); sl.push(out(`s1l-o${l}`, `Over ${l} legs`, p, { line: l }), out(`s1l-u${l}`, `Under ${l} legs`, 1 - p, { line: l })); }
    markets.push({ id: "s1legs", group: "Sets", title: "1st set total legs", outcomes: sl, lined: true });
    markets.push({ id: "s1cs", group: "Sets", title: "1st set correct score", outcomes: set.map(([a, b, p]) => out(`s1cs${a}-${b}`, a > b ? `{1} ${a}-${b}` : `{2} ${b}-${a}`, p)) });
  }

  // First leg of the match: the leg chance itself.
  markets.push({ id: "leg1", group: "Legs", title: "1st leg winner", note: "Who throws first isn't known, so this is the leg chance with the throw evened out", outcomes: [out("l1-1", "{1}", q), out("l1-2", "{2}", 1 - q)] });

  // 180s: rate per leg times the legs he should play (both play every leg).
  const mu = [forms[0].r180 * expLegs, forms[1].r180 * expLegs];
  const max = Math.ceil((mu[0] + mu[1]) * 3 + 15);
  const pm = [nbPmf(mu[0], SIZE[180], max), nbPmf(mu[1], SIZE[180], max)];
  let more1 = 0, tie = 0;
  for (let a = 0; a <= max; a++) for (let b = 0; b <= max; b++) { const pp = pm[0][a] * pm[1][b]; if (a > b) more1 += pp; else if (a === b) tie += pp; }
  markets.push({ id: "m180", group: "180s", title: "Most 180s", outcomes: [out("m1", "{1}", more1), out("mt", "Tie", tie), out("m2", "{2}", 1 - more1 - tie)] });
  const tot = nbPmf(mu[0] + mu[1], SIZE[180] * 1.6, max * 2);
  const tLine = halfLine((l) => tailOver(tot, l), mu[0] + mu[1]);
  const t180: DOutcome[] = [];
  for (let l = Math.max(0.5, tLine - 2); l <= tLine + 2; l += 1) { const p = tailOver(tot, l); t180.push(out(`t180-o${l}`, `Over ${l}`, p, { line: l }), out(`t180-u${l}`, `Under ${l}`, 1 - p, { line: l })); }
  markets.push({ id: "t180", group: "180s", title: "Total 180s", outcomes: t180, lined: true });
  for (const i of [0, 1] as const) {
    const ln = halfLine((l) => tailOver(pm[i], l), mu[i]);
    const o: DOutcome[] = [];
    for (let l = Math.max(0.5, ln - 1); l <= ln + 1; l += 1) { const p = tailOver(pm[i], l); o.push(out(`p180${i}-o${l}`, `Over ${l}`, p, { line: l }), out(`p180${i}-u${l}`, `Under ${l}`, 1 - p, { line: l })); }
    markets.push({ id: `p180-${i}`, group: "180s", title: `{${i + 1}} total 180s`, outcomes: o, lined: true });
  }
  // 180s handicap, two way at the half-point nearest even.
  {
    const diff = new Map<number, number>();
    for (let a = 0; a <= max; a++) for (let b = 0; b <= max; b++) diff.set(a - b, (diff.get(a - b) ?? 0) + pm[0][a] * pm[1][b]);
    const over = (l: number) => [...diff].reduce((s, [d, p]) => (d > l ? s + p : s), 0);
    const centre = mu[0] - mu[1];
    const base = Math.round(centre) + (centre >= Math.round(centre) ? 0.5 : -0.5);
    const o: DOutcome[] = [];
    for (const l of [base - 1, base, base + 1]) {
      const p = over(l);
      const lab = (x: number) => (x > 0 ? `+${x}` : `${x}`);
      o.push(out(`h180-1${l}`, `{1} ${lab(-l)}`, p, { line: -l }), out(`h180-2${l}`, `{2} ${lab(l)}`, 1 - p, { line: l }));
    }
    markets.push({ id: "h180", group: "180s", title: "180s handicap", outcomes: o, lined: true });
  }

  // Highest checkout: each player's recent highest checkouts against each other.
  const [h1, h2] = [forms[0].hc, forms[1].hc];
  if (h1.length >= 3 && h2.length >= 3) {
    let a = 0, t = 0;
    for (const x of h1) for (const y of h2) { if (x > y) a++; else if (x === y) t++; }
    const nn = h1.length * h2.length;
    const pt = Math.max(0.03, t / nn), pa = (a / nn) * (1 - pt) / Math.max(0.01, 1 - t / nn);
    markets.push({ id: "hco", group: "Checkouts", title: "Highest checkout", note: "From their recent highest checkouts", outcomes: [out("hc1", "{1}", pa), out("hct", "Tie", pt), out("hc2", "{2}", 1 - pa - pt)] });
    // Match highest checkout over a line: the higher of the two.
    const cdf = (xs: number[], l: number) => (xs.filter((x) => x <= l).length + 0.5) / (xs.length + 1);
    const lines = [80.5, 100.5, 120.5, 140.5];
    markets.push({ id: "hcl", group: "Checkouts", title: "Highest checkout in the match", outcomes: lines.flatMap((l) => { const p = 1 - cdf(h1, l) * cdf(h2, l); return [out(`hcl-o${l}`, `Over ${l}`, p, { line: l }), out(`hcl-u${l}`, `Under ${l}`, 1 - p, { line: l })]; }), lined: true });
  }
  // A 170 checkout: each player's rate a match, scaled to this match's length against his usual.
  {
    const usual = (id: number) => { const l = (w.byPlayer.get(id) ?? []).filter((m) => m.stats).slice(0, 30); return l.length ? l.reduce((s, m) => s + m.legs, 0) / l.length : expLegs; };
    const r = [0, 1].map((i) => 1 - (1 - forms[i].p170) ** (expLegs / Math.max(4, usual(f.p[i]))));
    const p = 1 - (1 - r[0]) * (1 - r[1]);
    markets.push({ id: "170", group: "Checkouts", title: "170 checkout in the match", outcomes: [out("170y", "Yes", p), out("170n", "No", 1 - p)] });
  }

  // Averages: normal around the recent average, tighter in a longer match.
  for (const i of [0, 1] as const) {
    const fo = forms[i];
    const sd = fo.avgSd * Math.sqrt(Math.max(0.5, Math.min(2, 12 / Math.max(5, expLegs))));
    const over = (l: number) => 1 - phi((l - fo.avg) / sd);
    const ln = halfLine(over, fo.avg);
    const o: DOutcome[] = [];
    for (let l = ln - 2; l <= ln + 2; l += 1) o.push(out(`avg${i}-o${l}`, `Over ${l}`, over(l), { line: l }), out(`avg${i}-u${l}`, `Under ${l}`, 1 - over(l), { line: l }));
    markets.push({ id: `avg-${i}`, group: "Averages", title: `{${i + 1}} 3-dart average`, outcomes: o, lined: true });
  }
  {
    const diff = forms[0].avg - forms[1].avg, sd = Math.hypot(forms[0].avgSd, forms[1].avgSd);
    const p = 1 - phi(-diff / sd);
    markets.push({ id: "hiavg", group: "Averages", title: "Higher match average", outcomes: [out("ha1", "{1}", p), out("ha2", "{2}", 1 - p)] });
  }

  return { f, fm, q, p1, sources: { market, elo, stats: sStats }, forms, expLegs, markets };
}

/* ---------------------------------------------------------------- player props */

export type DStat = "avg" | "180" | "co" | "hc" | "140" | "100";
export const D_STATS: { id: DStat; label: string; short: string; idx: number; count: boolean }[] = [
  { id: "avg", label: "3-dart average", short: "Avg", idx: 0, count: false },
  { id: "180", label: "180s", short: "180s", idx: 2, count: true },
  { id: "co", label: "Checkout %", short: "CO%", idx: 1, count: false },
  { id: "hc", label: "Highest checkout", short: "High CO", idx: 5, count: false },
  { id: "140", label: "140+ visits", short: "140+", idx: 3, count: true },
  { id: "100", label: "100+ visits", short: "100+", idx: 4, count: true },
];
/** The stat from a row; checkout % is missing in some matches (null). */
export const statVal = (s: StatRow, stat: DStat) => s[D_STATS.find((x) => x.id === stat)!.idx];
export const hasStat = (s: StatRow | null, stat: DStat) => !!s && statVal(s, stat) != null;

export interface DProp {
  f: RawFixture; player: number; opp: number; stat: DStat;
  line: number; projection: number; pOver: number;
  /** His values, newest first, from matches with stats. Counts are scaled to this match's expected legs. */
  vals: number[];
  scaled: boolean;
  hist: PlayerMatch[];
  grades: { over: GradeResult; under: GradeResult };
  streak: number;
}

/** Chance of going over a line for one stat, from the model's distribution for this match. */
export function overChance(m: DModel, i: 0 | 1, stat: DStat, line: number): { p: number; projection: number } {
  const fo = m.forms[i];
  if (stat === "avg" || stat === "co") {
    const mean = stat === "avg" ? fo.avg : fo.co, base = stat === "avg" ? fo.avgSd : fo.coSd;
    const sd = base * Math.sqrt(Math.max(0.5, Math.min(2, 12 / Math.max(5, m.expLegs))));
    return { p: 1 - phi((line - mean) / sd), projection: mean };
  }
  if (stat === "hc") {
    const xs = fo.hc;
    const p = xs.length ? (xs.filter((x) => x > line).length + 0.5) / (xs.length + 1) : 0.5;
    const s = [...xs].sort((a, b) => a - b);
    return { p, projection: s.length ? s[Math.floor(s.length / 2)] : 0 };
  }
  const rate = stat === "180" ? fo.r180 : stat === "140" ? fo.r140 : fo.r100;
  const mu = rate * m.expLegs;
  const pmf = nbPmf(mu, SIZE[stat], Math.ceil(mu * 4 + 20));
  return { p: tailOver(pmf, line), projection: mu };
}

/** Players in the coming matches, best season average first: rank 1 is the toughest opponent. */
const fieldCache = new WeakMap<DartsWorld, number[]>();
function fieldOf(w: DartsWorld) {
  let f = fieldCache.get(w);
  if (!f) {
    const ids = new Set(w.fixtures.filter((x) => x.st !== "finished").flatMap((x) => x.p));
    f = [...ids].filter((id) => w.players.get(id)?.avg).sort((a, b) => w.players.get(b)!.avg! - w.players.get(a)!.avg!);
    fieldCache.set(w, f);
  }
  return f;
}

export function dartsProps(w: DartsWorld, m: DModel): DProp[] {
  const res: DProp[] = [];
  const field = fieldOf(w);
  for (const i of [0, 1] as const) {
    const id = m.f.p[i], opp = m.f.p[1 - i];
    // A strong opponent ends legs sooner, so he gets fewer visits: fewer 180s, 140s and 100s. His own average barely moves.
    const n = Math.max(2, field.length), at = field.indexOf(opp);
    const oppRank = at < 0 ? Math.round(n / 2) : at + 1;
    const oppAvg = w.players.get(opp)?.avg;
    const all = (w.byPlayer.get(id) ?? []).filter((x) => x.stats && (m.f.st !== "finished" || x.t < m.f.t));
    for (const s of D_STATS) {
      const hist = all.filter((x) => hasStat(x.stats, s.id));
      // A legs match runs about 10 legs, a world championship sets match over 20: counts are scaled to this one.
      const vals = hist.map((x) => (s.count ? scaleTo(statVal(x.stats!, s.id)!, x.legs, m.expLegs) : statVal(x.stats!, s.id)!));
      if (vals.length < 3) continue;
      const centre = overChance(m, i, s.id, 0).projection;
      const line = s.id === "hc" ? halfLine((l) => overChance(m, i, "hc", l).p, centre, 5) : halfLine((l) => overChance(m, i, s.id, l).p, centre);
      const { p, projection } = overChance(m, i, s.id, line);
      const h2h = hist.filter((x) => x.opp === opp).map((x) => statVal(x.stats!, s.id)!);
      const counts = s.count && at >= 0;
      const where = oppRank <= n / 2 ? `${ordinal(oppRank)} best` : `${ordinal(n + 1 - oppRank)} weakest`;
      const matchupText = !oppAvg ? "No season average for the opponent, so no matchup read."
        : counts ? `${shortName(w, opp)} averages ${oppAvg.toFixed(1)}, the ${where} of ${n} players this week. ${oppRank <= n / 2 ? "A strong opponent ends legs sooner, so fewer visits for him." : "A weaker opponent leaves legs open longer, so more visits for him."}`
        : `${shortName(w, opp)} averages ${oppAvg.toFixed(1)} (${where} of ${n}). The opponent barely moves this stat.`;
      const grade = (side: "over" | "under") => gradeProp({
        side, line, vals, pSide: side === "over" ? p : 1 - p, projection, h2h: h2h.length ? h2h : undefined,
        oppRank: counts ? n + 1 - oppRank : Math.round((n + 1) / 2), nTeams: n, statName: s.label.toLowerCase(), matchupText,
      });
      let streak = 0;
      for (const v of vals) { if (v > line && streak >= 0) streak++; else if (v < line && streak <= 0) streak--; else break; }
      res.push({ f: m.f, player: id, opp, stat: s.id, line, projection, pOver: p, vals, scaled: s.count, hist, grades: { over: grade("over"), under: grade("under") }, streak });
    }
  }
  return res;
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const shortName = (w: DartsWorld, id: number) => { const n = w.players.get(id)?.n.trim().split(/\s+/) ?? []; return n.length > 1 ? n.slice(1).join(" ") : n[0] ?? "They"; };

/** A count from a match of `legs` legs, scaled to one of `to` legs, rounded to a whole number. */
export const scaleTo = (v: number, legs: number, to: number) => Math.round(v * to / Math.max(1, legs));

/** Same format as this match: sets matches with sets matches, legs with legs. */
export const sameFormat = (f: RawFixture, x: PlayerMatch) => x.sets === isSets(f);
export const avgLegs = raceLegs;
