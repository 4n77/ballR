import type { SportId } from "../types";
import type { SportAdapter } from "./types";
import { euroleagueAdapter, nbaAdapter, wnbaAdapter } from "./nba";
import { nflAdapter } from "./nfl";

/** Register new sports here. Sports without an adapter show as "Coming soon". */
const ADAPTERS: Partial<Record<SportId, SportAdapter>> = {
  nba: nbaAdapter,
  euroleague: euroleagueAdapter,
  wnba: wnbaAdapter,
  nfl: nflAdapter,
};

export function getAdapter(sport: SportId): SportAdapter {
  return ADAPTERS[sport] ?? nbaAdapter;
}

export function hasAdapter(sport: SportId) {
  return Boolean(ADAPTERS[sport]);
}
