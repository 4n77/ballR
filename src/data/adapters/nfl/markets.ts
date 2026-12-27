import type { MarketDef, StatLine } from "../../types";

const g = (s: StatLine, k: string) => s[k] ?? 0;
/** Rushing and receiving touchdowns: what an anytime touchdown bet pays on. Passing touchdowns don't count. */
export const scrimmageTds = (s: StatLine) => g(s, "rtd") + g(s, "rectd");

/** NFL player props the weekly box scores can settle, most common first. */
export const NFL_MARKETS: MarketDef[] = [
  { id: "pyd", label: "Passing Yards", short: "Pass Yds", kind: "ou", minLine: 149.5, locked: true, primaryStat: "pyd", max: 500, value: (s) => g(s, "pyd") },
  { id: "pry", label: "Pass+Rush Yards", short: "Pass+Rush", kind: "ou", minLine: 159.5, primaryStat: "pyd", max: 550, value: (s) => g(s, "pyd") + g(s, "ryd") },
  { id: "ptd", label: "Passing TDs", short: "Pass TD", kind: "ou", primaryStat: "ptd", max: 5.5, value: (s) => g(s, "ptd") },
  { id: "cmp", label: "Completions", short: "Comp", kind: "ou", minLine: 12.5, primaryStat: "cmp", max: 45, value: (s) => g(s, "cmp") },
  { id: "att", label: "Pass Attempts", short: "Pass Att", kind: "ou", minLine: 19.5, primaryStat: "att", max: 60, value: (s) => g(s, "att") },
  { id: "int", label: "Interceptions", short: "INT", kind: "ou", primaryStat: "int", max: 3.5, value: (s) => g(s, "int") },
  { id: "ryd", label: "Rushing Yards", short: "Rush Yds", kind: "ou", minLine: 9.5, primaryStat: "ryd", max: 220, value: (s) => g(s, "ryd") },
  { id: "rry", label: "Rush+Rec Yards", short: "Rush+Rec", kind: "ou", minLine: 19.5, primaryStat: "ryd", max: 260, value: (s) => g(s, "ryd") + g(s, "recyd") },
  { id: "car", label: "Rush Attempts", short: "Carries", kind: "ou", minLine: 4.5, primaryStat: "car", max: 35, value: (s) => g(s, "car") },
  { id: "rec", label: "Receptions", short: "Rec", kind: "ou", minLine: 1.5, primaryStat: "rec", max: 16, value: (s) => g(s, "rec") },
  { id: "recyd", label: "Receiving Yards", short: "Rec Yds", kind: "ou", minLine: 9.5, primaryStat: "recyd", max: 220, value: (s) => g(s, "recyd") },
  { id: "atd", label: "Touchdowns", short: "Touchdowns", kind: "yesno", primaryStat: "td", max: 0.5, value: (s) => (scrimmageTds(s) >= 1 ? 1 : 0) },
  { id: "td2", label: "2+ TDs", short: "2+ TD", kind: "yesno", primaryStat: "td", max: 0.5, value: (s) => (scrimmageTds(s) >= 2 ? 1 : 0) },
  { id: "fpts", label: "Fantasy Score (PPR)", short: "Fantasy", kind: "ou", minLine: 4.5, primaryStat: "fpts", max: 60, value: (s) => g(s, "fpts") },
  { id: "tgt", label: "Targets", short: "Tgt", kind: "ou", primaryStat: "tgt", max: 18, noValue: true, value: (s) => g(s, "tgt") },
  { id: "sk", label: "Sacks Taken", short: "Sacked", kind: "ou", primaryStat: "sk", max: 8, noValue: true, value: (s) => g(s, "sk") },
  // Defenders. A half sack (shared) counts as recording one.
  { id: "dsk", label: "To Record a Sack", short: "Sack", kind: "yesno", primaryStat: "dsk", max: 0.5, value: (s) => (g(s, "dsk") > 0 ? 1 : 0) },
];
/** First quarter and first half of the yardage and catch markets, from play-by-play. Player pages only. */
function periodMarkets(): MarketDef[] {
  const base: [string, string, string, string, string[], number][] = [
    ["pyd", "Passing Yards", "Pass Yds", "pyd", ["pyd"], 500],
    ["ryd", "Rushing Yards", "Rush Yds", "ryd", ["ryd"], 220],
    ["rec", "Receptions", "Rec", "rec", ["rec"], 16],
    ["recyd", "Receiving Yards", "Rec Yds", "recyd", ["recyd"], 220],
    ["rry", "Rush+Rec Yards", "Rush+Rec", "ryd", ["ryd", "recyd"], 260],
    ["pry", "Pass+Rush Yards", "Pass+Rush", "pyd", ["pyd", "ryd"], 550],
  ];
  return base.flatMap(([id, label, short, primaryStat, keys, max]) => (["q1", "h1"] as const).map((p): MarketDef => ({
    id: `${p}${id}`, label: `${p === "q1" ? "1st Quarter" : "1st Half"} ${label}`, short: `${p === "q1" ? "Q1" : "1H"} ${short}`, kind: "ou",
    primaryStat, max: Math.ceil(max * (p === "q1" ? 0.4 : 0.65)) + 0.5, noValue: true, cardOnly: true, parent: id, period: p, needs: "q1rec",
    value: (s) => keys.reduce((a, k) => a + g(s, `${p}${k}`), 0),
  })));
}

/** Defensive groups: only the sack market applies. */
export const NFL_DEF = new Set(["DL", "LB"]);
NFL_MARKETS.push(...periodMarkets());
export const NFL_MARKET_MAP = Object.fromEntries(NFL_MARKETS.map((m) => [m.id, m]));

