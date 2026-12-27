import type { MarketDef, StatLine } from "../../types";

const g = (s: StatLine, k: string) => s[k] ?? 0;
const fantasy = (s: StatLine) =>
  g(s, "pts") + 1.2 * g(s, "reb") + 1.5 * g(s, "ast") + 3 * g(s, "stl") + 3 * g(s, "blk") - g(s, "tov");
const doubles = (s: StatLine) =>
  ["pts", "reb", "ast", "stl", "blk"].filter((k) => g(s, k) >= 10).length;

/** First-quarter and first-half points, rebounds, assists and PRA, from play-by-play. Player pages only. */
function periodMarkets(): MarketDef[] {
  const base: [string, string, string, (s: StatLine, p: string) => number, number][] = [
    ["pts", "Points", "Pts", (s, p) => g(s, `${p}pts`), 50],
    ["reb", "Rebounds", "Reb", (s, p) => g(s, `${p}reb`), 30],
    ["ast", "Assists", "Ast", (s, p) => g(s, `${p}ast`), 20],
    ["pra", "Pts+Reb+Ast", "PRA", (s, p) => g(s, `${p}pts`) + g(s, `${p}reb`) + g(s, `${p}ast`), 75],
  ];
  return base.flatMap(([id, label, short, fn, max]) => (["q1", "h1"] as const).map((p): MarketDef => ({
    id: `${p}${id}`, label: `${p === "q1" ? "1st Quarter" : "1st Half"} ${label}`, short: `${p === "q1" ? "Q1" : "1H"} ${short}`, kind: "ou",
    primaryStat: id === "pra" ? "pts" : id, max: Math.ceil(max * (p === "q1" ? 0.35 : 0.6)) + 0.5, noValue: true, cardOnly: true,
    parent: id, period: p, needs: "q1pts", value: (s) => fn(s, p),
  })));
}

/** NBA prop markets the data source can settle from box scores, in display order: points, rebounds, assists, then the rest. */
export const NBA_MARKETS: MarketDef[] = [
  { id: "pts", label: "Points", short: "Pts", kind: "ou", minLine: 3.5, locked: true, primaryStat: "pts", max: 50, value: (s) => g(s, "pts") },
  { id: "reb", label: "Rebounds", short: "Reb", kind: "ou", minLine: 1.5, primaryStat: "reb", max: 30, value: (s) => g(s, "reb") },
  { id: "ast", label: "Assists", short: "Ast", kind: "ou", minLine: 1.5, primaryStat: "ast", max: 20, value: (s) => g(s, "ast") },
  { id: "fg3m", label: "Threes", short: "3pt", kind: "ou", primaryStat: "fg3m", max: 10, value: (s) => g(s, "fg3m") },
  { id: "pra", label: "Pts+Reb+Ast", short: "PRA", kind: "ou", minLine: 7.5, primaryStat: "pts", max: 75, value: (s) => g(s, "pts") + g(s, "reb") + g(s, "ast") },
  { id: "pr", label: "Pts+Reb", short: "P+R", kind: "ou", minLine: 5.5, primaryStat: "pts", max: 65, value: (s) => g(s, "pts") + g(s, "reb") },
  { id: "pa", label: "Pts+Ast", short: "P+A", kind: "ou", minLine: 5.5, primaryStat: "pts", max: 60, value: (s) => g(s, "pts") + g(s, "ast") },
  { id: "ra", label: "Reb+Ast", short: "R+A", kind: "ou", minLine: 3.5, primaryStat: "reb", max: 40, value: (s) => g(s, "reb") + g(s, "ast") },
  { id: "stl", label: "Steals", short: "Stl", kind: "ou", noPicks: true, primaryStat: "stl", max: 10, value: (s) => g(s, "stl") },
  { id: "blk", label: "Blocks", short: "Blk", kind: "ou", noPicks: true, primaryStat: "blk", max: 10, value: (s) => g(s, "blk") },
  { id: "sb", label: "Stl+Blk", short: "S+B", kind: "ou", noPicks: true, primaryStat: "stl", max: 12, value: (s) => g(s, "stl") + g(s, "blk") },
  { id: "tov", label: "Turnovers", short: "TO", kind: "ou", primaryStat: "tov", max: 10, noValue: true, cardOnly: true, value: (s) => g(s, "tov") },
  { id: "pf", label: "Fouls", short: "PF", kind: "ou", primaryStat: "pf", max: 6, noValue: true, cardOnly: true, value: (s) => g(s, "pf") },
  { id: "dd", label: "Double Double", short: "Dbl-Dbl", kind: "yesno", primaryStat: "reb", max: 0.5, value: (s) => (doubles(s) >= 2 ? 1 : 0) },
  { id: "td", label: "Triple Double", short: "Trp-Dbl", kind: "yesno", primaryStat: "ast", max: 0.5, value: (s) => (doubles(s) >= 3 ? 1 : 0) },
  { id: "fpp", label: "Fantasy Score (PrizePicks)", short: "FS PP", kind: "ou", minLine: 10.5, primaryStat: "pts", max: 80, value: (s) => Math.round(fantasy(s) * 10) / 10 },
  { id: "fb", label: "First Basket", short: "1st bkt", kind: "yesno", primaryStat: "pts", max: 0.5, noValue: true, cardOnly: true, needs: "fbk", value: (s) => g(s, "fbk") },
  ...periodMarkets(),
  // Shooting volume: player pages only, never on the board or home screen.
  { id: "fgm", label: "Field Goals Made", short: "FGM", kind: "ou", primaryStat: "pts", max: 25, noValue: true, noPicks: true, cardOnly: true, value: (s) => g(s, "fgm") },
  { id: "fga", label: "Field Goals Attempted", short: "FGA", kind: "ou", primaryStat: "pts", max: 40, noValue: true, noPicks: true, cardOnly: true, value: (s) => g(s, "fga") },
  { id: "fg2m", label: "2PT Made", short: "2PTM", kind: "ou", primaryStat: "pts", max: 20, noValue: true, noPicks: true, cardOnly: true, value: (s) => g(s, "fgm") - g(s, "fg3m") },
  { id: "ftm", label: "FT Made", short: "FTM", kind: "ou", primaryStat: "ftm", max: 20, noValue: true, noPicks: true, cardOnly: true, value: (s) => g(s, "ftm") },
  { id: "fta", label: "FT Attempted", short: "FTA", kind: "ou", primaryStat: "fta", max: 20, noValue: true, noPicks: true, cardOnly: true, value: (s) => g(s, "fta") },
  { id: "fud", label: "Fantasy Score (Underdog)", short: "FS UD", kind: "ou", minLine: 10.5, primaryStat: "pts", max: 80, value: (s) => Math.round(fantasy(s) * 10) / 10 },
];

// The feed skips 0.5 and 1.5 lines (a 0.5 steals or 1.5 threes says little); player pages still show them.
for (const m of NBA_MARKETS) if (m.kind === "ou" && !m.parent) m.minLine = Math.max(m.minLine ?? 0, 2.5);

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
