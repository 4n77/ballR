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
  pens: [number, number];
  /** [minute (added time as hundredths), home 1/0, scorer, 0 normal / 1 penalty / 2 own goal] */
  goals: [number, number, number, number][];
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
  lineup: { st: string; h: number[]; a: number[]; out: number[] } | null;
}

export interface RawSoccer {
  v: 1;
  generatedAt: string;
  source: string;
  leagues: { id: number; name: string; country: string; season: number; seasonName: string }[];
  teams: Record<string, { n: string }>;
  players: Record<string, { n: string; s: string; pos: string; t: number | null; inj: [string, string | null, string | null] | null; gone?: 1 }>;
  refs: Record<string, { n: string; m: number; y: number; r: number }>;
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

export type PlayerStatKey = "goals" | "assists" | "ga" | "shots" | "sot" | "yellow" | "fouls" | "tackles" | "passes" | "fouled" | "saves";
export type PlayerStats = Record<PlayerStatKey, number> & { xg: number; xa: number; red: number };
