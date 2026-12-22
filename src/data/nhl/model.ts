import { shortBook } from "@/data/soccer/markets";
import { countPmf, handicap, margins, over, poissonPmf, settleChance, settleEv, settleFair, type Settle } from "@/data/soccer/math";
import type { BookPrice, Outcome } from "@/data/soccer/markets";
import { reg, type NhlWorld } from "./world";
import type { NhlStat, RawFixture, RawGame } from "./types";

export type NhlGroup = "Result" | "Goals" | "Periods" | "Specials";
export const NHL_GROUPS: NhlGroup[] = ["Result", "Goals", "Periods", "Specials"];

/** How a match played out, from one side's view, for hit rates. */
export interface View {
  f: number; a: number;          // regulation goals for and against
  won: boolean;                  // won the game, overtime and shootout included
  ot: 0 | 1 | 2;
  per: [number, number][];       // by period, for and against
  first: "f" | "a" | null;       // who scored first
  ppf: number; ppa: number;      // power-play goals for and against
}
export function viewOf(g: RawGame, team: number): View {
  const home = g.h === team;
  const [rh, ra] = reg(g);
  const f = home ? rh : ra, a = home ? ra : rh;
  const first = g.goals.length ? ((g.goals[0][2] === 1) === home ? "f" : "a") : null;
  return {
    f, a, ot: g.ot, won: home ? g.s[0] > g.s[1] : g.s[1] > g.s[0],
    per: g.p.map((x) => (home ? [x[0], x[1]] : [x[1], x[0]]) as [number, number]),
    first, ppf: g.st[home ? 0 : 1][4], ppa: g.st[home ? 1 : 0][4],
  };
}

export interface NhlOutcome extends Outcome {
  /** Whose games the hit rate comes from, and the test in that side's terms. */
  side: "h" | "a" | "both";
  hit?: (v: View) => boolean;
  /** Games that count for the hit rate (pushes left out). */
  valid?: (v: View) => boolean;
}
export interface NhlMarket { id: string; group: NhlGroup; title: string; note?: string; outcomes: NhlOutcome[]; lined?: boolean }

export interface NhlModel {
  fixture: RawFixture;
  lh: number; la: number;     // expected regulation goals
  pOT: number;                // chance it's level after 60
  otHome: number;             // home's chance of winning overtime or the shootout
  market: boolean;            // expected goals anchored to the books
  markets: NhlMarket[];
}

/* ------------------------------------------------------------------ prices */

const MIN_BOOKS = 3;
const fair = (p: number) => (p > 0 ? 1 / p : Infinity);
type Book = RawFixture["odds"];
function price(odds: Book, key: string, sel: string, siblings: string[]): BookPrice | undefined {
  const m = odds[key];
  const o = m?.[sel];
  if (!o) return undefined;
  const inv = siblings.map((k) => m[k]?.[2]).filter((x): x is number => !!x && x > 1).map((x) => 1 / x);
  const total = inv.length === siblings.length ? inv.reduce((a, b) => a + b, 0) : 0;
  return { best: o[0], by: shortBook(o[1]), median: o[2], books: o[3], implied: total ? 1 / o[2] / total : 1 / o[2] };
}
function out(key: string, label: string, p: number, side: NhlOutcome["side"], hit?: (v: View) => boolean, book?: BookPrice, line?: number): NhlOutcome {
  return { key, label, p, fair: fair(p), line, book, side, hit, ev: book && book.books >= MIN_BOOKS ? p * book.median - 1 : undefined };
}
function hc(key: string, label: string, s: Settle, line: number, side: NhlOutcome["side"], hit?: (v: View) => boolean, book?: BookPrice): NhlOutcome {
  return { key, label, p: settleChance(s), fair: settleFair(s), line, book, settle: s, side, hit, ev: book && book.books >= MIN_BOOKS ? settleEv(s, book.median) : undefined };
}
const signedLine = (x: number) => (x > 0 ? `+${x}` : `${x}`);

/* ------------------------------------------------------------------ the model */

