import type { MarketDef, StatLine } from "../../types";

const g = (s: StatLine, k: string) => s[k] ?? 0;
const fantasy = (s: StatLine) =>
  g(s, "pts") + 1.2 * g(s, "reb") + 1.5 * g(s, "ast") + 3 * g(s, "stl") + 3 * g(s, "blk") - g(s, "tov");
const doubles = (s: StatLine) =>
  ["pts", "reb", "ast", "stl", "blk"].filter((k) => g(s, k) >= 10).length;

/** All 22 NBA prop markets, in default display order. */
export const NBA_MARKETS: MarketDef[] = [
  { id: "pts", label: "Points", short: "Pts", kind: "ou", locked: true, primaryStat: "pts", value: (s) => g(s, "pts") },
  { id: "ast", label: "Assists", short: "Ast", kind: "ou", primaryStat: "ast", value: (s) => g(s, "ast") },
  { id: "reb", label: "Rebounds", short: "Reb", kind: "ou", primaryStat: "reb", value: (s) => g(s, "reb") },
  { id: "fg3m", label: "Threes", short: "3pt", kind: "ou", primaryStat: "fg3m", value: (s) => g(s, "fg3m") },
  { id: "pa", label: "Pts+Ast", short: "P+A", kind: "ou", primaryStat: "pts", value: (s) => g(s, "pts") + g(s, "ast") },
  { id: "pr", label: "Pts+Reb", short: "P+R", kind: "ou", primaryStat: "pts", value: (s) => g(s, "pts") + g(s, "reb") },
  { id: "ra", label: "Reb+Ast", short: "R+A", kind: "ou", primaryStat: "reb", value: (s) => g(s, "reb") + g(s, "ast") },
  { id: "pra", label: "Pts+Reb+Ast", short: "PRA", kind: "ou", primaryStat: "pts", value: (s) => g(s, "pts") + g(s, "reb") + g(s, "ast") },
  { id: "dd", label: "Double Double", short: "Dbl-Dbl", kind: "yesno", primaryStat: "reb", value: (s) => (doubles(s) >= 2 ? 1 : 0) },
  { id: "td", label: "Triple Double", short: "Trp-Dbl", kind: "yesno", primaryStat: "ast", value: (s) => (doubles(s) >= 3 ? 1 : 0) },
  { id: "fpp", label: "Fantasy Score (PrizePicks)", short: "FS PP", kind: "ou", primaryStat: "pts", value: (s) => Math.round(fantasy(s) * 10) / 10 },
  { id: "fud", label: "Fantasy Score (Underdog)", short: "FS UD", kind: "ou", primaryStat: "pts", value: (s) => Math.round(fantasy(s) * 10) / 10 },
  { id: "q1pts", label: "1Q Pts", short: "1Q Pts", kind: "ou", primaryStat: "pts", value: (s) => g(s, "q1pts") },
  { id: "q1ast", label: "1Q Ast", short: "1Q Ast", kind: "ou", primaryStat: "ast", value: (s) => g(s, "q1ast") },
  { id: "q1reb", label: "1Q Reb", short: "1Q Reb", kind: "ou", primaryStat: "reb", value: (s) => g(s, "q1reb") },
  { id: "h1pts", label: "1H Pts", short: "1H Pts", kind: "ou", primaryStat: "pts", value: (s) => g(s, "h1pts") },
  { id: "stl", label: "Steals", short: "Stl", kind: "ou", primaryStat: "stl", value: (s) => g(s, "stl") },
  { id: "blk", label: "Blocks", short: "Blk", kind: "ou", primaryStat: "blk", value: (s) => g(s, "blk") },
  { id: "sb", label: "Stl+Blk", short: "S+B", kind: "ou", primaryStat: "stl", value: (s) => g(s, "stl") + g(s, "blk") },
  { id: "tov", label: "Turnovers", short: "TO", kind: "ou", primaryStat: "tov", value: (s) => g(s, "tov") },
  { id: "pf", label: "Fouls", short: "PF", kind: "ou", primaryStat: "pf", value: (s) => g(s, "pf") },
  { id: "fta", label: "FT Attempted", short: "FTA", kind: "ou", primaryStat: "fta", value: (s) => g(s, "fta") },
];

export const NBA_MARKET_MAP = Object.fromEntries(NBA_MARKETS.map((m) => [m.id, m]));

/** Stats shown in the season averages carousel and rankings. */
export const NBA_STATS: { key: string; label: string; long: string }[] = [
  { key: "pts", label: "Pts", long: "Points" },
  { key: "reb", label: "Reb", long: "Rebounds" },
  { key: "ast", label: "Ast", long: "Assists" },
  { key: "fg3m", label: "3PM", long: "Threes made" },
  { key: "stl", label: "Stl", long: "Steals" },
  { key: "blk", label: "Blk", long: "Blocks" },
  { key: "tov", label: "TO", long: "Turnovers" },
  { key: "pf", label: "PF", long: "Fouls" },
  { key: "fta", label: "FTA", long: "FT attempted" },
  { key: "min", label: "Min", long: "Minutes" },
];

/** Stats used on the Defence vs Position table and radar. */
export const DVP_STATS: { key: string; label: string }[] = [
  { key: "pts", label: "PTS" },
  { key: "reb", label: "REB" },
  { key: "ast", label: "AST" },
  { key: "tov", label: "TO" },
  { key: "pf", label: "PF" },
  { key: "fgm", label: "FGM" },
  { key: "fg3m", label: "3PM" },
  { key: "ftm", label: "FTM" },
  { key: "stl", label: "STL" },
  { key: "blk", label: "BLK" },
];

export const RADAR_STATS = ["tov", "pf", "fgm", "fg3m", "ftm"];
