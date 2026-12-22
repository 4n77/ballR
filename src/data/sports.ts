import type { SportMeta } from "./types";

/** Sport registry. Flip status to "live" once an adapter is registered in adapters/index.ts. */
export const SPORTS: SportMeta[] = [
  { id: "nba", name: "Basketball", short: "NBA", status: "live", logo: "https://sports.bzzoiro.com/img/basketball/league/1/?bg=transparent", emoji: "🏀" },
  { id: "soccer", name: "Soccer", short: "Soccer", status: "live", emoji: "⚽" },
  { id: "nfl", name: "American football", short: "NFL", status: "soon", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png", emoji: "🏈" },
  { id: "tennis", name: "Tennis", short: "Tennis", status: "soon", emoji: "🎾" },
  
  { id: "afl", name: "Aussie rules", short: "AFL", status: "soon", emoji: "🏉" },
  { id: "nhl", name: "Ice hockey", short: "NHL", status: "soon", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/nhl.png", emoji: "🏒" },
  { id: "mlb", name: "Baseball", short: "MLB", status: "soon", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/mlb.png", emoji: "⚾" },
  { id: "cricket", name: "Cricket", short: "Cricket", status: "soon", emoji: "🏏" },
];
