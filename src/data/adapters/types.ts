import type { Impact } from "@/stats/impact";
import type {
  GameBox, StatWebData, Returning,
  Absence, Bookmaker, ShotData, InjuryReport, InjuryHistory, Defender, DefenderProfile, DepthChart, DvpGameRow, DvpGroupBy, DvpRow, DvpTeamRow, MatchupMetric, MatchupStat, GameOdds, MarketDef, PlayerDetail, RankingRow, SimilarRow, Slate, SportId, TeamContext, Trait,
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
  /** Ways to group opponents for defence-vs-position views. */
  dvpGroups: Record<DvpGroupBy, { key: string; label: string }[]>;

  getSlate(): Promise<Slate>;
  /** Accepts a slug or a raw id; null when unknown. */
  resolvePlayer(slugOrId: string): Promise<string | null>;
  /** For one game in the week when gameId is given, else the player's next game. */
  getPlayerDetail(playerId: string, gameId?: string): Promise<PlayerDetail | null>;
  /** Defence rank of every team against a position and stat. 1 = toughest. */
  getOppRanks(position: string, stat: string): Promise<Record<string, number>>;
  /** Likely starters by slot, bench and projected minutes; gameId adds the game script (spread). */
  getDepthChart(teamId: string, gameId?: string): Promise<DepthChart>;
  getAbsences(teamId: string): Promise<Absence[]>;
  /** A past game's score, both box scores and the regulars who missed it. */
  getGameBox?(gameId: string): Promise<GameBox | null>;
  /** Games each current player missed this season, why, and his minutes once back. */
  getInjuryHistory?(teamId: string): Promise<InjuryHistory[]>;
  /** Team results with and without a player, his role, and teammates' shifts. */
  getInjuryImpact?(teamId: string, playerId: string): Promise<Impact | null>;
  getTeamContext(teamId: string, startsAt: string): Promise<TeamContext>;
  getDefenseVsPosition(teamId: string, position: string): Promise<DvpRow[]>;
  getDefenseWindow(teamId: string, group: string, window: "szn" | "l10" | "l5", by?: DvpGroupBy): Promise<Record<string, number>>;
  getDvpTable(by: DvpGroupBy, group: string, window: "szn" | "l10" | "l5"): Promise<DvpTeamRow[]>;
  /** The games behind one team's row: each opponent's players from the group and their lines. */
  getDvpGames?(by: DvpGroupBy, group: string, teamId: string, window: "szn" | "l10" | "l5"): Promise<DvpGameRow[]>;
  /** The opponent numbers that bear on one market, most direct first. */
  getMatchupStats?(oppId: string, pos: string, marketId: string, playerId?: string): Promise<MatchupStat[]>;
  /** The same numbers for every team, for drawing the defence line. */
  getMatchupTable?(pos: string, marketId: string, playerId?: string): Promise<MatchupMetric[]>;
  getDefenders(playerId: string, opponentId: string): Promise<Defender[]>;
  /** Basketball: how positions shoot against a defender, estimated from box scores and minutes. */
  getDefenderProfile?(playerId: string): Promise<DefenderProfile | null>;
  /** Game ids in which a player took the floor. */
  getPlayedGameIds(playerId: string): Promise<Set<string>>;
  getSimilar(playerId: string, opponentId: string, position: string, marketId: string): Promise<SimilarRow[]>;
  getRankings(playerId: string): Promise<RankingRow[]>;
  /** His key numbers as percentiles against peers at his position, and the opponent's against the position. */
  getStatWeb?(playerId: string, oppId: string): Promise<StatWebData | null>;
  /** Key strengths and weaknesses from fixed thresholds on this season's box scores. */
  getTraits?(playerId: string): Promise<Trait[]>;
  getGameOdds(gameId: string): Promise<GameOdds | null>;
  /** Shot locations, shot types and play types for the season. Null when the sport or the build has none. */
  getShotData(): Promise<ShotData | null>;
  /** The league's official injury report, matched to players. Null when there is none for now. */
  getInjuryReport?(): Promise<InjuryReport | null>;
  /** Players back for the next game after an absence, by id. */
  getReturning?(): Promise<Record<string, Returning>>;
}
