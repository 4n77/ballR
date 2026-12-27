import type { SportAdapter } from "../types";
import { NFL_DVP_STATS, NFL_MARKETS, NFL_RADAR_STATS, NFL_STATS } from "./markets";
import * as data from "./snapshot";

/** NFL adapter: weekly box scores, snap shares, lines and the injury report from nflverse, through the same pages as basketball. */
export const nflAdapter: SportAdapter = {
  sport: "nfl",
  markets: NFL_MARKETS,
  positions: data.NFL_POSITIONS,
  positionNames: { QB: "quarterbacks", RB: "running backs", WR: "receivers", TE: "tight ends", DL: "defensive linemen", LB: "linebackers" },
  books: [],
  stats: NFL_STATS,
  dvpStats: NFL_DVP_STATS,
  radarStats: NFL_RADAR_STATS,
  dvpGroups: { pos: data.NFL_POSITION_GROUPS, style: data.NFL_STYLE_GROUPS },

  getSlate: data.getSlate,
  resolvePlayer: data.resolvePlayer,
  getPlayerDetail: data.getPlayerDetail,
  getOppRanks: data.getOppRanks,
  getDepthChart: data.getDepthChart,
  getAbsences: data.getAbsences,
  getGameBox: data.getGameBox,
  getInjuryImpact: data.getInjuryImpact,
  getTeamContext: data.getTeamContext,
  getDefenseVsPosition: data.getDvp,
  getDefenseWindow: data.getDvpWindow,
  getDvpTable: data.getDvpTable,
  getDvpGames: data.getDvpGames,
  getMatchupStats: data.getMatchupStats,
    getMatchupTable: data.getMatchupTable,
  getDefenders: data.getDefenders,
  getPlayedGameIds: data.getPlayedGameIds,
  getSimilar: data.getSimilar,
  getRankings: data.getRankings,
  getStatWeb: data.getStatWeb,
  getTraits: data.getTraits,
  getGameOdds: data.getGameOdds,
  getShotData: () => Promise.resolve(null),
  getInjuryReport: data.getInjuryReport,
  getReturning: data.getReturning,
};
