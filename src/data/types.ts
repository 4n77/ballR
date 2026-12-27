import type { GameWeather } from "@/lib/weather";
import type { GradeResult } from "@/stats/grade";
import type { GameRecord } from "@/stats/engine";
/* Sport-agnostic domain types. Every sport adapter maps its source data onto these. */

export type SportId = "nba" | "euroleague" | "wnba" | "racing" | "nfl" | "tennis" | "soccer" | "afl" | "nhl" | "darts" | "mlb" | "cricket";

export interface SportMeta {
  id: SportId;
  name: string;
  short: string;
  /** "external" sports live on a sister site, opened from the picker. */
  status: "live" | "soon" | "external";
  /** Where an external sport lives, and its name there. */
  href?: string;
  brand?: string;
  /** Live but still being finished: shows a beta tag. */
  beta?: boolean;
  /** A coming-soon sport with a start date: shows a yellow tag in place of SOON. */
  starts?: string;
  /** Between seasons: shown in the picker but closed. */
  offseason?: boolean;
  /** League logo, if there is one; the emoji stands in otherwise. */
  logo?: string;
  /** A version of the logo for dark mode, when the main one is too dark to read there. */
  logoDark?: string;
  emoji: string;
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
  logo?: string;
  logoAlt?: string;
}

export interface Player {
  id: string;
  name: string;
  teamId: string;
  position: string;
  height: string;
  heightCm: number | null;
  number: number;
  role: "starter" | "bench";
  slug: string;
  photo: string | null;
  photoAlt?: string | null;
}

export interface Game {
  id: string;
  sport: SportId;
  startsAt: string; // ISO, UTC
  homeId: string;
  awayId: string;
  venue: string;
  /** NFL: forecast for the game, once it's within ten days. */
  weather?: GameWeather;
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
  /** Highest line the UI lets anyone set: a sensible ceiling for the stat. */
  max: number;
  value: (s: StatLine) => number;
  /** Niche markets few bookmakers price: kept on player pages, never pushed as a lean or pick. */
  noValue?: boolean;
  /** Shown on player pages only, never on the props board. */
  cardOnly?: boolean;
  /** A part of the game (first quarter, first half) of another market: picked from small buttons under it. */
  parent?: string;
  period?: "q1" | "h1";
  /** A stat only some games have (e.g. from play-by-play): games without it are left out. */
  needs?: string;
  /** Lowest line worth recommending: books don't post smaller ones (no 1.5 PRA). */
  minLine?: number;
  /** Never recommended on the home screen or cheat sheet (too random), still on the board and player pages. */
  noPicks?: boolean;
}

/** Whether a prop at this line can be put forward as a pick. */
export const pickable = (m: MarketDef | undefined, line: number) => !!m && !m.noPicks && line >= (m.minLine ?? 0);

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
  /** Hit rate at this line against tonight's opponent, all seasons. */
  h2h: { n: number; rate: number };
  /** Current run: positive for consecutive overs, negative for unders. */
  streak: number;
  /** Last-10 average minus the line. */
  diff: number;
  /** Hit rate over the line for each window (0 to 1). */
  rates: { l5: number; l10: number; l20: number; szn: number };
  /** Games played this season, so each window's hits can be shown as a count. */
  games: number;
  /** Up to the last 20 results, oldest first. */
  recent: { value: number; date: string; opp: string; home: boolean }[];
  /** Over-side grade; use gradeOf(prop, side) for the side being viewed. */
  grade: Grade;
  /** Grade for each side at the model line, with the reasons behind it. */
  grades?: Record<"over" | "under", GradeResult>;
  oppRank: number; // 1 = toughest defence for this stat and position
  projection: number;
  /** Spread of his results this season, used to price any line. */
  sd: number;
  /** Model chance the result goes over the line (0 to 1). For yes/no markets, the chance of yes. */
  pOver: number;
  /** pOver minus the player's season hit rate at this line: positive favours the over. Zero for yes/no markets. */
  edge: number;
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

