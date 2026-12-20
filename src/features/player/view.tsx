import { createContext, useContext } from "react";
import type { GameFilter, GameRecord, FilterContext } from "@/stats/engine";
import type { MarketDef, Player, PlayerDetail, Prop, Team } from "@/data/types";

/** Everything the player page's tabs share: the selected market and line, and the filtered games. */
export interface PlayerView extends FilterContext {
  data: PlayerDetail;
  market: MarketDef;
  prop: Prop | null;
  line: number;
  defaultLine: number;
  setLine: (n: number) => void;
  filter: GameFilter;
  patch: (p: Partial<GameFilter>) => void;
  reset: () => void;
  /** Games in the timeframe, and those that pass every filter. Newest first. */
  pool: GameRecord[];
  games: GameRecord[];
  teams: Record<string, Team>;
  players: Record<string, Player>;
  statLabel: (k: string) => string;
  /** Apply "without this teammate", or remove it when already applied, and bring the chart into view. */
  toggleWithout: (playerId: string) => void;
  setTab: (tab: string) => void;
}

export const ViewContext = createContext<PlayerView | null>(null);

export function useView() {
  const v = useContext(ViewContext);
  if (!v) throw new Error("useView outside the player page");
  return v;
}
