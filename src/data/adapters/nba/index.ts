import type { SportAdapter } from "../types";
import { NBA_MARKETS, NBA_STATS, DVP_STATS, RADAR_STATS } from "./markets";
import * as data from "./snapshot";
import { getShotData } from "./shots";
import { getInjuryReport } from "./injuries";

/** NBA adapter. Data comes from the snapshot built by scripts/build-data.mjs. */
export const nbaAdapter: SportAdapter = {
  sport: "nba",
  markets: NBA_MARKETS,
  positions: ["G", "F", "C"],
  positionNames: { G: "guards", F: "forwards", C: "centres" },
  books: [],
  stats: NBA_STATS,
  dvpStats: DVP_STATS,
  radarStats: RADAR_STATS,
  dvpGroups: { pos: data.POSITION_GROUPS, style: data.STYLE_GROUPS },

  getSlate: data.getSlate,
  resolvePlayer: data.resolvePlayer,
  getPlayerDetail: data.getPlayerDetail,
  getOppRanks: data.getOppRanks,
  getDepthChart: data.getDepthChart,
  getAbsences: data.getAbsences,
  getInjuryHistory: data.getInjuryHistory,
  getInjuryImpact: data.getInjuryImpact,
  getTeamContext: data.getTeamContext,
  getDefenseVsPosition: data.getDvp,
  getDefenseWindow: data.getDvpWindow,
  getDvpTable: data.getDvpTable,
  getDefenders: data.getDefenders,
  getPlayedGameIds: data.getPlayedGameIds,
  getSimilar: data.getSimilar,
  getRankings: data.getRankings,
  getTraits: data.getTraits,
  getGameOdds: data.getGameOdds,
  getShotData,
  getInjuryReport,
};
