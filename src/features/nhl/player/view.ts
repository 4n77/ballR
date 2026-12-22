import { createContext, useContext } from "react";
import type { NhlPlayer, NhlWorld } from "@/data/nhl/world";
import type { NhlStat, RawFixture } from "@/data/nhl/types";
import type { NhlProp, NhlStatDef } from "@/data/nhl/model";
import type { Filter, FilterCtx, Game, PosKey } from "@/data/nhl/analysis";
import type { Side } from "@/store/side";
import type { Team } from "@/data/types";

export interface DefCell { allowed: number; rank: number; n: number; y: number; vsLeague: number }

/** Everything the NHL player page's parts share. */
export interface NhlView {
  w: NhlWorld;
  pid: number;
  player?: NhlPlayer;
  team: number | null;
  pos: PosKey;
  goalie: boolean;
  stat: NhlStatDef;
  stats: NhlStatDef[];
  setStat: (k: NhlStat) => void;
  line: number;
  defaultLine: number;
  setLine: (n: number) => void;
  side: Side;
  setSide: (s: Side) => void;
  filter: Filter;
  patch: (p: Partial<Filter>) => void;
  reset: () => void;
  all: Game[];
  pool: Game[];
  games: Game[];
  next: RawFixture | null;
  nextOpp: number | null;
  prop?: NhlProp;
  pOver: number | null;
  /** What an opponent allows the stat on screen to his position, per game. Rank 1 allows the least. */
  def: (team: number) => DefCell | null;
  ctx: FilterCtx;
  asTeam: (id: number) => Team;
  name: (id: number) => string;
}

export const NhlViewContext = createContext<NhlView | null>(null);
export function useNv() {
  const v = useContext(NhlViewContext);
  if (!v) throw new Error("useNv outside the NHL player page");
  return v;
}