const HOME_EDGE = 1.04;
const MAXG = 12;
/**
 * The end of a game, fitted to this season's final margins: a side a goal up adds an empty-netter
 * or gets pegged back, a side two up adds one more, and so on. Plain Poisson has far too many
 * one-goal games and too few ties and three-goal wins without it.
 */
const LATE = { 1: [0.21, 0.17], 2: [0.43, 0.05], 3: [0.16, 0] } as Record<number, [number, number]>;
const LATE_GOALS = 0.25;
/** Regulation score grid for expected final goals lh and la. */
function grid(lh: number, la: number): number[][] {
  const k = Math.max(0.5, (lh + la - LATE_GOALS) / (lh + la));
  const ph = poissonPmf(lh * k, MAXG), pa = poissonPmf(la * k, MAXG);
  const base = ph.map((x) => pa.map((y) => x * y));
  const m = base.map((r) => r.map(() => 0));
  const put = (i: number, j: number, p: number) => { m[Math.min(i, MAXG)][Math.min(j, MAXG)] += p; };
  base.forEach((r, i) => r.forEach((p, j) => {
    const d = Math.abs(i - j);
    const [lead, back] = LATE[d] ?? [0, 0];
    const homeLeads = i > j;
    put(i, j, p * (1 - lead - back));
    if (lead) put(homeLeads ? i + 1 : i, homeLeads ? j : j + 1, p * lead);
    if (back) put(homeLeads ? i : i + 1, homeLeads ? j + 1 : j, p * back);
  }));
  const t = m.flat().reduce((a, b) => a + b, 0);
  return m.map((r) => r.map((x) => x / t));
}
/** For checks: the grid builder. */
export const regulationGrid = grid;
const sumWhere = (m: number[][], fn: (h: number, a: number) => boolean) => { let s = 0; m.forEach((r, i) => r.forEach((p, j) => { if (fn(i, j)) s += p; })); return s; };

/** Expected regulation goals the books imply: the rates whose grid best fits the no-vig 3-way and a handicap. */
function marketGoals(odds: Book, total: number): [number, number] | null {
  const r = odds["1X2|1X2||FT"];
  if (!r?.HOME || !r.DRAW || !r.AWAY || r.HOME[3] < MIN_BOOKS) return null;
  const inv = [r.HOME[2], r.DRAW[2], r.AWAY[2]].map((x) => 1 / x);
  const s = inv.reduce((a, b) => a + b, 0);
  const [ph, pd, pa] = inv.map((x) => x / s);
  let best: [number, number] = [total / 2, total / 2], err = Infinity;
  // No totals market: the total comes from team form; the books set the split and the draw.
  for (let t = total * 0.8; t <= total * 1.2; t += 0.05) {
    for (let sh = 0.3; sh <= 0.7; sh += 0.005) {
      const g = grid(t * sh, t * (1 - sh));
      const e = (sumWhere(g, (i, j) => i > j) - ph) ** 2 + (sumWhere(g, (i, j) => i === j) - pd) ** 2 + (sumWhere(g, (i, j) => i < j) - pa) ** 2;
      if (e < err) { err = e; best = [t * sh, t * (1 - sh)]; }
    }
  }
  return best;
}

