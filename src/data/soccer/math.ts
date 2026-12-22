/** Probability helpers for the football model. Pure functions, no data access. */

const MAXG = 10;

export function poissonPmf(lambda: number, max = MAXG): number[] {
  const out: number[] = [];
  let p = Math.exp(-lambda);
  for (let k = 0; k <= max; k++) {
    out.push(p);
    p *= lambda / (k + 1);
  }
  return out;
}

/**
 * Count distribution with extra spread. ratio = variance / mean: 1 is Poisson, above 1 is a
 * negative binomial (corners and cards bunch more than goals).
 */
export function countPmf(mean: number, ratio = 1, max = 30): number[] {
  if (ratio <= 1.001 || mean <= 0) return poissonPmf(Math.max(mean, 1e-9), max);
  const r = mean / (ratio - 1);
  const q = r / (r + mean);
  const out: number[] = [];
  let p = Math.pow(q, r);
  for (let k = 0; k <= max; k++) {
    out.push(p);
    p *= ((k + r) / (k + 1)) * (1 - q);
  }
  return out;
}

export const atLeast = (pmf: number[], k: number) => pmf.slice(Math.max(0, k)).reduce((a, b) => a + b, 0);
/** P(count > line) for a half line such as 2.5. */
export const over = (pmf: number[], line: number) => atLeast(pmf, Math.floor(line) + 1);

/** Sum of two independent counts. */
export function convolve(a: number[], b: number[]): number[] {
  const out = new Array(a.length + b.length - 1).fill(0);
  a.forEach((x, i) => b.forEach((y, j) => { out[i + j] += x * y; }));
  return out;
}

/** Score grid M[home][away] with the Dixon-Coles correction for low scores. */
export function scoreMatrix(lh: number, la: number, rho = -0.08): number[][] {
  const ph = poissonPmf(lh);
  const pa = poissonPmf(la);
  const m = ph.map((x) => pa.map((y) => x * y));
  const tau = (i: number, j: number) =>
    i === 0 && j === 0 ? 1 - lh * la * rho : i === 0 && j === 1 ? 1 + lh * rho : i === 1 && j === 0 ? 1 + la * rho : i === 1 && j === 1 ? 1 - rho : 1;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) m[i][j] *= tau(i, j);
  const total = m.flat().reduce((a, b) => a + b, 0);
  return m.map((row) => row.map((x) => x / total));
}

/** Sum of the grid where fn(home, away) holds. */
export const where = (m: number[][], fn: (h: number, a: number) => boolean) => {
  let s = 0;
  m.forEach((row, i) => row.forEach((p, j) => { if (fn(i, j)) s += p; }));
  return s;
};

/** Distribution of home minus away goals, keyed by difference. */
export function margins(m: number[][]): Map<number, number> {
  const d = new Map<number, number>();
  m.forEach((row, i) => row.forEach((p, j) => d.set(i - j, (d.get(i - j) ?? 0) + p)));
  return d;
}

/**
 * A handicap bet as win, push and loss chances. diff is the backed side's goals minus the other
 * side's; line is the handicap given to the backed side (+0.5, -1, -0.25). Quarter lines split the
 * stake over the two nearest half and whole lines.
 */
export interface Settle { win: number; halfWin: number; push: number; halfLoss: number; loss: number }
export function handicap(diff: Map<number, number>, line: number): Settle {
  const out: Settle = { win: 0, halfWin: 0, push: 0, halfLoss: 0, loss: 0 };
  const quarter = Math.abs((line * 4) % 2) === 1;
  for (const [d, p] of diff) {
    if (!quarter) {
      const x = d + line;
      if (x > 0) out.win += p; else if (x === 0) out.push += p; else out.loss += p;
    } else {
      const a = d + line - 0.25;
      const b = d + line + 0.25;
      const r = (x: number) => (x > 0 ? 1 : x === 0 ? 0 : -1);
      const s = r(a) + r(b);
      if (s === 2) out.win += p;
      else if (s === 1) out.halfWin += p;
      else if (s === 0) out.push += p;
      else if (s === -1) out.halfLoss += p;
      else out.loss += p;
    }
  }
  return out;
}

/** Expected return per unit staked at these odds, 0 = break even. */
export const settleEv = (s: Settle, odds: number) =>
  s.win * (odds - 1) + s.halfWin * (odds - 1) / 2 - s.halfLoss / 2 - s.loss;

/** Fair decimal odds for a settle profile (break-even price). */
export function settleFair(s: Settle): number {
  const w = s.win + s.halfWin / 2;
  const l = s.loss + s.halfLoss / 2;
  return w > 0 ? 1 + l / w : Infinity;
}

/** Chance a settle profile counts as a win, pushes left out, for display. */
export const settleChance = (s: Settle) => {
  const decided = 1 - s.push - (s.halfWin + s.halfLoss) / 2;
  return decided > 0 ? (s.win + s.halfWin / 2) / decided : 0;
};

/** Weighted mean with exponential decay by position (index 0 = newest). */
export function decayMean(values: number[], halfLife = 10): { mean: number; weight: number } {
  let s = 0;
  let w = 0;
  values.forEach((v, i) => {
    const k = Math.pow(0.5, i / halfLife);
    s += v * k;
    w += k;
  });
  return { mean: w ? s / w : 0, weight: w };
}

/** Pulls a ratio towards 1 when there is little data: prior worth k games. */
export const shrink = (ratio: number, weight: number, k = 6) => (ratio * weight + k) / (weight + k);
