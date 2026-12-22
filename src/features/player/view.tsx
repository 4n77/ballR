import { createContext, useContext } from "react";
import type { GameFilter, GameRecord, FilterContext, LineProbs } from "@/stats/engine";
import type { Side } from "@/store/side";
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
  /** Apply "with this teammate", or remove it when already applied, and bring the chart into view. */
  toggleWith: (playerId: string) => void;
  setTab: (tab: string) => void;
  sport: string;
  /** Over or under, shared with the feed. */
  side: Side;
  setSide: (s: Side) => void;
  /** Model chances and fair odds at the current line. */
  probs: LineProbs;
  price: Record<Side, number>;
}

export const ViewContext = createContext<PlayerView | null>(null);

export function useView() {
  const v = useContext(ViewContext);
  if (!v) throw new Error("useView outside the player page");
  return v;
}