export function nhlModel(w: NhlWorld, f: RawFixture): NhlModel {
  const fh = w.form.get(f.h), fa = w.form.get(f.a);
  const rh = w.avg.h * (fh?.att ?? 1) * (fa?.def ?? 1) * HOME_EDGE;
  const ra = w.avg.a * (fa?.att ?? 1) * (fh?.def ?? 1) / HOME_EDGE;
  const mk = marketGoals(f.odds, rh + ra);
  const lh = mk ? 0.75 * mk[0] + 0.25 * rh : rh;
  const la = mk ? 0.75 * mk[1] + 0.25 * ra : ra;
  const g = grid(lh, la);
  const pH = sumWhere(g, (i, j) => i > j), pD = sumWhere(g, (i, j) => i === j), pA = sumWhere(g, (i, j) => i < j);
  // Overtime: three on three, closer to a coin flip than regulation.
  const otHome = 0.5 + (lh / (lh + la) - 0.5) * 0.6;
  const mlH = pH + pD * otHome, mlA = pA + pD * (1 - otHome);
  const odds = f.odds;
  const markets: NhlMarket[] = [];
  const add = (m: NhlMarket) => markets.push(m);
  const tri = ["HOME", "DRAW", "AWAY"];

  /* Result */
  add({ id: "ml", group: "Result", title: "Moneyline (incl. overtime)", outcomes: [
    out("HOME", "Home", mlH, "h", (v) => v.won), out("AWAY", "Away", mlA, "a", (v) => v.won),
  ] });
  add({ id: "1x2", group: "Result", title: "60-minute result", outcomes: [
    out("HOME", "Home", pH, "h", (v) => v.f > v.a, price(odds, "1X2|1X2||FT", "HOME", tri)),
    out("DRAW", "Tied after 60", pD, "both", (v) => v.f === v.a, price(odds, "1X2|1X2||FT", "DRAW", tri)),
    out("AWAY", "Away", pA, "a", (v) => v.f > v.a, price(odds, "1X2|1X2||FT", "AWAY", tri)),
  ] });
  add({ id: "dnb", group: "Result", title: "Draw no bet (60 min)", outcomes: [
    out("HOME", "Home", pH / (pH + pA), "h", (v) => v.f > v.a, price(odds, "DNB|DNB||FT", "HOME", ["HOME", "AWAY"])),
    out("AWAY", "Away", pA / (pH + pA), "a", (v) => v.f > v.a, price(odds, "DNB|DNB||FT", "AWAY", ["HOME", "AWAY"])),
  ].map((o) => ({ ...o, valid: (v: View) => v.f !== v.a })) });
  add({ id: "dc", group: "Result", title: "Double chance (60 min)", outcomes: [
    out("1X", "Home or draw", pH + pD, "h", (v) => v.f >= v.a), out("X2", "Away or draw", pA + pD, "a", (v) => v.f >= v.a), out("12", "Either wins in 60", pH + pA, "both", (v) => v.f !== v.a),
  ] });
  // Handicaps on 60 minutes: every line the books price, plus the puck line.
  const diff = margins(g);
  const ahLines = [...new Set([-1.5, 1.5, ...Object.keys(odds).filter((k) => k.startsWith("AH|AH|") && k.split("|")[2] !== "").map((k) => Number(k.split("|")[2]))])]
    .filter((x) => Number.isFinite(x) && Math.abs(x) <= 3.5).sort((a, b) => a - b);
  add({ id: "ah", group: "Result", title: "Handicap (60 min)", lined: true, note: "Books settle these on 60 minutes.", outcomes: ahLines.flatMap((x) => [
    { ...hc(`HOME@${x}`, `Home ${signedLine(x)}`, handicap(diff, x), x, "h", (v) => v.f - v.a + x > 0, price(odds, `AH|AH|${x}|FT`, "HOME", ["HOME", "AWAY"])), valid: (v: View) => v.f - v.a + x !== 0 },
    { ...hc(`AWAY@${-x}`, `Away ${signedLine(-x)}`, handicap(new Map([...diff].map(([d, p]) => [-d, p])), -x), -x, "a", (v) => v.f - v.a - x > 0, price(odds, `AH|AH|${x}|FT`, "AWAY", ["HOME", "AWAY"])), valid: (v: View) => v.f - v.a - x !== 0 },
  ]) });
  // Puck line includes overtime: an overtime win is by one goal.
  const plH = sumWhere(g, (i, j) => i - j >= 2), plA = sumWhere(g, (i, j) => j - i >= 2);
  add({ id: "pl", group: "Result", title: "Puck line (incl. overtime)", outcomes: [
    out("H-1.5", "Home -1.5", plH, "h", (v) => v.f - v.a >= 2), out("A+1.5", "Away +1.5", 1 - plH, "a", (v) => v.a - v.f < 2),
    out("A-1.5", "Away -1.5", plA, "a", (v) => v.f - v.a >= 2), out("H+1.5", "Home +1.5", 1 - plA, "h", (v) => v.a - v.f < 2),
  ] });
  add({ id: "margin", group: "Result", title: "Winning margin (incl. overtime)", outcomes: [
    out("H1", "Home by 1 (or in OT)", sumWhere(g, (i, j) => i - j === 1) + pD * otHome, "h", (v) => v.won && (v.f - v.a === 1 || v.ot > 0)),
    out("H2", "Home by 2", sumWhere(g, (i, j) => i - j === 2), "h", (v) => v.f - v.a === 2),
    out("H3", "Home by 3+", sumWhere(g, (i, j) => i - j >= 3), "h", (v) => v.f - v.a >= 3),
    out("A1", "Away by 1 (or in OT)", sumWhere(g, (i, j) => j - i === 1) + pD * (1 - otHome), "a", (v) => v.won && (v.f - v.a === 1 || v.ot > 0)),
    out("A2", "Away by 2", sumWhere(g, (i, j) => j - i === 2), "a", (v) => v.f - v.a === 2),
    out("A3", "Away by 3+", sumWhere(g, (i, j) => j - i >= 3), "a", (v) => v.f - v.a >= 3),
  ] });

  /* Goals */
  const tot60 = new Array(2 * MAXG + 1).fill(0);
  g.forEach((r, i) => r.forEach((p, j) => { tot60[i + j] += p; }));
  // With overtime: a level game gets one more goal (the overtime winner or the shootout's).
  const totOT = new Array(2 * MAXG + 2).fill(0);
  g.forEach((r, i) => r.forEach((p, j) => { totOT[i + j + (i === j ? 1 : 0)] += p; }));
  const totLines = [4.5, 5.5, 6.5, 7.5];
  add({ id: "tot", group: "Goals", title: "Total goals (incl. overtime)", lined: true, outcomes: totLines.flatMap((x) => [
    out(`over@${x}`, `Over ${x}`, over(totOT, x), "both", (v) => v.f + v.a + (v.ot ? 1 : 0) > x, undefined, x),
    out(`under@${x}`, `Under ${x}`, 1 - over(totOT, x), "both", (v) => v.f + v.a + (v.ot ? 1 : 0) < x, undefined, x),
  ]) });
  add({ id: "tot60", group: "Goals", title: "Total goals (60 min)", lined: true, outcomes: totLines.flatMap((x) => [
    out(`over@${x}`, `Over ${x}`, over(tot60, x), "both", (v) => v.f + v.a > x, undefined, x),
    out(`under@${x}`, `Under ${x}`, 1 - over(tot60, x), "both", (v) => v.f + v.a < x, undefined, x),
  ]) });
  const ph = poissonPmf(lh, MAXG), pa = poissonPmf(la, MAXG);
  for (const [id, title, pmf, side] of [["tth", "Home team total (60 min)", ph, "h"], ["tta", "Away team total (60 min)", pa, "a"]] as const) {
    add({ id, group: "Goals", title, lined: true, outcomes: [1.5, 2.5, 3.5, 4.5].flatMap((x) => [
      out(`over@${x}`, `Over ${x}`, over(pmf, x), side, (v) => v.f > x, undefined, x),
      out(`under@${x}`, `Under ${x}`, 1 - over(pmf, x), side, (v) => v.f < x, undefined, x),
    ]) });
  }
  add({ id: "btts", group: "Goals", title: "Both teams to score (60 min)", outcomes: [
    out("yes", "Yes", sumWhere(g, (i, j) => i > 0 && j > 0), "both", (v) => v.f > 0 && v.a > 0), out("no", "No", 1 - sumWhere(g, (i, j) => i > 0 && j > 0), "both", (v) => !(v.f > 0 && v.a > 0)),
  ] });
  add({ id: "b2", group: "Goals", title: "Both teams 2+ goals (60 min)", outcomes: [
    out("yes", "Yes", sumWhere(g, (i, j) => i > 1 && j > 1), "both", (v) => v.f > 1 && v.a > 1), out("no", "No", 1 - sumWhere(g, (i, j) => i > 1 && j > 1), "both", (v) => !(v.f > 1 && v.a > 1)),
  ] });

  /* Periods: each period's share of goals, from this season. */
  const share = w.avg.per;
  const pnames = ["1st", "2nd", "3rd"];
  const pg: number[][][] = [];
  for (let k = 0; k < 3; k++) {
    const gk = grid(lh * share[k], la * share[k]);
    pg.push(gk);
    const tk = new Array(2 * MAXG + 1).fill(0);
    gk.forEach((r, i) => r.forEach((p, j) => { tk[i + j] += p; }));
    add({ id: `p${k + 1}`, group: "Periods", title: `${pnames[k]} period result`, outcomes: [
      out("HOME", "Home", sumWhere(gk, (i, j) => i > j), "h", (v) => v.per[k][0] > v.per[k][1]),
      out("DRAW", "Draw", sumWhere(gk, (i, j) => i === j), "both", (v) => v.per[k][0] === v.per[k][1]),
      out("AWAY", "Away", sumWhere(gk, (i, j) => i < j), "a", (v) => v.per[k][0] > v.per[k][1]),
    ] });
    add({ id: `p${k + 1}t`, group: "Periods", title: `${pnames[k]} period goals`, lined: true, outcomes: [0.5, 1.5, 2.5].flatMap((x) => [
      out(`over@${x}`, `Over ${x}`, over(tk, x), "both", (v) => v.per[k][0] + v.per[k][1] > x, undefined, x),
      out(`under@${x}`, `Under ${x}`, 1 - over(tk, x), "both", (v) => v.per[k][0] + v.per[k][1] < x, undefined, x),
    ]) });
  }
  // Highest-scoring period, with ties as their own outcome.
  const ptot = pg.map((gk) => { const t = new Array(2 * MAXG + 1).fill(0); gk.forEach((r, i) => r.forEach((p, j) => { t[i + j] += p; })); return t.slice(0, 11); });
  const hi = [0, 0, 0, 0];
  ptot[0].forEach((a, x) => ptot[1].forEach((b, y) => ptot[2].forEach((c, z) => {
    const m = Math.max(x, y, z), n = [x, y, z].filter((q) => q === m).length;
    if (n > 1) hi[3] += a * b * c; else hi[[x, y, z].indexOf(m)] += a * b * c;
  })));
  const hiTest = (k: number) => (v: View) => { const t = v.per.map((x) => x[0] + x[1]); const m = Math.max(...t); return k === 3 ? t.filter((x) => x === m).length > 1 : t[k] === m && t.filter((x) => x === m).length === 1; };
  add({ id: "hiper", group: "Periods", title: "Highest-scoring period", outcomes: [
    out("1", "1st", hi[0], "both", hiTest(0)), out("2", "2nd", hi[1], "both", hiTest(1)), out("3", "3rd", hi[2], "both", hiTest(2)), out("tie", "Tie", hi[3], "both", hiTest(3)),
  ] });
  add({ id: "goalp", group: "Periods", title: "Goal in every period", outcomes: [
    out("yes", "Yes", pg.reduce((p, gk) => p * (1 - gk[0][0]), 1), "both", (v) => v.per.every((x) => x[0] + x[1] > 0)),
    out("no", "No", 1 - pg.reduce((p, gk) => p * (1 - gk[0][0]), 1), "both", (v) => !v.per.every((x) => x[0] + x[1] > 0)),
  ] });

  /* Specials */
  add({ id: "ot", group: "Specials", title: "Goes to overtime", outcomes: [
    out("yes", "Yes", pD, "both", (v) => v.ot > 0), out("no", "No", 1 - pD, "both", (v) => v.ot === 0),
  ] });
  const none = g[0][0];
  add({ id: "first", group: "Specials", title: "First team to score", outcomes: [
    out("H", "Home", (1 - none) * (lh / (lh + la)) + none * otHome, "h", (v) => v.first === "f"),
    out("A", "Away", (1 - none) * (la / (lh + la)) + none * (1 - otHome), "a", (v) => v.first === "f"),
  ] });
  const race = raceTo(lh, la);
  for (const k of [2, 3, 4]) {
    add({ id: `race${k}`, group: "Specials", title: `Race to ${k} goals (60 min)`, outcomes: [
      out("H", "Home", race[k][0], "h"), out("A", "Away", race[k][1], "a"), out("none", "Neither", 1 - race[k][0] - race[k][1], "both", (v) => v.f < k && v.a < k),
    ] });
  }
  add({ id: "ppg", group: "Specials", title: "Power-play goal scored", outcomes: (() => {
    const fh = w.form.get(f.h), fa = w.form.get(f.a);
    const e = (fh?.ppo ?? w.avg.ppo) * 0.5 * ((fa?.ppoA ?? w.avg.ppo) / (w.avg.ppo || 1)) * (fh?.pp ?? w.avg.pp)
      + (fa?.ppo ?? w.avg.ppo) * 0.5 * ((fh?.ppoA ?? w.avg.ppo) / (w.avg.ppo || 1)) * (fa?.pp ?? w.avg.pp);
    const p = 1 - Math.exp(-e * 2);
    return [out("yes", "Yes", p, "both", (v) => v.ppf + v.ppa > 0), out("no", "No", 1 - p, "both", (v) => v.ppf + v.ppa === 0)];
  })() });

  // Names for display.
  for (const m of markets) for (const o of m.outcomes) o.label = o.label.replace(/^Home/, "{H}").replace(/^Away/, "{A}");
  return { fixture: f, lh, la, pOT: pD, otHome, market: !!mk, markets };
}

