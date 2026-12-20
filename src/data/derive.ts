import type { Prop } from "./types";

/** Hit rates over a line for L5, L10, L20 and the whole season. Values are newest first. */
export function hitRates(valuesNewestFirst: number[], line: number): Prop["rates"] {
  const rate = (n?: number) => {
    const v = n ? valuesNewestFirst.slice(0, n) : valuesNewestFirst;
    return v.length ? v.filter((x) => x > line).length / v.length : 0;
  };
  return { l5: rate(5), l10: rate(10), l20: rate(20), szn: rate() };
}
