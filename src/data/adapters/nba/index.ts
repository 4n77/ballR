import type { SportAdapter } from "../types";
import { NBA_MARKETS, NBA_STATS, DVP_STATS, RADAR_STATS } from "./markets";
import * as data from "./snapshot";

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

  getSlate: data.getSlate,
  getPlayerDetail: data.getPlayerDetail,
  getDepthChart: data.getDepthChart,
  getAbsences: data.getAbsences,
  getTeamContext: data.getTeamContext,
  getDefenseVsPosition: data.getDvp,
  getDefenseWindow: data.getDvpWindow,
  getSimilar: data.getSimilar,
  getRankings: data.getRankings,
  getGameOdds: data.getGameOdds,
};