/** Chance each side reaches k goals first in regulation: of n goals, each the home side's with chance q. */
function raceTo(lh: number, la: number) {
  const q = lh / (lh + la);
  const pmf = poissonPmf(lh + la, 30);
  const res: Record<number, [number, number]> = {};
  for (const k of [2, 3, 4]) {
    let h = 0, a = 0;
    pmf.forEach((pn, n) => {
      // The k-th goal for a side lands at goal t with fewer than k for the other.
      for (let t = k; t <= Math.min(n, 2 * k - 1); t++) {
        h += pn * binom(t - 1, k - 1) * q ** k * (1 - q) ** (t - k);
        a += pn * binom(t - 1, k - 1) * (1 - q) ** k * q ** (t - k);
      }
    });
    res[k] = [h, a];
  }
  return res;
}
function binom(n: number, k: number) { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; }

export function nhlEdges(m: NhlModel) {
  return m.markets.flatMap((x) => x.outcomes.filter((o) => o.ev !== undefined && o.ev > 0 && o.p >= 0.05).map((o) => ({ market: x, o }))).sort((a, b) => b.o.ev! - a.o.ev!);
}

/** How often an outcome landed in the relevant side's (or both sides') games this season. */
export function history(w: NhlWorld, f: RawFixture, o: NhlOutcome): { p: number; n: number } | null {
  if (!o.hit) return null;
  let hits = 0, n = 0;
  for (const [team, want] of [[f.h, "h"], [f.a, "a"]] as const) {
    if (o.side !== "both" && o.side !== want) continue;
    for (const g of w.byTeam.get(team) ?? []) {
      if (g.po) continue;
      const v = viewOf(g, team);
      if (o.valid && !o.valid(v)) continue;
      n++;
      if (o.hit(v)) hits++;
    }
  }
  return n ? { p: hits / n, n } : null;
}

