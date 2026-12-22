/**
 * What a team did with and without one player, from real results. Shared by every sport: each adapter
 * turns its box scores into ImpactGame lists and teammates' lines, this does the counting.
 */

export interface ImpactGame { id: string; season: "current" | "last"; date: string; for: number; against: number; win: boolean; draw?: boolean }
export interface ImpactSide { n: number; w: number; d: number; l: number; for: number; against: number; margin: number; winPct: number }
export interface MateShift { id: string; stat: string; with: number; without: number; delta: number; games: number }
export interface Impact {
  /** How much he does, for the value gate and the headline. */
  role: { min: number; line: { label: string; value: number }[]; tier: "key" | "rotation" | "minor"; note: string };
  with: ImpactSide;
  without: ImpactSide;
  bySeason: { season: "current" | "last"; with: number; without: number }[];
  mates: MateShift[];
  /** Plain read of the numbers, with the sample it rests on. */
  verdict: { text: string; tone: "neg" | "pos" | "neutral"; small: boolean };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function side(games: ImpactGame[]): ImpactSide {
  const w = games.filter((g) => g.win).length, d = games.filter((g) => g.draw).length;
  return {
    n: games.length, w, d, l: games.length - w - d,
    for: avg(games.map((g) => g.for)), against: avg(games.map((g) => g.against)),
    margin: avg(games.map((g) => g.for - g.against)), winPct: games.length ? w / games.length : 0,
  };
}

export function verdict(a: ImpactSide, b: ImpactSide, unit: string): Impact["verdict"] {
  if (!b.n) return { text: "He hasn't missed a game for them in the data, so there's no without sample yet.", tone: "neutral", small: true };
  const small = b.n < 5;
  const dm = b.margin - a.margin, dw = b.winPct - a.winPct;
  const f = (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(1)}`;
  const parts = [`${f(b.for - a.for)} ${unit} scored`, `${f(b.against - a.against)} allowed`, `margin ${f(dm)}`];
  const tone = dm <= -2 || dw <= -0.1 ? "neg" : dm >= 2 || dw >= 0.1 ? "pos" : "neutral";
  const read = tone === "neg" ? "They're worse without him." : tone === "pos" ? "They've been no worse without him." : "Little change without him.";
  return { text: `Without him: ${parts.join(", ")}, win rate ${Math.round(a.winPct * 100)}% to ${Math.round(b.winPct * 100)}% (${b.n} game${b.n === 1 ? "" : "s"}). ${read}`, tone, small };
}

export function bySeason(withG: ImpactGame[], without: ImpactGame[]) {
  return (["current", "last"] as const).map((s) => ({ season: s, with: withG.filter((g) => g.season === s).length, without: without.filter((g) => g.season === s).length })).filter((x) => x.with + x.without > 0);
}