/**
 * A regular rotation player missing from the team's most recent box scores.
 * The data source has no injury report, so this is what the box scores show, not an official status.
 */
export interface Absence {
  playerId: string;
  missed: number; // consecutive team games missed, most recent first
  lastPlayed: string | null;
  minutes: number; // season minutes per game when playing
  /** Teammates' usage % change in games this player missed this season. */
  usageImpact: { playerId: string; delta: number; games: number }[];
}

export interface DepthSlot {
  position: string;
  starter: string; // player id
  second?: string;
}

export type DepthPos = "PG" | "SG" | "SF" | "PF" | "C" | "QB" | "RB" | "WR" | "TE";
export interface DepthPlayer {
  id: string;
  /** Projected minutes for the next game. */
  min: number;
  /** Starts and games played in the team's last 10. */
  starts: number;
  played: number;
  /** Consecutive team games missed, most recent first. 0 = played the last game. */
  missed: number;
}
export interface DepthChart {
  slots: { position: DepthPos; starter: DepthPlayer; bench: DepthPlayer[] }[];
  /** Other rotation players, most minutes first. */
  others: DepthPlayer[];
  /** Missed the last two games or more: left out of the slots. */
  out: DepthPlayer[];
  /** Point spread for this team in the game, when known (negative = favoured). */
  spread: number | null;
  /** True when the spread is the site's estimate, not a bookmaker line. */
  estimated: boolean;
  /** Starters' minutes were trimmed for blowout risk. */
  blowout: boolean;
}

export interface Slate {
  sport: SportId;
  games: Game[];
  teams: Record<string, Team>;
  players: Record<string, Player>;
  props: Prop[];
  /** Player-page-only props (quarters and halves), kept off the board. */
  cardProps?: Prop[];
  generatedAt: string;
  source: string;
  season: string;
}

export interface DvpRow {
  stat: string;
  label: string;
  allowed: number;
  rank: { szn: number; l10: number; l5: number };
  vsLeague: number; // fraction, e.g. -0.25 = allows 25% less than league average
}

