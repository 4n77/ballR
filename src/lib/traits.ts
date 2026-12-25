import type { Trait } from "@/data/types";

/** One label: shown when `on`, strongest `score` first. */
export interface TraitRule { key: string; label: string; kind: Trait["kind"]; on: boolean; score: number; detail: () => string }

export const overBy = (v: number, t: number) => (t ? (v - t) / t : 0);
export const underBy = (v: number, t: number) => (t ? (t - v) / t : 0);
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/** At most `max` strengths then `max` weaknesses. */
export function pickTraits(rules: TraitRule[], max = 4): Trait[] {
  const pick = (kind: Trait["kind"]) => rules.filter((r) => r.kind === kind && r.on).sort((x, y) => y.score - x.score).slice(0, max)
    .map((r) => ({ key: r.key, label: r.label, kind: r.kind, detail: r.detail() }));
  return [...pick("strength"), ...pick("weakness")];
}

/** Rank of `mine` (1 = highest) in a pool of values, and whether it is in the top `share`. */
export function ranker(values: number[]) {
  const n = values.length;
  return (mine: number, share = 0.1) => {
    const rank = values.filter((v) => v > mine).length + 1;
    return { rank, of: n, top: n >= 15 && rank <= Math.ceil(n * share) };
  };
}
