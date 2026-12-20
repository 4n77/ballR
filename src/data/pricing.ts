import { fairOdds, lineProbs, projectionOf, stdDev, yesProbs, type LineProbs } from "@/stats/engine";
import type { MarketDef, PlayerDetail } from "./types";

/**
 * Model chances and fair odds for one market at any line. The feed's prices come from the same
 * formula, so a line moved on the chart, a saved pick and the board always agree.
 */
export function priceAt(detail: PlayerDetail, market: MarketDef, line: number): { probs: LineProbs; over: number; under: number } {
  const prop = detail.props.find((p) => p.marketId === market.id) ?? null;
  const season = detail.games.filter((g) => g.season === "current").map((g) => market.value(g.stats));
  const probs = market.kind === "yesno"
    ? yesProbs(season)
    : lineProbs(season, prop ? prop.projection : projectionOf(season), prop ? prop.sd : stdDev(season), line);
  return { probs, over: fairOdds(probs.over, probs.push), under: fairOdds(probs.under, probs.push) };
}