/* ------------------------------------------------------------------ player props */

export interface NhlStatDef { key: NhlStat; label: string; short: string; lines: number[]; max: number; goalie?: boolean; ratio: number; /** A yes/no market: 1 when it happened. */ yes?: boolean }
export const NHL_STATS: NhlStatDef[] = [
  { key: "points", label: "Points", short: "PTS", lines: [0.5, 1.5, 2.5], max: 5.5, ratio: 1 },
  { key: "goals", label: "Goals", short: "G", lines: [0.5, 1.5], max: 3.5, ratio: 1 },
  { key: "assists", label: "Assists", short: "A", lines: [0.5, 1.5], max: 4.5, ratio: 1 },
  { key: "sog", label: "Shots on goal", short: "SOG", lines: [1.5, 2.5, 3.5, 4.5], max: 10.5, ratio: 1.25 },
  { key: "hits", label: "Hits", short: "HIT", lines: [0.5, 1.5, 2.5, 3.5], max: 10.5, ratio: 1.45 },
  { key: "blocks", label: "Blocked shots", short: "BLK", lines: [0.5, 1.5, 2.5], max: 7.5, ratio: 1.35 },
  { key: "ppp", label: "Power-play points", short: "PPP", lines: [0.5], max: 2.5, ratio: 1 },
  { key: "fow", label: "Faceoffs won", short: "FOW", lines: [5.5, 7.5, 9.5, 11.5], max: 20.5, ratio: 1.3 },
  { key: "toi", label: "Time on ice", short: "TOI", lines: [15.5, 18.5, 21.5], max: 28.5, ratio: 1 },
  { key: "saves", label: "Saves", short: "SV", lines: [22.5, 25.5, 28.5, 31.5], max: 45.5, goalie: true, ratio: 1.15 },
  { key: "ga", label: "Goals against", short: "GA", lines: [1.5, 2.5, 3.5], max: 6.5, goalie: true, ratio: 1.1 },
  { key: "so", label: "Shutout", short: "SO", lines: [0.5], max: 0.5, goalie: true, ratio: 1, yes: true },
];

