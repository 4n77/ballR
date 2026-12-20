/* Sport-agnostic domain types. Every sport adapter maps its source data onto these. */

export type SportId = "nba" | "nfl" | "tennis" | "soccer" | "afl" | "nhl" | "mlb" | "cricket";

export interface SportMeta {
  id: SportId;
  name: string;
  short: string;
  status: "live" | "soon";
}

export type BookId = string;

export interface Bookmaker {
  id: BookId;
  name: string;
  code: string; // two-letter monogram shown in the badge
}

export interface Team {
  id: string;
  name: string;
  city: string;
  abbr: string;
}

export interface Player {
  id: string;
  name: string;
  teamId: string;
  position: string;
  height: string;
  number: number;
  role: "starter" | "bench";
}

export interface Game {
  id: string;
  sport: SportId;
  startsAt: string; // ISO, UTC
  homeId: string;
  awayId: string;
  venue: string;
}

export type StatLine = Record<string, number>;

export interface MarketDef {
  id: string;
  label: string;
  short: string; // compact label used on cards, e.g. "Pts", "3pt"
  kind: "ou" | "yesno";
  locked?: boolean;
  /** Stat used for defence-vs-position and similar lookups. */
  primaryStat: string;
  value: (s: StatLine) => number;
}

export interface BookPrice {
  book: BookId;
  line: number;
  over: number; // decimal odds
  under: number;
  openLine: number;
  openOver: number;
  openUnder: number;
  openedAt: string;
  updatedAt: string;
}

export type Grade = "A+" | "A" | "A-" | "B+" | "B" | "B-" | "C+" | "C" | "D" | "F";

export interface Prop {
  id: string;
  sport: SportId;
  playerId: string;
  gameId: string;
  marketId: string;
  line: number; // headline line (best book)
  book: BookId; // headline book
  over: number;
  under: number;
  prices: BookPrice[];
  l10: { value: number; hit: boolean; date: string; opp: string }[]; // oldest first
  hits: number;
  /** Hit rate over the line for each window (0 to 1). */
  rates: { l5: number; l10: number; l20: number; szn: number };
  /** Up to the last 20 results, oldest first. */
  recent: { value: number; date: string; opp: string; home: boolean }[];
  grade: Grade;
  oppRank: number; // 1 = toughest defence for this stat and position
  projection: number;
  edge: number; // model probability minus implied probability; positive favours over, negative favours under
  lean: "over" | "under" | "none";
}

export interface GameLogEntry {
  date: string;
  opponentId: string;
  home: boolean;
  result: "W" | "L";
  teamScore: number;
  oppScore: number;
  minutes: number;
  stats: StatLine;
}

export type InjuryStatus = "OUT" | "DOUBT" | "Q" | "PROB";

export interface Injury {
  playerId: string;
  status: InjuryStatus;
  detail: string;
  updated: string;
  usageImpact: { playerId: string; delta: number }[]; // usage % change for teammates when this player sits
}

export interface DepthSlot {
  position: string;
  starter: string; // player id
  second?: string;
}

export interface Slate {
  sport: SportId;
  games: Game[];
  teams: Record<string, Team>;
  players: Record<string, Player>;
  props: Prop[];
  generatedAt: string;
  source: "sample" | "api";
}

export interface DvpRow {
  stat: string;
  label: string;
  allowed: number;
  rank: { szn: number; l10: number; l5: number };
  vsLeague: number; // fraction, e.g. -0.25 = allows 25% less than league average
}

export interface ShotZone {
  id: "ra" | "paint" | "mid" | "lc3" | "rc3" | "atb3";
  label: string;
  share: number; // share of player's made shots
  oppRank: number; // opponent defence rank for this zone
}

export interface PlayType {
  name: string;
  freq: number; // share of possessions
  ppp: number;
  oppRank: number;
}

export interface SimilarRow {
  playerId: string;
  daysAgo: number;
  minutes: number;
  value: number;
  line: number | null;
  book: BookId | null;
  result: "W" | "L";
  home: boolean;
}

export interface RankingRow {
  stat: string;
  label: string;
  value: number;
  rank: number;
  of: number;
}

export interface LineSnapshot {
  at: string;
  book: BookId;
  line: number;
  over: number;
  under: number;
}

export interface ScheduleItem {
  date: string;
  opponentId: string;
  home: boolean;
  result: "W" | "L";
  score: string;
}

export interface TeamContext {
  teamId: string;
  record: string;
  restDays: number;
  backToBack: boolean;
  paceRank: number;
  defRank: number;
  last: ScheduleItem[];
}

export interface PlayerDetail {
  player: Player;
  team: Team;
  game: Game;
  opponent: Team;
  props: Prop[];
  averages: Record<"2026" | "2025", { games: number; stats: StatLine }>;
  log: GameLogEntry[]; // newest first
}
