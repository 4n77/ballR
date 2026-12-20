import type {
  Bookmaker, DepthSlot, DvpRow, Injury, LineSnapshot, MarketDef, PlayType, PlayerDetail, Prop,
  RankingRow, ShotZone, SimilarRow, Slate, SportId, TeamContext,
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
  books: Bookmaker[];
  stats: { key: string; label: string; long: string }[];
  dvpStats: { key: string; label: string }[];
  radarStats: string[];

  getSlate(): Promise<Slate>;
  getPlayerDetail(playerId: string): Promise<PlayerDetail | null>;
  getDepthChart(teamId: string): Promise<DepthSlot[]>;
  getInjuries(teamId: string): Promise<Injury[]>;
  getTeamContext(teamId: string, startsAt: string): Promise<TeamContext>;
  getDefenseVsPosition(teamId: string, position: string, season: string): Promise<DvpRow[]>;
  getDefenseWindow(teamId: string, position: string, season: string, window: "szn" | "l10" | "l5"): Promise<Record<string, number>>;
  getShotProfile(playerId: string, opponentId: string, season: string): Promise<ShotZone[]>;
  getPlayTypes(playerId: string, opponentId: string): Promise<PlayType[]>;
  getSimilar(playerId: string, opponentId: string, position: string, marketId: string): Promise<SimilarRow[]>;
  getRankings(playerId: string): Promise<RankingRow[]>;
  getLineHistory(prop: Prop): Promise<LineSnapshot[]>;
}
