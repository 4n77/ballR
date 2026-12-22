import type { SportAdapter } from "../types";
import { NBA_MARKETS, NBA_STATS, DVP_STATS, RADAR_STATS } from "./markets";
import * as data from "./snapshot";
import { withLeague, type BasketLeague } from "./snapshot";
import { getShotData } from "./shots";
import { getInjuryReport } from "./injuries";

/**
 * Basketball adapters. Data comes from the snapshots built by scripts/build-data.mjs, one per league.
 * Shot charts and the official injury report are NBA only.
 */
function basketball(league: BasketLeague): SportAdapter {
  const L = <A extends unknown[], R>(fn: (...a: A) => R) => withLeague(league, fn);
  const nba = league === "nba";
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
    getInjuryHistory: nba ? L(data.getInjuryHistory) : undefined,
    getInjuryImpact: L(data.getInjuryImpact),
    getTeamContext: L(data.getTeamContext),
    getDefenseVsPosition: L(data.getDvp),
    getDefenseWindow: L(data.getDvpWindow),
    getDvpTable: L(data.getDvpTable),
    getMatchupStats: L(data.getMatchupStats),
    getMatchupTable: L(data.getMatchupTable),
    getDefenders: L(data.getDefenders),
    getPlayedGameIds: L(data.getPlayedGameIds),
    getSimilar: L(data.getSimilar),
    getRankings: L(data.getRankings),
    getTraits: L(data.getTraits),
    getGameOdds: L(data.getGameOdds),
    getShotData: nba ? getShotData : () => Promise.resolve(null),
    getInjuryReport: nba ? getInjuryReport : undefined,
  };
}

export const nbaAdapter = basketball("nba");
export const euroleagueAdapter = basketball("euroleague");
export const wnbaAdapter = basketball("wnba");
/** The players list for one league, with the right data loaded. */
export const playerIndexFor = (league: BasketLeague) => withLeague(league, data.getPlayerIndex);
