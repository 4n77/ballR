import type {
  Absence, Bookmaker, DepthSlot, DvpRow, GameOdds, MarketDef, PlayerDetail, RankingRow, SimilarRow, Slate, SportId, TeamContext,
} from "../types";

/**
 * Contract every sport implements. The UI only talks to this interface,
 * so adding NFL, tennis or AFL means writing one adapter and registering it.
 * Methods a sport cannot support should return an empty result; the UI shows an empty state.
 */
export interface SportAdapter {
  sport: SportId;
  markets: MarketDef[];
  positions: string[];
  positionNames: Record<string, string>;
  /** Bookmakers that price player props. Empty when lines come from the model. */
  books: Bookmaker[];
  stats: { key: string; label: string; long: string }[];
  dvpStats: { key: string; label: string }[];
  radarStats: string[];

  getSlate(): Promise<Slate>;
  getPlayerDetail(playerId: string): Promise<PlayerDetail | null>;
  getDepthChart(teamId: string): Promise<DepthSlot[]>;
  getAbsences(teamId: string): Promise<Absence[]>;
  getTeamContext(teamId: string, startsAt: string): Promise<TeamContext>;
  getDefenseVsPosition(teamId: string, position: string): Promise<DvpRow[]>;
  getDefenseWindow(teamId: string, position: string, window: "szn" | "l10" | "l5"): Promise<Record<string, number>>;
  getSimilar(playerId: string, opponentId: string, position: string, marketId: string): Promise<SimilarRow[]>;
  getRankings(playerId: string): Promise<RankingRow[]>;
  getGameOdds(gameId: string): Promise<GameOdds | null>;
}
