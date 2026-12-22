import type { App, PlayerStatKey, RawFixture } from "./types";
import type { SoccerWorld } from "./world";
import {
  atLeast, convolve, countPmf, handicap, margins, over, poissonPmf, scoreMatrix, settleChance, settleEv, settleFair, where,
  type Settle,
} from "./math";

/* ------------------------------------------------------------------ types */

/** Known names, lower case without country or domain, as people say them. */
const BOOK_NAMES: Record<string, string> = {
  bet365: "bet365", betfair: "Betfair", fanatics: "Fanatics", draftkings: "DraftKings", betonline: "BetOnline", bovada: "Bovada",
  unibet: "Unibet", unibetuk: "Unibet", paddypower: "Paddy Power", marathonbet: "Marathonbet", tipico: "Tipico", betinasia: "BetInAsia",
  "888sport": "888sport", betmgm: "BetMGM", skybet: "Sky Bet", ggbet: "GGBet", bwin: "bwin", "bets.io": "Bets.io",
};
/** A bookmaker's short name: "Betfair Exchange", "bet365.us" and "Unibet (NL)" become Betfair, bet365 and Unibet. */
export function shortBook(name: string): string {
  const raw = name.trim();
  if (/^bets\.io$/i.test(raw)) return "Bets.io";
  const base = raw.replace(/\s*\([^)]*\)\s*$/, "").replace(/\s+(exchange|sportsbook)$/i, "").replace(/\.(com|us|it|es|fr|pt|uk|co\.uk|io)$/i, "").trim();
  return BOOK_NAMES[base.toLowerCase()] ?? base;
}

export interface BookPrice { best: number; by: string; median: number; books: number; implied: number }

export interface Outcome {
  key: string;
  label: string;
  /** Chance it wins (pushes left out for handicaps). */
  p: number;
  fair: number;
  line?: number;
  book?: BookPrice;
  /** Expected return at the typical (median) book price, 0.05 = 5% edge. */
  ev?: number;
  settle?: Settle;
}

export interface Market {
  id: string;
  group: MarketGroup;
  title: string;
  outcomes: Outcome[];
  /** Outcomes come in rows by line (handicaps, totals). */
  lined?: boolean;
}

export type MarketGroup = "Result" | "Goals" | "Halves" | "Corners" | "Cards" | "Penalty" | "Score";
export const GROUPS: MarketGroup[] = ["Result", "Goals", "Halves", "Corners", "Cards", "Penalty", "Score"];

export interface MatchModel {
  fixture: RawFixture;
  lh: number; la: number; // expected goals
  ch: number; ca: number; // expected corners
  yh: number; ya: number; // expected yellows
  pen: number; // chance of a penalty
  refName: string | null;
  markets: Market[];
}

/* ------------------------------------------------------------------ book prices */

type Book = RawFixture["odds"];

/** Price for one outcome, with the no-vig chance from the median prices of its market and line. */
function price(odds: Book, market: string, key: string, siblings: string[]): BookPrice | undefined {
  const m = odds[market];
  const o = m?.[key];
  if (!o) return undefined;
  const inv = siblings.map((k) => m[k]?.[2]).filter((x): x is number => !!x && x > 1).map((x) => 1 / x);
  const total = inv.length === siblings.length ? inv.reduce((a, b) => a + b, 0) : 0;
  return { best: o[0], by: shortBook(o[1]), median: o[2], books: o[3], implied: total ? 1 / o[2] / total : 1 / o[2] };
}

const fmtLine = (x: number) => (x > 0 ? `+${x}` : `${x}`);
const fair = (p: number) => (p > 0 ? 1 / p : Infinity);

function outcome(key: string, label: string, p: number, book?: BookPrice, line?: number): Outcome {
  return { key, label, p, fair: fair(p), line, book, ev: book && book.books >= MIN_BOOKS ? p * book.median - 1 : undefined };
}