/** Which markets suit each position, given his averages. */
export function nflEligible(marketId: string, pos: string, s: StatLine): boolean {
  // A quarter or half goes with its full-game market.
  const base = marketId.replace(/^(q1|h1)/, "");
  if (base !== marketId) return nflEligible(base, pos, s);
  const qb = pos === "QB";
  if (NFL_DEF.has(pos)) return marketId === "dsk" && (s.dsk >= 0.12 || s.qbh >= 0.5);
  switch (marketId) {
    case "pyd": case "ptd": case "cmp": case "att": case "int": case "pry": case "sk": return qb && s.att >= 15;
    case "ryd": case "car": return qb ? s.att >= 15 : s.car >= 1.5;
    case "rec": case "recyd": case "tgt": return !qb && s.tgt >= 1.5;
    case "rry": return pos === "RB" && s.car + s.rec >= 4;
    case "atd": return !qb ? s.car + s.tgt >= 2.5 : s.car >= 3;
    case "td2": return !qb && s.td >= 0.4;
    case "fpts": return s.fpts >= 4;
    default: return false;
  }
}

/** Markets that fit each position, for players with no line this week. Props always count too. */
export const POS_MARKETS: Record<string, string[]> = {
  QB: ["pyd", "pry", "ptd", "cmp", "att", "int", "ryd", "car", "atd", "fpts", "sk"],
  RB: ["ryd", "rry", "car", "rec", "recyd", "atd", "td2", "fpts", "tgt"],
  WR: ["rec", "recyd", "tgt", "atd", "td2", "fpts", "ryd", "car"],
  TE: ["rec", "recyd", "tgt", "atd", "td2", "fpts"],
  DL: ["dsk"],
  LB: ["dsk"],
};

export const NFL_STATS: { key: string; label: string; long: string }[] = [
  { key: "pyd", label: "Pass Yds", long: "Passing yards" },
  { key: "ptd", label: "Pass TD", long: "Passing touchdowns" },
  { key: "cmp", label: "Comp", long: "Completions" },
  { key: "att", label: "Att", long: "Pass attempts" },
  { key: "int", label: "INT", long: "Interceptions" },
  { key: "car", label: "Car", long: "Carries" },
  { key: "ryd", label: "Rush Yds", long: "Rushing yards" },
  { key: "rtd", label: "Rush TD", long: "Rushing touchdowns" },
  { key: "tgt", label: "Tgt", long: "Targets" },
  { key: "rec", label: "Rec", long: "Receptions" },
  { key: "recyd", label: "Rec Yds", long: "Receiving yards" },
  { key: "rectd", label: "Rec TD", long: "Receiving touchdowns" },
  { key: "fpts", label: "Fantasy", long: "Fantasy points (PPR)" },
  { key: "dsk", label: "Sacks", long: "Sacks" },
  { key: "qbh", label: "QB Hits", long: "Quarterback hits" },
  { key: "tkl", label: "Tkl", long: "Tackles" },
  { key: "tfl", label: "TFL", long: "Tackles for loss" },
  { key: "min", label: "Snap %", long: "Snap share" },
];
/** The stats that matter for each position, for averages and rankings. */
export const POS_STATS: Record<string, string[]> = {
  QB: ["pyd", "ptd", "cmp", "att", "int", "car", "ryd", "rtd", "fpts", "min"],
  RB: ["car", "ryd", "rtd", "tgt", "rec", "recyd", "rectd", "fpts", "min"],
  WR: ["tgt", "rec", "recyd", "rectd", "tshare", "airyd", "fpts", "min"],
  TE: ["tgt", "rec", "recyd", "rectd", "tshare", "fpts", "min"],
  DL: ["dsk", "qbh", "tkl", "tfl", "min"],
  LB: ["dsk", "qbh", "tkl", "tfl", "min"],
};

export const NFL_DVP_STATS: { key: string; label: string }[] = [
  { key: "fpts", label: "FPTS" },
  { key: "pyd", label: "PASS YD" },
  { key: "ptd", label: "PASS TD" },
  { key: "cmp", label: "COMP" },
  { key: "att", label: "ATT" },
  { key: "int", label: "INT" },
  { key: "sk", label: "SACK" },
  { key: "ryd", label: "RUSH YD" },
  { key: "car", label: "CAR" },
  { key: "tgt", label: "TGT" },
  { key: "rec", label: "REC" },
  { key: "recyd", label: "REC YD" },
  { key: "td", label: "TD" },
  { key: "dsk", label: "SACKS" },
  { key: "qbh", label: "QB HITS" },
];
/** DvP columns worth showing for each group (QBs catch nothing; receivers rarely throw). */
export const DVP_FOR: Record<string, string[]> = {
  QB: ["fpts", "pyd", "ptd", "cmp", "att", "int", "sk", "ryd", "car", "td"],
  RB: ["fpts", "ryd", "car", "tgt", "rec", "recyd", "td"],
  WR: ["fpts", "tgt", "rec", "recyd", "td"],
  TE: ["fpts", "tgt", "rec", "recyd", "td"],
  DL: ["dsk", "qbh"],
  LB: ["dsk", "qbh"],
  rb1: ["fpts", "ryd", "car", "tgt", "rec", "recyd", "td"],
  rb2: ["fpts", "ryd", "car", "tgt", "rec", "recyd", "td"],
  wr1: ["fpts", "tgt", "rec", "recyd", "td"],
  wr2: ["fpts", "tgt", "rec", "recyd", "td"],
  te1: ["fpts", "tgt", "rec", "recyd", "td"],
};
export const NFL_RADAR_STATS = ["fpts", "ryd", "recyd", "rec", "td"];