/** A shutout: started, played the whole game, let in nothing. */
export const isShutout = (x: { started: boolean; ga: number; toi: number }) => x.started && x.ga === 0 && x.toi >= 58;
/** Empty-net goals a team scores per game, on average: they count against no goalie. */
const EN_PER_TEAM = 0.18;
const soCal = new WeakMap<NhlWorld, number>();
/**
 * Shutouts run below what a plain Poisson at a goalie's goals-against average says, since a goalie
 * must also finish the game. Scale by the season's real rate over the Poisson one.
 */
function shutoutCal(w: NhlWorld) {
  let c = soCal.get(w);
  if (c == null) {
    let n = 0, ga = 0, so = 0;
    for (const list of w.goalieGames.values()) for (const x of list) if (x.started) { n++; ga += x.ga; if (isShutout(x)) so++; }
    c = n > 200 && so > 5 ? Math.min(1.2, Math.max(0.5, so / n / Math.exp(-ga / n))) : 0.8;
    soCal.set(w, c);
  }
  return c;
}

export interface NhlProp {
  player: number; team: number; stat: NhlStat;
  mean: number; expToi: number; pmf: number[];
  lines: { line: number; p: number; fair: number }[];
  recent: number[];
}

const OUT = /out|injured reserve|ir\b|suspend/i;
/** Expected count for each player in this match, scaled by his ice time, the team's expected goals and the opponent. */
export function nhlProps(w: NhlWorld, f: RawFixture, m: NhlModel): NhlProp[] {
  const res: NhlProp[] = [];
  for (const [team, opp, lam] of [[f.h, f.a, m.lh], [f.a, f.h, m.la]] as const) {
    const tf = w.form.get(team), of = w.form.get(opp);
    const goalFactor = tf ? lam / Math.max(0.5, tf.gf) : 1;
    const shotFactor = of ? of.sa / (w.avg.sf || 1) : 1;
    for (const pid of w.squad.get(team) ?? []) {
      const pl = w.players.get(pid);
      if (!pl || (pl.inj && OUT.test(pl.inj[0]))) continue;
      if (pl.pos === "G") continue;
      const gs = (w.skates.get(pid) ?? []).filter((s) => s.team === team).slice(0, 20);
      if (gs.length < 3 || gs[0].t < (w.games[0]?.t ?? 0) - 21 * 86400) continue;
      const wts = gs.map((_, i) => Math.pow(0.5, i / 8));
      const W = wts.reduce((a, b) => a + b, 0);
      const toi = gs.reduce((s, g, i) => s + g.toi * wts[i], 0) / W;
      const toiAll = gs.reduce((s, g, i) => s + g.toi * wts[i], 0) || 1;
      const rate = (k: keyof typeof gs[0]) => gs.reduce((s, g, i) => s + (g[k] as number) * wts[i], 0) / toiAll;
      // Pull per-minute rates towards the team's position average with five games' weight.
      const means: Record<string, number> = {
        goals: rate("goals") * toi * goalFactor, assists: rate("assists") * toi * goalFactor, points: rate("points") * toi * goalFactor,
        ppp: rate("ppp") * toi * goalFactor * ((of?.ppoA ?? w.avg.ppo) / (w.avg.ppo || 1)),
        sog: rate("sog") * toi * (0.6 + 0.4 * (of ? of.sa / (w.avg.sf || 1) : 1)),
        hits: rate("hits") * toi, blocks: rate("blocks") * toi * (0.7 + 0.3 * shotFactor),
        fow: rate("fow") * toi, toi,
      };
      for (const def of NHL_STATS) {
        if (def.goalie) continue;
        if (def.key === "fow" && pl.pos !== "C") continue;
        const mean = means[def.key];
        if (!(mean > 0)) continue;
        const pmf = def.key === "toi" ? toiPmf(gs.map((g) => g.toi), toi) : countPmf(mean, def.ratio, 40);
        res.push({
          player: pid, team, stat: def.key, mean, expToi: toi, pmf,
          lines: def.lines.map((l) => { const p = over(pmf, l); return { line: l, p, fair: fair(p) }; }),
          recent: gs.slice(0, 10).map((g) => (def.key === "toi" ? g.toi : (g[def.key as keyof typeof g] as number))),
        });
      }
    }
    // The likely starting goalie: most starts in the last five games.
    const starts = new Map<number, number>();
    for (const g of (w.byTeam.get(team) ?? []).slice(0, 5)) for (const [pid, gl] of w.goalieGames) for (const x of gl) if (x.game === g.id && x.team === team && x.started) starts.set(pid, (starts.get(pid) ?? 0) + 1);
    const ranked = [...starts].filter(([pid]) => { const p = w.players.get(pid); return p && !(p.inj && OUT.test(p.inj[0])); }).sort((a, b) => b[1] - a[1]);
    const gid = ranked[0]?.[0];
    if (gid != null) {
      const gl = (w.goalieGames.get(gid) ?? []).filter((x) => x.started).slice(0, 25);
      const sv = (gl.reduce((s, x) => s + x.saves, 0) + 0.9 * 300) / (gl.reduce((s, x) => s + x.sa, 0) + 300);
      const shotsFaced = (of?.sf ?? w.avg.sf) * ((tf?.sa ?? w.avg.sf) / (w.avg.sf || 1)) ** 0.5;
      const lamOpp = team === f.h ? m.la : m.lh;
      for (const def of NHL_STATS.filter((d) => d.goalie)) {
        let mean: number, pmf: number[];
        if (def.key === "so") {
          const p = Math.min(0.5, Math.exp(-Math.max(0.5, lamOpp - EN_PER_TEAM)) * shutoutCal(w));
          mean = p; pmf = [1 - p, p];
        } else {
          mean = def.key === "saves" ? shotsFaced * sv : lamOpp;
          pmf = countPmf(mean, def.ratio, 70);
        }
        res.push({
          player: gid, team, stat: def.key, mean, expToi: 60, pmf,
          lines: def.lines.map((l) => { const p = over(pmf, l); return { line: l, p, fair: fair(p) }; }),
          recent: gl.slice(0, 10).map((x) => (def.key === "saves" ? x.saves : def.key === "so" ? (isShutout(x) ? 1 : 0) : x.ga)),
        });
      }
    }
  }
  return res;
}

/** Ice time is close to normal around his usual minutes; bucketed by the minute. */
function toiPmf(values: number[], mean: number): number[] {
  const sd = Math.max(1.2, Math.sqrt(values.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, values.length - 1)));
  const out = new Array(41).fill(0);
  const cdf = (x: number) => 0.5 * (1 + erf((x - mean) / (sd * Math.SQRT2)));
  for (let k = 0; k <= 40; k++) out[k] = cdf(k + 1) - cdf(k);
  return out;
}
function erf(x: number) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}
