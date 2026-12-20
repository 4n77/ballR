import type { SportAdapter } from "../types";
import { NBA_MARKETS, NBA_STATS, DVP_STATS, RADAR_STATS } from "./markets";
import { BOOKS } from "./teams";
import * as mock from "./mock";
import { createNbaApiSource } from "./api";

const source = import.meta.env.VITE_DATA_SOURCE === "api" ? createNbaApiSource() : null;

/**
 * NBA adapter. Sample data by default. With VITE_DATA_SOURCE=api the slate comes from
 * the Bzzoiro Basketball API (through the server proxy); sections the API does not cover
 * still use the sample model until a source for them is added.
 */
export const nbaAdapter: SportAdapter = {
  sport: "nba",
  markets: NBA_MARKETS,
  positions: ["PG", "SG", "SF", "PF", "C"],
  books: BOOKS,
  stats: NBA_STATS,
  dvpStats: DVP_STATS,
  radarStats: RADAR_STATS,

  getSlate: async () => (source ? source.getSlate() : mock.getSlate()),
  getPlayerDetail: async (id) => (source ? source.getPlayerDetail(id) : mock.getPlayerDetail(id)),
  getDepthChart: async (teamId) => mock.getDepthChart(teamId),
  getInjuries: async (teamId) => mock.getInjuries(teamId),
  getTeamContext: async (teamId, startsAt) => mock.getTeamContext(teamId, startsAt),
  getDefenseVsPosition: async (teamId, pos, season) => mock.getDvp(teamId, pos, season),
  getDefenseWindow: async (teamId, pos, season, w) => mock.getDvpWindow(teamId, pos, season, w),
  getShotProfile: async (pid, opp, season) => mock.getShotProfile(pid, opp, season),
  getPlayTypes: async (pid, opp) => mock.getPlayTypes(pid, opp),
  getSimilar: async (pid, opp, pos, m) => mock.getSimilar(pid, opp, pos, m),
  getRankings: async (pid) => mock.getRankings(pid),
  getLineHistory: async (prop) => mock.getLineHistory(prop),
};
