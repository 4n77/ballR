import type { SportAdapter } from "../types";
import { NBA_MARKETS, NBA_STATS, DVP_STATS, RADAR_STATS } from "./markets";
import * as data from "./snapshot";
import { withLeague, type BasketLeague } from "./snapshot";
import { getShotData, shotMetrics } from "./shots";
import { statsFromTable, type MatchupMetric } from "../../types";
import { getInjuryReport, hasReport } from "./injuries";

/**
 * Basketball adapters. Data comes from the snapshots built by scripts/build-data.mjs, one per league.
 * Shot charts are NBA only; injury reports are NBA and WNBA.
 */
function basketball(league: BasketLeague): SportAdapter {
  const L = <A extends unknown[], R>(fn: (...a: A) => R) => withLeague(league, fn);
  const nba = league === "nba";
  const rep = hasReport(league);
  // Box-score numbers, then (NBA only) shot-location numbers placed after his position's rows.
  const table = async (pos: string, marketId: string, pid?: string): Promise<MatchupMetric[]> => {
    const [base, shots] = await Promise.all([L(data.getMatchupTable)(pos, marketId, pid), nba ? shotMetrics(pos, marketId, pid) : []]);
    return [...base, ...shots];
  };
  return {
    sport: league,
    markets: NBA_MARKETS,
    positions: ["G", "F", "C"],
    positionNames: { G: "guards", F: "forwards", C: "centres" },
    books: [],
    stats: NBA_STATS,
    dvpStats: DVP_STATS,
    radarStats: RADAR_STATS,
    dvpGroups: { pos: data.POSITION_GROUPS, style: data.STYLE_GROUPS },

    getSlate: L(data.getSlate),
    resolvePlayer: L(data.resolvePlayer),
    getPlayerDetail: L(data.getPlayerDetail),
    getOppRanks: L(data.getOppRanks),
    getDepthChart: L(data.getDepthChart),
    getAbsences: L(data.getAbsences),
    getGameBox: L(data.getGameBox),
    getInjuryHistory: rep ? L(data.getInjuryHistory) : undefined,
    getInjuryImpact: L(data.getInjuryImpact),
    getTeamContext: L(data.getTeamContext),
    getDefenseVsPosition: L(data.getDvp),
    getDefenseWindow: L(data.getDvpWindow),
    getDvpTable: L(data.getDvpTable),
    getDvpGames: L(data.getDvpGames),
    getMatchupStats: async (opp, pos, marketId, pid) => statsFromTable(opp, await table(pos, marketId, pid)),
    getMatchupTable: table,
    getDefenders: L(data.getDefenders),
    getDefenderProfile: L(data.getDefenderProfile),
    getPlayedGameIds: L(data.getPlayedGameIds),
    getSimilar: L(data.getSimilar),
    getRankings: L(data.getRankings),
    getStatWeb: L(data.getStatWeb),
    getTraits: L(data.getTraits),
    getGameOdds: L(data.getGameOdds),
    getShotData: nba ? getShotData : () => Promise.resolve(null),
    getInjuryReport: rep ? () => getInjuryReport(league) : undefined,
    getReturning: rep ? L(data.getReturning) : undefined,
  };
}

export const nbaAdapter = basketball("nba");
export const euroleagueAdapter = basketball("euroleague");
export const wnbaAdapter = basketball("wnba");
/** The players list for one league, with the right data loaded. */
export const playerIndexFor = (league: BasketLeague) => withLeague(league, data.getPlayerIndex);
