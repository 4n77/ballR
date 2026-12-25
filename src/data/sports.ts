import type { SportMeta } from "./types";

/** Sport registry. Flip status to "live" once an adapter is registered in adapters/index.ts. */
export const SPORTS: SportMeta[] = [
  { id: "nba", name: "Basketball", short: "NBA", status: "live", logo: "https://sports.bzzoiro.com/img/basketball/league/1/?bg=transparent", emoji: "🏀" },
  { id: "euroleague", name: "EuroLeague basketball", short: "EuroLeague", status: "live", beta: true, logo: `${import.meta.env.BASE_URL}sports/euroleague.png`, emoji: "🏀" },
  { id: "wnba", name: "Off-season", short: "WNBA", status: "soon", starts: "MAY", offseason: true, logo: `${import.meta.env.BASE_URL}sports/wnba.png`, emoji: "🏀" },
  { id: "racing", name: "Horse racing", short: "Racing", status: "live", beta: true, emoji: "🏇" },
  { id: "soccer", name: "Soccer", short: "Soccer", status: "live", logo: `${import.meta.env.BASE_URL}sports/soccer.png`, logoDark: `${import.meta.env.BASE_URL}sports/soccer-dark.png`, emoji: "⚽" },
  {
    id: "tennis", name: "Tennis", short: "Tennis", status: "external", emoji: "🎾",
    href: "https://tennis.zizzi3331.workers.dev/", brand: "tennisplug", logo: `${import.meta.env.BASE_URL}tennisplug.png`,
  },
  { id: "nfl", name: "American football", short: "NFL", status: "live", beta: true, logo: `${import.meta.env.BASE_URL}sports/nfl.png`, emoji: "🏈" },
  { id: "afl", name: "Aussie rules", short: "AFL", status: "soon", starts: "03/27", logo: `${import.meta.env.BASE_URL}sports/afl.png`, emoji: "🏉" },
  { id: "nhl", name: "Ice hockey", short: "NHL", status: "live", logo: `${import.meta.env.BASE_URL}sports/nhl.png`, emoji: "🏒" },
  { id: "darts", name: "Darts", short: "Darts", status: "live", beta: true, emoji: "🎯" },
  { id: "mlb", name: "Baseball", short: "MLB", status: "soon", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/mlb.png", emoji: "⚾" },
  { id: "cricket", name: "Cricket", short: "Cricket", status: "soon", emoji: "🏏" },
];