export interface SimilarRow {
  gameId?: string;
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

export type Movement = "SHORTENING" | "DRIFTING" | "STABLE" | null;

/** Real game markets from bookmakers: moneyline, main spread and main total. */
export interface GameOdds {
  moneyline: { book: string; home: number; away: number; moveHome: Movement; moveAway: Movement; updatedAt: string }[];
  spread: { line: number; prices: { book: string; home: number | null; away: number | null; moveHome: Movement; moveAway: Movement }[] } | null;
  total: { line: number; prices: { book: string; over: number | null; under: number | null; moveOver: Movement; moveUnder: Movement }[] } | null;
  prediction: { home: number; away: number; confidence: string } | null;
}

export interface ScheduleItem {
  gameId?: string;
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
  averages: Record<"szn" | "l10", { games: number; stats: StatLine }>;
  log: GameLogEntry[]; // newest first, this season
  games: GameRecord[]; // newest first, both seasons
  teammates: string[]; // player ids who shared the floor with him in these games
}

export type DvpGroupBy = "pos" | "style";

/** pos: allowed to his position; style: to players who play like him; team: to everyone; shots: where shots come from; them: their own play. */
export type MatchupScope = "pos" | "style" | "team" | "shots" | "them";

/** One opponent number for every team, for a market. */
export interface MatchupMetric {
  key: string;
  label: string;
  fmt: "dec" | "pct";
  /** Higher helps the over. */
  up: boolean;
  scope: MatchupScope;
  values: Record<string, number>;
}

/** Rank one team on each metric: 1 is the toughest spot for the over. */
export function statsFromTable(teamId: string, table: MatchupMetric[]): MatchupStat[] {
  return table.flatMap((m) => {
    const mine = m.values[teamId];
    if (mine == null) return [];
    const vals = Object.values(m.values);
    const rank = vals.filter((x) => (m.up ? x < mine : x > mine)).length + 1;
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return [{ key: m.key, label: m.label, value: mine, avg, fmt: m.fmt, rank, n: vals.length, scope: m.scope, up: m.up }];
  });
}

/** One opponent number that bears on a market, ranked so 1 is the worst spot for the over. */
export interface MatchupStat {
  key: string;
  label: string;
  value: number;
  fmt: "dec" | "pct";
  /** League average across teams. */
  avg?: number;
  /** Higher helps the over. */
  up?: boolean;
  /** 1 is the toughest spot for the over, n the softest. */
  rank: number;
  n: number;
  scope: MatchupScope;
}

export interface DvpTeamRow {
  teamId: string;
  games: number;
  pace: number;
  paceRank: number;
  stats: Record<string, { allowed: number; rank: number; vsLeague: number }>;
}

/** One game behind a DvP average: who faced the defence from that group and what each did. */
export interface DvpGameRow {
  gameId: string; date: string; oppId: string; home: boolean; score: string;
  /** The group's totals that game, as summed into the average. */
  total: Record<string, number>;
  players: { id: string; name: string; slug?: string; stats: Record<string, number> }[];
}

export interface Defender {
  playerId: string;
  minutes: number; // per game this season
  reason: string;
}

/** How one position group shot against a defender, estimated from box scores (no tracking data). */
export interface DefVsGroup {
  group: "G" | "F" | "C";
  /** True for his own group: weighted by his share of his team's minutes there. Others: while he is on the floor. */
  primary: boolean;
  /** Shots weighted to him, FG% they made, and what those shooters make on the season. */
  fga: number; fgPct: number; expPct: number;
  /** The same for his team with him off the floor (and games he missed). */
  offPct: number; offExp: number;
  /** Points a game against what those players usually score, on his share. Negative is good defence. */
  ptsVs: number;
  /** Rank among defenders of his own group (1 = holds them lowest), and how many. */
  rank: number | null; of: number;
}
export interface DefMatchup {
  gameId: string; date: string; opp: string;
  /** The opponent he most likely guarded: the starter (or bench player) at his position with the most shots. */
  playerId: string;
  fgm: number; fga: number; pts: number;
  /** That player's season averages. */
  avgPts: number; avgPct: number;
  verdict: "Locked up" | "Held" | "Even" | "Got cooked";
}
export interface DefenderProfile {
  playerId: string;
  group: "G" | "F" | "C";
  games: number; mpg: number;
  /** Steals plus blocks a 36 minutes. */
  stocks: number;
  groups: DefVsGroup[];
  /** Plain-words tier for his own group, from rank. */
  tier: "Lockdown" | "Strong" | "Average" | "Weak" | "Target" | null;
  log: DefMatchup[];
}

/* Shots: locations and types of field goals, from NBA play-by-play. */

/** [made, attempted] */
export type ShotCell = [number, number];
export interface PlayerShots {
  /** Games with at least one shot. */
  g: number;
  /** Per zone, season. */
  z: ShotCell[];
  /** Per shot type, season. */
  t: ShotCell[];
  /** [assisted makes, makes] */
  ast: [number, number];
  /** Flat list: x and y in half feet from the hoop, flags (1 = made, 2 = three), the player's game number (0 = first). */
  s: number[];
}
export interface TeamShots {
  /** Games counted. */
  n: number;
  /** Shots allowed per zone, all opponents. */
  z: ShotCell[];
  /** Shots allowed per zone, by the shooter's position. */
  zp: Record<string, ShotCell[]>;
  /** Shots allowed per shot type. */
  t: ShotCell[];
}
/** [share of possessions, points per possession, FG%, possessions, percentile] (team rows have no percentile). */
export type PlayRow = [number, number, number, number, number?];
export interface ShotData {
  season: string;
  games: number;
  zones: string[];
  types: string[];
  league: { z: ShotCell[]; t: ShotCell[] };
  players: Record<string, PlayerShots>;
  teams: Record<string, TeamShots>;
  play: { types: string[]; players: Record<string, (PlayRow | null)[]>; teams: Record<string, (PlayRow | null)[]> } | null;
}

export type InjuryStatus = "Out" | "Doubtful" | "Questionable" | "Probable";
export interface Injury {
  status: InjuryStatus;
  /** As the report gives it, e.g. "Left Ankle; Sprain" or "G League - Two-Way". */
  reason: string;
  /** Short form for tags, e.g. "Ankle". */
  short: string;
}
/** Back from an absence for the next game: cleared on the latest report (or no longer listed). */
export interface Returning {
  /** Straight team games he missed. */
  games: number;
  /** Body part or reason, e.g. "Knee"; null when the report never gave one. */
  short: string | null;
  /** Still listed but not ruled out, e.g. Questionable. */
  status: InjuryStatus | null;
}

export interface InjuryReport {
  /** When the league published it, e.g. "2026-12-21 05:30PM ET". */
  report: string;
  players: Record<string, Injury>;
  /** Teams that have submitted their report. */
  teams: string[];
}

/** One run of consecutive team games a player missed this season. */
export interface InjuryStint {
  /** First and last missed game (ISO). */
  from: string;
  to: string;
  games: number;
  /** Most common reason on the official report on those game days, or null when he was never listed. */
  reason: string | null;
  short: string | null;
  /** Still out: no game played since. */
  ongoing: boolean;
  /** How his minutes looked once back; null while out or when there is no baseline. */
  back: {
    date: string;
    /** Minutes a game in up to 10 games before the stretch. */
    before: number;
    /** Minutes a game in up to the first 5 games back. */
    after: number;
    /** Games back so far, up to 5. */
    played: number;
    /** Games from his return under 85% of his usual minutes before one at his usual level (blowouts skipped); a lone dip counts as none. */
    limited: number;
    /** He has had a game back at his usual minutes. */
    cleared: boolean;
  } | null;
}

export interface InjuryHistory {
  playerId: string;
  /** Minutes a game this season when playing. */
  minutes: number;
  missed: number;
  stints: InjuryStint[]; // newest first
}

/** A rule-based label on a player's season: fixed thresholds, judged against his position group. */
export interface Trait {
  key: string;
  label: string;
  /** The numbers behind it, in plain words. */
  detail: string;
  kind: "strength" | "weakness";
}

/** One player's line in a past game's box score. */
export interface BoxLine { playerId: string; name: string; position: string; starter: boolean; stats: StatLine }
/** A regular who didn't play in a past game, and why when the official report said. */
export interface BoxMissing { playerId: string; name: string; mpg: number; status: string; reason: string | null }
/** A past game: the score, each side's box score and who was missing. */
export interface GameBox {
  id: string; date: string; homeId: string; awayId: string; homeScore: number; awayScore: number;
  sides: Record<string, { players: BoxLine[]; missing: BoxMissing[] }>;
}

/**
 * One spoke of a stat web. Percentiles run 0 to 100.
 * Player: 100 is the most among his peers, rank 1 the best of `of`.
 * Defence: 100 gives up the most (softest), rank 1 the toughest of `teams`.
 */
export interface WebAxis {
  key: string;
  label: string;
  fmt?: "dec" | "pct";
  player?: number;
  playerPct?: number;
  playerRank?: number;
  def?: number;
  defPct?: number;
  defRank?: number;
  /** Defence only: against the league average, e.g. 0.12 for 12% more. */
  vsLeague?: number;
}

/** A player's stat web: his spokes against peers and tonight's defence. */
export interface StatWebData {
  pos: string;
  axes: WebAxis[];
  /** Players in the comparison pool. */
  pool: number;
  /** Teams ranked on the defence side. */
  teams: number;
}
