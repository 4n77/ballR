/** Filters shared by every sport: opponents by strength band or by name, and a minutes window. */

/** Opponents ranked by defence against this stat (1 = hardest) or by the league table (1 = top). */
export interface Band { by: "dvp" | "table"; side: "top" | "bottom"; n: number }
/** Minutes (or ice time) played, either in minutes or as a share of the player's average. */
/** min: minutes (snap share in the NFL); pct: share of his average; count: snaps played (NFL). */
export interface MinRange { lo: number; hi: number; unit: "min" | "pct" | "count" }

export const inBand = (r: { rank: number; n: number } | null | undefined, b: Band) =>
  !!r && (b.side === "top" ? r.rank <= b.n : r.rank > r.n - b.n);

export const minsOk = (v: number, avg: number, r: MinRange) => {
  const x = r.unit === "pct" ? (avg ? (v / avg) * 100 : 0) : v;
  return x >= r.lo && x <= r.hi;
};

export const avgOf = (xs: number[]) => {
  const ys = xs.filter((x) => x > 0);
  return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
};

export function bandLabel(b: Band) {
  return b.by === "dvp" ? `${b.side === "top" ? "Hardest" : "Softest"} ${b.n} D` : `${b.side === "top" ? "Top" : "Bottom"} ${b.n}`;
}
