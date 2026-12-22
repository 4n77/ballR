/** Shape of public/data/soccer.json, written by scripts/build-soccer.mjs. */

/** Per side: [corners, yellows, reds, shots, on target, fouls, xG, offsides]. */
export type Side = [number, number, number, number, number, number, number, number];

export interface RawMatch {
  id: number;
  l: number; // league
  t: number; // kick-off, unix seconds
  h: number;
  a: number;
  s: [number, number];
  s1: [number | null, number | null];
  ref: number | null;
  ko: boolean;
  sh: Side | null;
  sa: Side | null;
  sh1: Side | null;
  sa1: Side | null;
  /** Style per side, see STYLE in analysis.ts. Missing before the style data arrived. */
  st?: [number[] | null, number[] | null] | null;
  pens: [number, number];
  /** [minute (added time as hundredths), home 1/0, scorer, 0 normal / 1 penalty / 2 own goal] */
  goals: [number, number, number, number][];
  /** Cards: [minute (added time as hundredths), player, 0 yellow / 1 second yellow / 2 red, home 1/0]. Missing on older data. */
  cd?: [number, number, number, number][];
}

export interface RawFixture {
  id: number;
  l: number;
  t: number;
  h: number;
  a: number;
  ref: number | null;
  round: string | null;
  live: boolean;
  pred: { p: [number, number, number]; xg: [number, number] } | null;
  /** market -> outcome key ("HOME", "over@2.5") -> [best price, best bookmaker, median price, books] */
  odds: Record<string, Record<string, [number, string, number, number]>>;
  /** Lineups from the feed inside three days of kick-off; fm is each side's formation. */
  lineup: { st: string; h: number[]; a: number[]; out: number[]; fm?: [string | null, string | null] } | null;
  /** Head to head, oriented to this fixture's home side: wins [home, draws, away], goals, recent [t, home, away, hs, as]. */
  h2h?: { n: number; w: [number, number, number]; g: [number, number]; recent: [number, number, number, number, number][] } | null;
}

export interface RawSoccer {
  v: 1;
  generatedAt: string;
  source: string;
  /** full: player stats, props and DvP are covered. Older files have no flag and are all full. */
  leagues: { id: number; name: string; country: string; season: number; seasonName: string; full?: number; women?: number; /** Next kickoff, unix seconds. */ next?: number | null }[];
  teams: Record<string, { n: string }>;
  players: Record<string, { n: string; s: string; pos: string; t: number | null; inj: [string, string | null, string | null] | null; gone?: 1 }>;
  refs: Record<string, { n: string; m: number; y: number; r: number }>;
  /** League tables: [team, position, played, won, drawn, lost, gf, ga, pts, xgf, xga, form] */
  standings?: Record<string, [number, number, number, number, number, number, number, number, number, number, number, string][]>;
  matches: RawMatch[];
  /** [match, player, team, minutes, started, goals, assists, shots, on target, yellow, red, fouls, tackles, passes, xG, xA, fouled, saves] */
  apps: number[][];
  fixtures: RawFixture[];
}

/** One player's line in one match. */
export interface App {
  match: number;
  t: number;
  team: number;
  opp: number;
  home: boolean;
  min: number;
  started: boolean;
  stats: PlayerStats;
}

/** obsot: shots on target from outside the box, NaN where the match has no shot map. */
export type PlayerStatKey = "goals" | "assists" | "ga" | "shots" | "sot" | "obsot" | "yellow" | "fouls" | "tackles" | "passes" | "fouled" | "saves";
export type PlayerStats = Record<PlayerStatKey, number> & { xg: number; xa: number; red: number };

/** Shot: [x from goal 0-100, y across 0-100, xG hundredths, home 1/0, type 0 goal 1 saved 2 off 3 blocked 4 woodwork, situation 0 open 1 counter 2 set piece 3 penalty, player, minute] */
export type Shot = [number, number, number, number, number, number, number, number];
export interface RawShots { v: 1; generatedAt: string; shots: Record<string, Shot[]> }