function hcOutcome(key: string, label: string, s: Settle, line: number, book?: BookPrice): Outcome {
  return { key, label, p: settleChance(s), fair: settleFair(s), line, book, settle: s, ev: book && book.books >= MIN_BOOKS ? settleEv(s, book.median) : undefined };
}

/** Lines the books price for a market, read from keys such as "over@9.5" or "HOME@-0.25". */
function bookLines(odds: Book, market: string): number[] {
  return [...new Set(Object.keys(odds[market] ?? {}).map((k) => Number(k.split("@")[1])).filter((x) => Number.isFinite(x)))];
}

/* ------------------------------------------------------------------ match model */

/** Share of the market's view in the expected goals of a priced match. */
export const MARKET_WEIGHT = 0.85;
/** An edge needs at least this many bookmakers on the line, so one stale outlier price can't make one. */
const MIN_BOOKS = 3;

/**
 * Expected goals the bookmakers imply: the home and away scoring rates whose score grid best
 * matches the no-vig win-draw-win and over/under 2.5 chances. Null without both markets.
 */
function marketGoals(odds: Book): [number, number] | null {
  const r = odds["1x2"];
  const t = odds["over_under_25"];
  if (!r?.HOME || !r.DRAW || !r.AWAY || !t?.["over@2.5"] || !t["under@2.5"]) return null;
  const inv = [r.HOME[2], r.DRAW[2], r.AWAY[2]].map((x) => 1 / x);
  const s = inv.reduce((a, b) => a + b, 0);
  const [ph, pd] = inv.map((x) => x / s);
  const o = 1 / t["over@2.5"][2] / (1 / t["over@2.5"][2] + 1 / t["under@2.5"][2]);
  let best: [number, number] = [1.3, 1.1];
  let err = Infinity;
  const fit = (step: number, lo: [number, number], hi: [number, number]) => {
    for (let a = lo[0]; a <= hi[0]; a += step) for (let b = lo[1]; b <= hi[1]; b += step) {
      const m = scoreMatrix(a, b);
      const e = (where(m, (i, j) => i > j) - ph) ** 2 + (where(m, (i, j) => i === j) - pd) ** 2 + (where(m, (i, j) => i + j > 2.5) - o) ** 2;
      if (e < err) { err = e; best = [a, b]; }
    }
  };
  fit(0.1, [0.2, 0.2], [4, 4]);
  fit(0.02, [Math.max(0.1, best[0] - 0.1), Math.max(0.1, best[1] - 0.1)], [best[0] + 0.1, best[1] + 0.1]);
  return best;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function matchModel(w: SoccerWorld, f: RawFixture): MatchModel {
  const L = w.lg.get(f.l) ?? w.all;
  const one = { n: 0, att: 1, def: 1, cFor: 1, cAg: 1, yFor: 1, yAg: 1, sFor: 1, sAg: 1, penW: 1, penC: 1, redF: 1 };
  const H = w.ratings.get(f.h) ?? one;
  const A = w.ratings.get(f.a) ?? one;
  const home = w.teams.get(f.h)?.name ?? "Home";
  const away = w.teams.get(f.a)?.name ?? "Away";

  // Goals: league rate by venue times attack and defence ratings, blended with Bzzoiro's own
  // forecast (which leans on the market) where there is one.
  // Goals: the season ratings give each side's expected goals. Where bookmakers price the match,
  // their prices carry injuries, news and squad strength the box scores can't, so the final figure
  // leans on the goals the market implies and the ratings move it from there.
  let lh = L.hg * H.att * A.def;
  let la = L.ag * A.att * H.def;
  const mkt = marketGoals(f.odds ?? {});
  if (mkt) {
    lh = MARKET_WEIGHT * mkt[0] + (1 - MARKET_WEIGHT) * lh;
    la = MARKET_WEIGHT * mkt[1] + (1 - MARKET_WEIGHT) * la;
  } else if (f.pred?.xg?.[0] && f.pred?.xg?.[1]) {
    lh = 0.5 * lh + 0.5 * f.pred.xg[0];
    la = 0.5 * la + 0.5 * f.pred.xg[1];
  }
  lh = clamp(lh, 0.15, 4.5);
  la = clamp(la, 0.15, 4.5);

  // Referee: his yellows a game against the league's, pulled towards average on few games.
  const ref = f.ref ? w.refs[f.ref] : undefined;
  const lgY = L.hy + L.ay;
  const refF = ref && lgY ? clamp((ref.y * ref.m + lgY * 15) / (ref.m + 15) / lgY, 0.7, 1.4) : 1;
  const ch = L.hc * H.cFor * A.cAg;
  const ca = L.ac * A.cFor * H.cAg;
  const yh = L.hy * H.yFor * A.yAg * refF;
  const ya = L.ay * A.yFor * H.yAg * refF;
  const redL = L.red * (ref && ref.m >= 8 && L.red ? clamp(ref.r / L.red, 0.6, 1.6) : 1);
  const penL = L.pens * (H.penW * A.penC + A.penW * H.penC);

  const odds = f.odds ?? {};
  const M = scoreMatrix(lh, la);
  const D = margins(M);
  const markets: Market[] = [];
  const add = (m: Market) => markets.push(m);

  /* ---------------- Result */
  const pH = where(M, (i, j) => i > j);
  const pD = where(M, (i, j) => i === j);
  const pA = where(M, (i, j) => i < j);
  const s1x2 = ["HOME", "DRAW", "AWAY"];
  add({ id: "1x2", group: "Result", title: "Win-draw-win", outcomes: [
    outcome("HOME", home, pH, price(odds, "1x2", "HOME", s1x2)),
    outcome("DRAW", "Draw", pD, price(odds, "1x2", "DRAW", s1x2)),
    outcome("AWAY", away, pA, price(odds, "1x2", "AWAY", s1x2)),
  ] });
  const sdc = ["1X", "12", "X2"];
  add({ id: "dc", group: "Result", title: "Double chance", outcomes: [
    outcome("1X", `${home} or draw`, pH + pD, price(odds, "double_chance", "1X", sdc)),
    outcome("12", `${home} or ${away}`, pH + pA, price(odds, "double_chance", "12", sdc)),
    outcome("X2", `Draw or ${away}`, pD + pA, price(odds, "double_chance", "X2", sdc)),
  ] });
  add({ id: "dnb", group: "Result", title: "Draw no bet", outcomes: [
    outcome("HOME", home, pH / (pH + pA), price(odds, "draw_no_bet", "HOME", ["HOME", "AWAY"])),
    outcome("AWAY", away, pA / (pH + pA), price(odds, "draw_no_bet", "AWAY", ["HOME", "AWAY"])),
  ] });

  // Asian handicap: the books' lines plus the model's own fair line and its neighbours.
  const fairAh = [...Array(17)].map((_, i) => -2 + i * 0.25).reduce((best, x) => {
    const d = Math.abs(settleChance(handicap(D, x)) - 0.5);
    return d < best.d ? { x, d } : best;
  }, { x: 0, d: 1 }).x;
  const ahLines = [...new Set([...bookLines(odds, "asian_handicap").filter((x) => Math.abs(x - fairAh) <= 1), fairAh - 0.5, fairAh - 0.25, fairAh, fairAh + 0.25, fairAh + 0.5])].sort((a, b) => a - b);
  const neg = new Map([...D].map(([d, p]) => [-d, p]));
  add({ id: "ah", group: "Result", title: "Asian handicap", lined: true, outcomes: ahLines.flatMap((x) => {
    const keys = [`HOME@${x}`, `AWAY@${x}`];
    return [
      hcOutcome(`HOME@${x}`, `${home} ${fmtLine(x)}`, handicap(D, x), x, price(odds, "asian_handicap", keys[0], keys)),
      hcOutcome(`AWAY@${x}`, `${away} ${fmtLine(-x)}`, handicap(neg, -x), x, price(odds, "asian_handicap", keys[1], keys)),
    ];
  }) });

  // European handicap: whole lines, a level adjusted score is the draw.
  const ehLines = [...new Set([...bookLines(odds, "european_handicap").filter((x) => Math.abs(x) <= 3), -2, -1, 1, 2])].sort((a, b) => a - b);
  add({ id: "eh", group: "Result", title: "European handicap", lined: true, outcomes: ehLines.flatMap((x) => {
    const keys = [`HOME@${x}`, `DRAW@${x}`, `AWAY@${x}`];
    return [
      outcome(keys[0], `${home} ${fmtLine(x)}`, where(M, (i, j) => i + x > j), price(odds, "european_handicap", keys[0], keys), x),
      outcome(keys[1], `Draw ${fmtLine(x)}`, where(M, (i, j) => i + x === j), price(odds, "european_handicap", keys[1], keys), x),
      outcome(keys[2], `${away} ${fmtLine(-x)}`, where(M, (i, j) => i + x < j), price(odds, "european_handicap", keys[2], keys), x),
    ];
  }) });

  // Winning margin.
  const dm = (fn: (d: number) => boolean) => [...D].filter(([d]) => fn(d)).reduce((a, [, p]) => a + p, 0);
  add({ id: "margin", group: "Result", title: "Winning margin", outcomes: [
    outcome("H1", `${home} by 1`, dm((d) => d === 1)),
    outcome("H2", `${home} by 2`, dm((d) => d === 2)),
    outcome("H3", `${home} by 3+`, dm((d) => d >= 3)),
    outcome("D", "Draw", dm((d) => d === 0)),
    outcome("A1", `${away} by 1`, dm((d) => d === -1)),
    outcome("A2", `${away} by 2`, dm((d) => d === -2)),
    outcome("A3", `${away} by 3+`, dm((d) => d <= -3)),
  ] });

  /* ---------------- Halves: split each side's goals by the league's first-half share */
  const s1 = clamp(L.share1, 0.38, 0.5);
  const h1 = [poissonPmf(lh * s1, 8), poissonPmf(la * s1, 8)];
  const h2 = [poissonPmf(lh * (1 - s1), 8), poissonPmf(la * (1 - s1), 8)];
  const htft = new Map<string, number>();
  const res = (h: number, a: number) => (h > a ? "H" : h === a ? "D" : "A");
  h1[0].forEach((p1, i) => h1[1].forEach((p2, j) => h2[0].forEach((p3, k) => h2[1].forEach((p4, l) => {
    const key = res(i, j) + res(i + k, j + l);
    htft.set(key, (htft.get(key) ?? 0) + p1 * p2 * p3 * p4);
  }))));
  const nm = { H: home, D: "Draw", A: away } as const;
  add({ id: "htft", group: "Halves", title: "Half-time / full-time", outcomes: ["HH", "HD", "HA", "DH", "DD", "DA", "AH", "AD", "AA"].map((k) =>
    outcome(k, `${nm[k[0] as "H"]} / ${nm[k[1] as "H"]}`, htft.get(k) ?? 0)) });
  const M1 = scoreMatrix(lh * s1, la * s1, 0);
  add({ id: "1h1x2", group: "Halves", title: "First-half result", outcomes: [
    outcome("HOME", home, where(M1, (i, j) => i > j)), outcome("DRAW", "Draw", where(M1, (i, j) => i === j)), outcome("AWAY", away, where(M1, (i, j) => i < j)),
  ] });
  const g1 = convolve(h1[0], h1[1]);
  const g2 = convolve(h2[0], h2[1]);
  add({ id: "1hgoals", group: "Halves", title: "First-half goals", lined: true, outcomes: [0.5, 1.5, 2.5].flatMap((x) => [
    outcome(`over@${x}`, `Over ${x}`, over(g1, x), undefined, x), outcome(`under@${x}`, `Under ${x}`, 1 - over(g1, x), undefined, x),
  ]) });
  add({ id: "2hgoals", group: "Halves", title: "Second-half goals", lined: true, outcomes: [0.5, 1.5, 2.5].flatMap((x) => [
    outcome(`over@${x}`, `Over ${x}`, over(g2, x), undefined, x), outcome(`under@${x}`, `Under ${x}`, 1 - over(g2, x), undefined, x),
  ]) });
  add({ id: "half", group: "Halves", title: "Highest-scoring half", outcomes: [
    outcome("1", "First half", g1.reduce((s, p, i) => s + p * g2.slice(0, i).reduce((a, b) => a + b, 0), 0)),
    outcome("X", "Equal", g1.reduce((s, p, i) => s + p * (g2[i] ?? 0), 0)),
    outcome("2", "Second half", g2.reduce((s, p, i) => s + p * g1.slice(0, i).reduce((a, b) => a + b, 0), 0)),
  ] });

  /* ---------------- Goals */
  const total = convolve(poissonPmf(lh), poissonPmf(la));
  const ouMarket = (x: number) => `over_under_${String(x).replace(".", "")}`;
  add({ id: "goals", group: "Goals", title: "Total goals", lined: true, outcomes: [0.5, 1.5, 2.5, 3.5, 4.5].flatMap((x) => {
    const keys = [`over@${x}`, `under@${x}`];
    const p = where(M, (i, j) => i + j > x);
    return [
      outcome(keys[0], `Over ${x}`, p, price(odds, ouMarket(x), keys[0], keys), x),
      outcome(keys[1], `Under ${x}`, 1 - p, price(odds, ouMarket(x), keys[1], keys), x),
    ];
  }) });
  add({ id: "btts", group: "Goals", title: "Both teams to score", outcomes: [
    outcome("yes", "Yes", where(M, (i, j) => i > 0 && j > 0), price(odds, "btts", "yes", ["yes", "no"])),
    outcome("no", "No", where(M, (i, j) => i === 0 || j === 0), price(odds, "btts", "no", ["yes", "no"])),
  ] });
  for (const [id, name, isHome] of [["tth", home, true], ["tta", away, false]] as const) {
    add({ id, group: "Goals", title: `${name} goals`, lined: true, outcomes: [0.5, 1.5, 2.5].flatMap((x) => {
      const p = where(M, (i, j) => (isHome ? i : j) > x);
      return [outcome(`over@${x}`, `Over ${x}`, p, undefined, x), outcome(`under@${x}`, `Under ${x}`, 1 - p, undefined, x)];
    }) });
  }
  add({ id: "cs", group: "Goals", title: "Clean sheet", outcomes: [
    outcome("H", home, where(M, (_, j) => j === 0)), outcome("A", away, where(M, (i) => i === 0)),
  ] });
  add({ id: "wtn", group: "Goals", title: "Win to nil", outcomes: [
    outcome("H", home, where(M, (i, j) => i > 0 && j === 0)), outcome("A", away, where(M, (i, j) => j > 0 && i === 0)),
  ] });
  // First goal: the scoring rate runs at the first-half share before the break, the rest after.
  const r1 = ((lh + la) * s1) / 45;
  const r2 = ((lh + la) * (1 - s1)) / 45;
  const cum = (t: number) => (t <= 45 ? r1 * t : r1 * 45 + r2 * (t - 45));
  const window = (a: number, b: number) => Math.exp(-cum(a)) - Math.exp(-cum(b));
  add({ id: "firstgoal", group: "Goals", title: "Time of first goal", outcomes: [
    outcome("0-15", "1-15 min", window(0, 15)), outcome("16-30", "16-30 min", window(15, 30)), outcome("31-45", "31-45 min", window(30, 45)),
    outcome("46-60", "46-60 min", window(45, 60)), outcome("61-75", "61-75 min", window(60, 75)), outcome("76-90", "76-90 min", window(75, 90)),
    outcome("none", "No goal", Math.exp(-cum(90))),
  ] });
  void total;

  /* ---------------- Score */
  const scores: Outcome[] = [];
  M.forEach((row, i) => row.forEach((p, j) => { if (i <= 5 && j <= 5) scores.push(outcome(`${i}-${j}`, `${i}-${j}`, p)); }));
  add({ id: "score", group: "Score", title: "Correct score", outcomes: scores.sort((a, b) => b.p - a.p).slice(0, 12) });
  const Mh = scoreMatrix(lh * s1, la * s1, 0);
  const hts: Outcome[] = [];
  Mh.forEach((row, i) => row.forEach((p, j) => { if (i <= 3 && j <= 3) hts.push(outcome(`${i}-${j}`, `${i}-${j}`, p)); }));
  add({ id: "htscore", group: "Score", title: "Half-time score", outcomes: hts.sort((a, b) => b.p - a.p).slice(0, 8) });

  /* ---------------- Corners: counts spread wider than goals */
  const cH = countPmf(ch, 1.3);
  const cA = countPmf(ca, 1.3);
  const cT = convolve(cH, cA);
  const cLines = [...new Set([...bookLines(odds, "total_corners").filter((x) => x >= 5 && x <= 15), 7.5, 8.5, 9.5, 10.5, 11.5, 12.5])].sort((a, b) => a - b);
  add({ id: "corners", group: "Corners", title: "Total corners", lined: true, outcomes: cLines.flatMap((x) => {
    const keys = [`over@${x}`, `under@${x}`];
    return [
      outcome(keys[0], `Over ${x}`, over(cT, x), price(odds, "total_corners", keys[0], keys), x),
      outcome(keys[1], `Under ${x}`, 1 - over(cT, x), price(odds, "total_corners", keys[1], keys), x),
    ];
  }) });
  for (const [id, name, pmf] of [["corh", home, cH], ["cora", away, cA]] as const) {
    add({ id, group: "Corners", title: `${name} corners`, lined: true, outcomes: [2.5, 3.5, 4.5, 5.5, 6.5].flatMap((x) => [
      outcome(`over@${x}`, `Over ${x}`, over(pmf, x), undefined, x), outcome(`under@${x}`, `Under ${x}`, 1 - over(pmf, x), undefined, x),
    ]) });
  }
  let cHw = 0;
  let cDr = 0;
  cH.forEach((p, i) => cA.forEach((q, j) => { if (i > j) cHw += p * q; else if (i === j) cDr += p * q; }));
  add({ id: "corners1x2", group: "Corners", title: "Most corners", outcomes: [
    outcome("HOME", home, cHw, price(odds, "corners_1x2", "HOME", s1x2)),
    outcome("DRAW", "Level", cDr, price(odds, "corners_1x2", "DRAW", s1x2)),
    outcome("AWAY", away, 1 - cHw - cDr, price(odds, "corners_1x2", "AWAY", s1x2)),
  ] });

  /* ---------------- Cards (yellow) */
  const yH = countPmf(yh, 1.2);
  const yA = countPmf(ya, 1.2);
  const yT = convolve(yH, yA);
  add({ id: "cards", group: "Cards", title: "Total yellow cards", lined: true, outcomes: [2.5, 3.5, 4.5, 5.5, 6.5].flatMap((x) => [
    outcome(`over@${x}`, `Over ${x}`, over(yT, x), undefined, x), outcome(`under@${x}`, `Under ${x}`, 1 - over(yT, x), undefined, x),
  ]) });
  for (const [id, name, pmf] of [["cardh", home, yH], ["carda", away, yA]] as const) {
    add({ id, group: "Cards", title: `${name} yellow cards`, lined: true, outcomes: [0.5, 1.5, 2.5, 3.5].flatMap((x) => [
      outcome(`over@${x}`, `Over ${x}`, over(pmf, x), undefined, x), outcome(`under@${x}`, `Under ${x}`, 1 - over(pmf, x), undefined, x),
    ]) });
  }
  let yHw = 0;
  let yDr = 0;
  yH.forEach((p, i) => yA.forEach((q, j) => { if (i > j) yHw += p * q; else if (i === j) yDr += p * q; }));
  add({ id: "cards1x2", group: "Cards", title: "Most yellow cards", outcomes: [
    outcome("HOME", home, yHw), outcome("DRAW", "Level", yDr), outcome("AWAY", away, 1 - yHw - yDr),
  ] });
  const pRed = 1 - Math.exp(-redL);
  add({ id: "red", group: "Cards", title: "Red card shown", outcomes: [
    outcome("yes", "Yes", pRed, price(odds, "red_card", "yes", ["yes", "no"])),
    outcome("no", "No", 1 - pRed, price(odds, "red_card", "no", ["yes", "no"])),
  ] });

  /* ---------------- Penalty */
  const pPen = 1 - Math.exp(-penL);
  add({ id: "pen", group: "Penalty", title: "Penalty awarded", outcomes: [outcome("yes", "Yes", pPen), outcome("no", "No", 1 - pPen)] });
  const pPenH = 1 - Math.exp(-L.pens * H.penW * A.penC);
  const pPenA = 1 - Math.exp(-L.pens * A.penW * H.penC);
  add({ id: "penteam", group: "Penalty", title: "Penalty to", outcomes: [outcome("H", home, pPenH), outcome("A", away, pPenA)] });

  return { fixture: f, lh, la, ch, ca, yh, ya, pen: pPen, refName: ref?.n ?? null, markets };
}

/** Every priced outcome with a positive edge, best first. */
export function edges(model: MatchModel): { market: Market; o: Outcome }[] {
  return model.markets.flatMap((m) => m.outcomes.filter((o) => o.ev !== undefined && o.ev > 0 && o.p >= 0.05).map((o) => ({ market: m, o })))
    .sort((a, b) => b.o.ev! - a.o.ev!);
}

/* ------------------------------------------------------------------ player props */

export interface PropLine { line: number; p: number; fair: number }
export interface PlayerProp {
  player: number;
  team: number;
  stat: PlayerStatKey;
  /** Expected count in this match. */
  mean: number;
  expMin: number;
  lines: PropLine[];
  /** Last 10 appearances, newest first. */
  recent: { value: number; t: number; opp: number; min: number }[];
  per90: number;
  /** Chance of each count, for a price at any line. */
  pmf: number[];
}

export const PLAYER_STATS: { key: PlayerStatKey; label: string; short: string; lines: number[] }[] = [
  { key: "goals", label: "Goals", short: "Goals", lines: [0.5, 1.5] },
  { key: "assists", label: "Assists", short: "Ast", lines: [0.5] },
  { key: "ga", label: "Goal or assist", short: "G+A", lines: [0.5] },
  { key: "shots", label: "Shots", short: "Shots", lines: [0.5, 1.5, 2.5, 3.5] },
  { key: "sot", label: "Shots on target", short: "SOT", lines: [0.5, 1.5, 2.5] },
  { key: "obsot", label: "Outside the box SOT", short: "OB SOT", lines: [0.5] },
  { key: "yellow", label: "Yellow card", short: "Card", lines: [0.5] },
  { key: "fouls", label: "Fouls", short: "Fouls", lines: [0.5, 1.5, 2.5] },
  { key: "tackles", label: "Tackles", short: "Tkl", lines: [0.5, 1.5, 2.5, 3.5] },
  { key: "fouled", label: "Times fouled", short: "Fouled", lines: [0.5, 1.5, 2.5] },
  { key: "saves", label: "Saves", short: "Saves", lines: [1.5, 2.5, 3.5, 4.5] },
];

/** Expected minutes: confirmed or predicted lineups first, else his recent share of his team's games. */
function expectedMinutes(w: SoccerWorld, f: RawFixture, pid: number, team: number, list: App[]): number {
  const p = w.players.get(pid);
  if (p?.inj || f.lineup?.out.includes(pid)) return 0;
  const starts = list.filter((a) => a.started).slice(0, 8);
  const startMin = starts.length ? starts.reduce((s, a) => s + Math.min(a.min, 95), 0) / starts.length : 75;
  const subs = list.filter((a) => !a.started).slice(0, 8);
  const subMin = subs.length ? subs.reduce((s, a) => s + a.min, 0) / subs.length : 15;
  const xi = team === f.h ? f.lineup?.h : f.lineup?.a;
  if (xi?.length) {
    if (xi.includes(pid)) return startMin * (f.lineup!.st === "confirmed" ? 1 : 0.92);
    return subMin * 0.45;
  }
  const teamGames = (w.byTeam.get(team) ?? []).slice(0, 6);
  if (!teamGames.length) return 0;
  const mine = new Map(list.map((a) => [a.match, a]));
  const share = teamGames.map((m) => mine.get(m.id)?.min ?? 0);
  return share.reduce((a, b) => a + b, 0) / share.length;
}

export function playerProps(w: SoccerWorld, f: RawFixture, model: MatchModel): PlayerProp[] {
  const out: PlayerProp[] = [];
  const L = w.lg.get(f.l) ?? w.all;
  const one = { att: 1, def: 1, sAg: 1, yAg: 1, cAg: 1, sFor: 1 };
  for (const team of [f.h, f.a]) {
    const home = team === f.h;
    const opp = home ? f.a : f.h;
    const O = w.ratings.get(opp) ?? one;
    const T = w.ratings.get(team) ?? one;
    // How this match compares with his team's usual one.
    const goalF = (home ? model.lh : model.la) / ((home ? L.hg : L.ag) * T.att || 1);
    const shotF = O.sAg;
    const cardF = (home ? model.yh : model.ya) / ((home ? L.hy : L.ay) || 2) / ((w.ratings.get(team)?.yFor ?? 1) || 1);
    for (const pid of w.squad.get(team) ?? []) {
      const pl = w.players.get(pid);
      if (pl?.team != null && pl.team !== team) continue; // left the club
      const list = (w.apps.get(pid) ?? []).filter((a) => a.team === team);
      if (list.length < 3) continue;
      const expMin = expectedMinutes(w, f, pid, team, list);
      if (expMin < 20) continue;
      const base = list.slice(0, 15);
      if (base.reduce((s, a) => s + a.min, 0) < 180) continue;
      for (const s of PLAYER_STATS) {
        // Games where this stat is known (outside-the-box shots need a shot map).
        const known = list.filter((a) => Number.isFinite(a.stats[s.key]));
        const recent = known.slice(0, 15);
        const mins = recent.reduce((t, a) => t + a.min, 0);
        if (mins < 180) continue;
        if (s.key === "saves" && pl?.pos !== "G") continue;
        if (s.key !== "saves" && pl?.pos === "G") continue;
        const sum = (fn: (a: App) => number) => recent.reduce((t, a) => t + fn(a), 0);
        let per90 = (sum((a) => a.stats[s.key]) / mins) * 90;
        let factor = 1;
        if (s.key === "goals") { per90 = 0.6 * (sum((a) => a.stats.xg) / mins) * 90 + 0.4 * per90; factor = goalF; }
        if (s.key === "assists") { per90 = 0.6 * (sum((a) => a.stats.xa) / mins) * 90 + 0.4 * per90; factor = goalF; }
        if (s.key === "ga") { per90 = 0.6 * (sum((a) => a.stats.xg + a.stats.xa) / mins) * 90 + 0.4 * per90; factor = goalF; }
        if (s.key === "shots" || s.key === "sot" || s.key === "obsot") factor = shotF;
        if (s.key === "yellow" || s.key === "fouls") factor = cardF;
        if (s.key === "saves") factor = (home ? model.la : model.lh) / ((home ? L.ag : L.hg) || 1.2);
        const mean = per90 * (expMin / 90) * clamp(factor, 0.5, 1.8);
        if (mean < 0.05) continue;
        const pmf = countPmf(mean, s.key === "tackles" || s.key === "fouls" || s.key === "shots" ? 1.15 : 1);
        out.push({
          player: pid, team, stat: s.key, mean, expMin, per90, pmf,
          lines: s.lines.map((x) => { const p = over(pmf, x); return { line: x, p, fair: fair(p) }; }),
          recent: known.slice(0, 10).map((a) => ({ value: a.stats[s.key], t: a.t, opp: a.opp, min: a.min })),
        });
      }
    }
  }
  return out;
}

export { atLeast };
