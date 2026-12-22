/** data/nhl.json, written by scripts/build-nhl.mjs. */

/** Per side: [shots on goal, hits, blocks, pim, power-play goals, power-play chances, faceoff wins, faceoffs, giveaways, takeaways] */
export type TeamLine = [number, number, number, number, number, number, number, number, number, number];
/** [period, seconds into it, home 1/0, scorer, assist 1, assist 2, strength: 0 even, 1 power play, 2 short-handed, 3 empty net] */
export type GoalRow = [number, number, number, number, number, number, number];

export interface RawGame {
  id: number;
  t: number;
  h: number;
  a: number;
  /** Final score, a shootout winner's extra goal included. */
  s: [number, number];
  /** Regulation periods: [home, away] each. */
  p: [number, number][];
  /** 0 regulation, 1 overtime, 2 shootout. */
  ot: 0 | 1 | 2;
  st: [TeamLine, TeamLine];
  goals: GoalRow[];
  po: 0 | 1;
}

/** [game, player, team, position (0 C, 1 L, 2 R, 3 D), toi s, goals, assists, points, sog, hits, blocks, pim, ppg, ppp, +/-, shifts, faceoff wins, faceoff losses, giveaways, takeaways] */
export type SkaterRow = [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
/** [game, player, team, toi s, saves, shots against, goals against, started, decision] */
export type GoalieRow = [number, number, number, number, number, number, number, number, string];

/** "kind|family|line|period" -> selection -> [best price, best bookmaker, median price, books] */
export type RawOdds = Record<string, Record<string, [number, string, number, number]>>;

export interface RawFixture {
  id: number;
  bz: number | null;
  t: number;
  h: number;
  a: number;
  state: string;
  venue: string;
  po: 0 | 1;
  odds: RawOdds;
  books: number;
  pred: [number, number] | null;
  h2h: { n: number; w: [number, number]; g: [number, number]; recent: [number, number, number][] } | null;
}

export interface RawNhl {
  v: number;
  generatedAt: string;
  season: number;
  teams: Record<string, { a: string; n: string; c: string; conf: string; div: string }>;
  players: Record<string, { n: string; pos: string; t: number; h?: string; num?: number; /** Shoots or catches: L or R. */ sh?: string; inj: [string, string, string] | null }>;
  /** [team, gp, w, l, otl, pts, gf, ga, regulation wins, home w-l-otl, road w-l-otl, last 10 w-l-otl, streak, league rank, conference rank, division rank] */
  standings: [number, number, number, number, number, number, number, number, number, [number, number, number], [number, number, number], [number, number, number], string, number, number, number][];
  games: RawGame[];
  apps: SkaterRow[];
  goalies: GoalieRow[];
  fixtures: RawFixture[];
}

/** Shots: [x, y (attacking the net at x = 89), type 0 goal 1 on goal 2 missed 3 blocked, shooter, home 1/0, period, shot type] */
export type RawShot = [number, number, number, number, number, number, number];
export interface RawNhlShots { v: number; generatedAt: string; shots: Record<string, RawShot[]> }

export type SkaterStat = "points" | "goals" | "assists" | "sog" | "hits" | "blocks" | "ppp" | "fow" | "toi";
export type GoalieStat = "saves" | "ga" | "so";
export type NhlStat = SkaterStat | GoalieStat;
