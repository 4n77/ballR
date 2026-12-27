import { bySeason, side, verdict, type Impact, type ImpactGame, type MateShift } from "@/stats/impact";
/*
 * NBA data from the snapshot file public/data/nba.json, built server-side by scripts/build-data.mjs
 * from the Bzzoiro Basketball API. Every number in the app is derived from these real box scores,
 * through the stats engine in src/stats.
 *
 * What the source does not have, and how it is handled:
 * - Player prop lines: model lines (src/stats/engine modelLine) with the model's fair odds, labelled.
 * - Injury reports: rotation players missing from recent box scores instead.
 * - Shot locations, play types, tracking data and quarter splits: not shown.
 * - Positions come as G, F or C only.
 */
import type { Returning, StatWebData, WebAxis, DvpGameRow, DefenderProfile, DefVsGroup, DefMatchup,
  Absence, BoxLine, BoxMissing, Defender, GameBox, InjuryHistory, InjuryStint, DepthChart, DepthPlayer, DepthPos, DvpGroupBy, DvpRow, DvpTeamRow, Game, GameLogEntry, MatchupMetric, MatchupStat, GameOdds, Grade, Movement, Player,
  PlayerDetail, Prop, RankingRow, SimilarRow, Slate, StatLine, Team, TeamContext, Trait,
} from "../../types";
import { statsFromTable } from "../../types";
import { fairOdds, lineProbs, modelLine, summarise, yesProbs, type GameRecord } from "@/stats/engine";
import { gradeProp, type GradeInput } from "@/stats/grade";
import { NBA_MARKETS, NBA_MARKET_MAP, NBA_STATS, DVP_STATS } from "./markets";
import { NBA_TEAMS, TEAM_TZ, VENUES, headshotUrl } from "./teams";
import { hitRates } from "../../derive";
import { NOT_INJURY, getInjuryReport, getReportHistory, hasReport, readInjuryReport, shortReason } from "./injuries";

/* ---------------------------------------------------------------- file format */

type Line = [string, number | null, Movement, number | null, Movement];
interface Snapshot {
  v: number;
  generatedAt: string;
  season: { year: number; name: string; start?: string };
  source: string;
  teams: { id: number; name: string; short: string }[];
  standings: Record<string, [number, number, number, number, number]>;
  players: [number, string, string, number, number | null, string, (number | null)?][];
  games: [number, number, number, number, number, number, (number | null)?, (number | null)?][];
  rowKeys: string[];
  rows: number[][];
  upcoming: {
    id: number; ts: number; home: number; away: number; venue: string | null;
    pred: { home: number; away: number; confidence: string } | null;
    odds: {
      ml: [string, number, Movement, number, Movement, string][];
      spread: { line: number; sel: string[]; prices: Line[] } | null;
      total: { line: number; sel: string[]; prices: Line[] } | null;
    } | null;
  }[];
}

/* ---------------------------------------------------------------- world */

type Pos = "G" | "F" | "C";
const POSITIONS: Pos[] = ["G", "F", "C"];
const STAT_KEYS = ["min", "pts", "reb", "ast", "stl", "blk", "tov", "pf", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "oreb", "usg", "pm"];
const DAY = 86400000;

export const POSITION_GROUPS = [
  { key: "G", label: "Guards" }, { key: "F", label: "Forwards" }, { key: "C", label: "Centres" },
];
export const STYLE_GROUPS = [
  { key: "hug", label: "High-usage guards" },
  { key: "guard", label: "Other guards" },
  { key: "wing", label: "Wings" },
  { key: "stretch", label: "Stretch bigs" },
  { key: "rim", label: "Rim bigs" },
];

interface BoxRow { pid: string; team: string; stats: StatLine; starter: boolean }
interface TeamGame {
  gi: number; id: string; date: string; ts: number; opp: string; home: boolean; ts_: number; os: number;
  current: boolean; post: boolean; spread: number | null; total: number | null; rest: number | null;
}
interface World {
  league: BasketLeague;
  now: number;
  /** Data team id -> site team id. */
  tid: Map<number, string>;
  generatedAt: string;
  season: string;
  source: string;
  teams: Record<string, Team>;
  players: Record<string, Player>;
  bySlug: Record<string, string>;
  records: Record<string, GameRecord[]>; // newest first, both seasons
  logs: Record<string, GameLogEntry[]>; // newest first, current season
  teamGamesNow: Record<string, TeamGame[]>; // current season, newest first
  playedIn: Map<number, Set<string>>;
  rowsByGame: Map<number, BoxRow[]>;
  /** Game id -> index into the snapshot's games, with both sides' schedule rows. */
  gameIx: Map<string, TeamGame[]>;
  standings: Record<string, [number, number, number, number, number]>;
  games: Game[];
  odds: Record<string, Snapshot["upcoming"][number]>;
  allowed: Record<DvpGroupBy, Record<string, Record<string, StatLine[]>>>; // [by][team][group] per game, newest first
  pace: Record<string, number>;
  /** Each player's play-style group (STYLE_GROUPS key). */
  style: Record<string, string>;
  props: Prop[];
  /** Players back from an absence of three or more games, cleared on the latest report (NBA). */
  returning: Map<string, Returning>;
}

const avg = (n: number[]) => (n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0);
const sd = (n: number[]) => {
  const m = avg(n);
  return Math.sqrt(avg(n.map((x) => (x - m) ** 2)));
};
const round1 = (n: number) => Math.round(n * 10) / 10;
const height = (cm: number | null) => {
  if (!cm) return "";
  const inches = Math.round(cm / 2.54);
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
};
/** Bzzoiro's free image API: no key, cached, hotlinking allowed. A missing image comes back as a 1x1 blank. */
const bzzImage = (type: "team" | "player", id: number) =>
  `https://sports.bzzoiro.com/img/basketball/${type}/${id}/${type === "team" ? "?bg=transparent" : ""}`;

const hourFmt = new Map<string, Intl.DateTimeFormat>();
/** Tip-off hour in the home team's time zone. */
function localHour(ts: number, homeTeam: string): number {
  const tz = TEAM_TZ[homeTeam] ?? "America/New_York";
  let f = hourFmt.get(tz);
  if (!f) { f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }); hourFmt.set(tz, f); }
  return Number(f.format(new Date(ts * 1000))) % 24;
}

export const slugify = (name: string) =>
  name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function teamFor(name: string): Team | null {
  const n = name.toLowerCase();
  // Match on " Name" so "Hornets" does not match "Nets".
  return NBA_TEAMS.find((t) => n === `${t.city} ${t.name}`.toLowerCase() || n.endsWith(` ${t.name.toLowerCase()}`)) ?? null;
}

/** nba-periods.json, from scripts/build-shots.mjs: per game, each player's first-quarter and first-half lines and the first basket. */
interface Periods { games: Record<string, { p: Record<string, number[]>; fb: number | null }> }

/** EuroLeague clubs' usual three-letter codes, matched on the club's name. */
const CLUB_ABBR: [RegExp, string][] = [
  [/olympiacos/i, "OLY"], [/fenerbah/i, "FEN"], [/panathinaikos/i, "PAN"], [/valencia/i, "VAL"], [/dubai/i, "DUB"],
  [/crvena|zvezda/i, "CZV"], [/real madrid/i, "RMB"], [/partizan/i, "PAR"], [/žalgiris|zalgiris/i, "ZAL"], [/paris/i, "PRS"],
  [/virtus/i, "VIR"], [/hapoel/i, "HTA"], [/barça|barca|barcelona/i, "BAR"], [/milano|olimpia/i, "MIL"], [/efes/i, "EFS"],
  [/baskonia/i, "BKN"], [/beşiktaş|besiktas/i, "BJK"], [/bayern/i, "BAY"], [/maccabi/i, "MTA"], [/asvel/i, "ASV"], [/monaco/i, "MCO"],
];
function clubAbbr(name: string, short: string) {
  for (const [re, a] of CLUB_ABBR) if (re.test(name)) return a;
  return short.replace(/[^\p{L}]/gu, "").slice(0, 3).toUpperCase();
}

function build(snap: Snapshot, league: BasketLeague, periods: Periods | null = null): World {
  const now = Date.parse(snap.generatedAt);
  const seasonStart = Date.parse(snap.season.start ?? `${snap.season.year}-09-20`) / 1000;
  const tid = new Map<number, string>();
  const teams: Record<string, Team> = {};
  for (const t of snap.teams) {
    const team = (league === "nba" ? teamFor(t.name) : null) ?? { id: `t${t.id}`, abbr: clubAbbr(t.name, t.short), city: t.name.replace(` ${t.short}`, ""), name: t.short };
    tid.set(t.id, team.id);
    // Logos from Bzzoiro's image API (same ids as the data), the NBA's CDN as a fallback.
    teams[team.id] = { ...team, logo: bzzImage("team", t.id), logoAlt: team.logo };
  }
  const T = (id: number) => tid.get(id) ?? `t${id}`;
  const k = Object.fromEntries(snap.rowKeys.map((key, i) => [key, i]));

  // Team schedules, both seasons. A team's games past its 82nd in a season count as postseason.
  const teamGames: Record<string, TeamGame[]> = {};
  const count: Record<string, number> = {};
  snap.games.forEach(([id, ts, home, away, hs, as, spread, total], gi) => {
    const date = new Date(ts * 1000).toISOString();
    const current = ts >= seasonStart;
    for (const [team, opp, isHome] of [[T(home), T(away), true], [T(away), T(home), false]] as const) {
      const key = `${team}|${current}`;
      count[key] = (count[key] ?? 0) + 1;
      const line = spread ?? null;
      (teamGames[team] ??= []).push({
        gi, id: String(id), date, ts, opp, home: isHome, ts_: isHome ? hs : as, os: isHome ? as : hs, current, post: count[key] > SEASON_GAMES[league],
        spread: line === null ? null : isHome ? line : -line, total: total ?? null, rest: null,
      });
    }
  });
  const tgIndex = new Map<string, TeamGame>();
  for (const [team, list] of Object.entries(teamGames)) {
    list.reverse();
    list.forEach((g, i) => {
      const prev = list[i + 1];
      const rest = prev ? Math.round((Date.parse(g.date) - Date.parse(prev.date)) / DAY) - 1 : null;
      g.rest = rest !== null && rest <= 30 ? Math.max(0, rest) : null;
      tgIndex.set(`${team}|${g.gi}`, g);
    });
  }
  const gameIx: World["gameIx"] = new Map();
  for (const list of Object.values(teamGames)) for (const g of list) { const a = gameIx.get(g.id) ?? []; a.push(g); gameIx.set(g.id, a); }
  const teamGamesNow = Object.fromEntries(Object.entries(teamGames).map(([t, l]) => [t, l.filter((g) => g.current)]));

  const rowsByGame: World["rowsByGame"] = new Map();
  const playedIn: World["playedIn"] = new Map();
  for (const r of snap.rows) {
    const gi = r[k.g];
    const [, , home, away] = snap.games[gi];
    const isHome = r[k.home] === 1;
    const stats: StatLine = {};
    for (const key of STAT_KEYS) stats[key] = r[k[key]] ?? 0;
    // First quarter and half, and the first basket, from play-by-play where the game has it.
    const per = periods?.games[snap.games[gi][0]];
    if (per) {
      const q = per.p[String(r[k.p])] ?? [0, 0, 0, 0, 0, 0];
      [stats.q1pts, stats.q1reb, stats.q1ast, stats.h1pts, stats.h1reb, stats.h1ast] = q;
      // Fouls by period arrived later: older files have six numbers.
      if (q.length >= 8) [stats.q1pf, stats.h1pf] = [q[6], q[7]];
      stats.fbk = per.fb === r[k.p] ? 1 : 0;
    }
    const row = { pid: String(r[k.p]), team: T(isHome ? home : away), stats, starter: r[k.start] === 1 };
    if (!rowsByGame.has(gi)) rowsByGame.set(gi, []);
    rowsByGame.get(gi)!.push(row);
    if (stats.min > 0) {
      if (!playedIn.has(gi)) playedIn.set(gi, new Set());
      playedIn.get(gi)!.add(row.pid);
    }
  }

  // Game records per player, newest first.
  const records: World["records"] = {};
  for (const [gi, rows] of rowsByGame) {
    for (const row of rows) {
      if (row.stats.min <= 0) continue;
      const tg = tgIndex.get(`${row.team}|${gi}`);
      if (!tg) continue;
      (records[row.pid] ??= []).push({
        id: tg.id, date: tg.date, season: tg.current ? "current" : "last", postseason: tg.post,
        teamId: row.team, opp: tg.opp, home: tg.home, win: tg.ts_ > tg.os, margin: tg.ts_ - tg.os,
        teamScore: tg.ts_, oppScore: tg.os, minutes: Math.round(row.stats.min), starter: row.starter, rest: tg.rest,
        venue: tg.home ? row.team : tg.opp, tipHour: localHour(tg.ts, tg.home ? row.team : tg.opp),
        total: tg.total, spread: tg.spread, stats: row.stats,
        withIds: rows.filter((x) => x.team === row.team && x.pid !== row.pid && x.stats.min > 0).map((x) => x.pid),
      });
    }
  }
  const lastTeam: Record<string, string> = {};
  const logs: World["logs"] = {};
  for (const [pid, list] of Object.entries(records)) {
    list.sort((a, b) => b.date.localeCompare(a.date));
    lastTeam[pid] = list[0].teamId;
    logs[pid] = list.filter((g) => g.season === "current").map((g) => ({
      date: g.date, opponentId: g.opp, home: g.home, result: g.win ? "W" : "L", teamScore: g.teamScore, oppScore: g.oppScore,
      minutes: g.minutes, stats: g.stats,
    }));
  }

  const players: Record<string, Player> = {};
  const bySlug: Record<string, string> = {};
  for (const [id, name, pos, team, cm, num, nbaId] of snap.players) {
    const pid = String(id);
    const s = (logs[pid] ?? []).slice(0, 10).map((g) => (records[pid].find((x) => x.date === g.date)?.starter ?? false));
    let slug = slugify(name);
    if (bySlug[slug]) slug = `${slug}-${pid}`;
    bySlug[slug] = pid;
    players[pid] = {
      id: pid, name, teamId: team != null ? T(team) : lastTeam[pid], position: POSITIONS.includes(pos as Pos) ? pos : "F",
      height: height(cm), heightCm: cm, number: Number.parseInt(num, 10) || 0,
      role: s.length && s.filter(Boolean).length >= s.length / 2 ? "starter" : "bench",
      slug, photo: bzzImage("player", id), photoAlt: headshotUrl(nbaId ?? null),
    };
  }

  // Play style, from this season's averages.
  const style: Record<string, string> = {};
  for (const p of Object.values(players)) {
    const g = logs[p.id] ?? [];
    const a = (key: string) => avg(g.map((x) => x.stats[key] ?? 0));
    style[p.id] =
      p.position === "G" ? (a("usg") >= 24 ? "hug" : "guard")
        : (p.position === "C" || (p.position === "F" && a("reb") >= 6)) && a("fg3a") >= 3 ? "stretch"
        : p.position === "C" ? "rim"
        : "wing";
  }

  // What each team allowed per game, by opposing position and by play style. Current season.
  const allowed: World["allowed"] = { pos: {}, style: {} };
  for (const [team, list] of Object.entries(teamGamesNow)) {
    if (!list.length) continue; // not in this season's competition
    allowed.pos[team] = { G: [], F: [], C: [] };
    allowed.style[team] = Object.fromEntries(STYLE_GROUPS.map((s) => [s.key, [] as StatLine[]]));
    for (const g of list) {
      const rows = rowsByGame.get(g.gi);
      if (!rows?.length) continue;
      const pos: Record<string, StatLine> = { G: {}, F: {}, C: {} };
      const sty: Record<string, StatLine> = Object.fromEntries(STYLE_GROUPS.map((s) => [s.key, {}]));
      for (const row of rows) {
        if (row.team === team) continue;
        const p = players[row.pid]?.position ?? "F";
        const st = style[row.pid] ?? "wing";
        for (const key of STAT_KEYS) {
          pos[p][key] = (pos[p][key] ?? 0) + row.stats[key];
          sty[st][key] = (sty[st][key] ?? 0) + row.stats[key];
        }
        // Players with a real role, to turn the group's total into a figure per player.
        if ((row.stats.min ?? 0) >= ROLE_MIN) { pos[p]._n = (pos[p]._n ?? 0) + 1; sty[st]._n = (sty[st]._n ?? 0) + 1; }
      }
      for (const key of POSITIONS) allowed.pos[team][key].push(pos[key]);
      for (const s of STYLE_GROUPS) allowed.style[team][s.key].push(sty[s.key]);
    }
  }

  // Pace: estimated possessions per team per game, last 20 games this season.
  const pace: Record<string, number> = {};
  for (const [team, list] of Object.entries(teamGamesNow)) {
    if (!list.length) continue;
    pace[team] = avg(list.slice(0, 20).map((g) => {
      const rows = rowsByGame.get(g.gi) ?? [];
      const poss = (mine: boolean) => {
        let fga = 0, oreb = 0, tov = 0, fta = 0;
        for (const r of rows) if ((r.team === team) === mine) { fga += r.stats.fga; oreb += r.stats.oreb; tov += r.stats.tov; fta += r.stats.fta; }
        return fga - oreb + tov + 0.44 * fta;
      };
      return (poss(true) + poss(false)) / 2;
    }));
  }

  const games: Game[] = snap.upcoming.map((u) => ({
    id: String(u.id), sport: league, startsAt: new Date(u.ts * 1000).toISOString(),
    homeId: T(u.home), awayId: T(u.away), venue: u.venue ?? VENUES[T(u.home)] ?? "",
  }));

  const w: World = {
    league, now, tid, generatedAt: snap.generatedAt, season: snap.season.name, source: snap.source,
    teams, players, bySlug, records, logs, teamGamesNow, playedIn, rowsByGame, gameIx, games, allowed, pace, style,
    standings: Object.fromEntries(Object.entries(snap.standings).map(([id, s]) => [T(Number(id)), s])),
    odds: Object.fromEntries(snap.upcoming.map((u) => [String(u.id), u])),
    props: [],
    returning: new Map(),
  };
  w.props = buildProps(w);
  return w;
}

/* ---------------------------------------------------------------- defence */

type Window = "szn" | "l10" | "l5";

/** Minutes that count as a real role when splitting a group's total per player. */
const ROLE_MIN = 12;
/** What a team allowed each player of the group with a real role, not the group's combined total. */
function allowedEach(w: World, by: DvpGroupBy, team: string, group: string, stat: string) {
  const list = w.allowed[by][team]?.[group] ?? [];
  const n = list.reduce((a, s) => a + (s._n ?? 0), 0);
  return n ? list.reduce((a, s) => a + (s[stat] ?? 0), 0) / n : 0;
}
function allowedAvg(w: World, by: DvpGroupBy, team: string, group: string, stat: string, window: Window) {
  const list = w.allowed[by][team]?.[group] ?? [];
  const n = window === "l10" ? 10 : window === "l5" ? 5 : list.length;
  return avg(list.slice(0, n).map((s) => s[stat] ?? 0));
}

const rankCache = new Map<string, Map<string, number>>();
/** Rank 1 allows the least (toughest), 30 allows the most (softest). */
function dvpRank(w: World, team: string, group: string, stat: string, window: Window = "szn", by: DvpGroupBy = "pos") {
  const ck = `${w.league}|${by}|${group}|${stat}|${window}`;
  let ranks = rankCache.get(ck);
  if (!ranks) {
    const vals = Object.keys(w.allowed[by]).map((t) => [t, allowedAvg(w, by, t, group, stat, window)] as const);
    ranks = new Map(vals.map(([t, v]) => [t, vals.filter(([, x]) => x < v).length + 1]));
    rankCache.set(ck, ranks);
  }
  return ranks.get(team) ?? 15;
}

function leagueAllowed(w: World, by: DvpGroupBy, group: string, stat: string, window: Window) {
  return avg(Object.keys(w.allowed[by]).map((t) => allowedAvg(w, by, t, group, stat, window)));
}

export function gradeFromRank(rank: number): Grade {
  if (rank >= 27) return "A+";
  if (rank >= 24) return "A";
  if (rank >= 21) return "A-";
  if (rank >= 18) return "B+";
  if (rank >= 15) return "B";
  if (rank >= 12) return "B-";
  if (rank >= 10) return "C+";
  if (rank >= 7) return "C";
  if (rank >= 4) return "D";
  return "F";
}

/* ---------------------------------------------------------------- props */

function averages(list: { stats: StatLine }[]): StatLine {
  return Object.fromEntries(STAT_KEYS.map((key) => [key, avg(list.map((g) => g.stats[key] ?? 0))]));
}

/** Every active player gets the core markets; the low-count ones need him to do the thing now and then. */
function eligible(marketId: string, s: StatLine, _starter: boolean): boolean {
  switch (marketId) {
    case "pts": case "reb": case "ast": case "pa": case "pr": case "ra": case "pra": case "fpp": case "fud": return s.min > 0;
    case "fg3m": return s.fg3m >= 0.2;
    case "dd": return s.reb >= 4 || s.ast >= 4;
    case "td": return s.reb >= 5 && s.ast >= 4;
    case "stl": return s.stl >= 0.2;
    case "blk": return s.blk >= 0.2;
    case "sb": return s.stl + s.blk >= 0.4;
    case "tov": return s.tov >= 0.4;
    case "pf": return s.pf >= 0.8;
    case "fta": case "ftm": return s.fta >= 0.6;
    case "fb": return s.min >= 20;
    case "q1pts": case "h1pts": case "q1pra": case "h1pra": return s.min >= 12;
    case "q1reb": case "h1reb": return s.reb >= 3;
    case "q1ast": case "h1ast": return s.ast >= 2;
    case "fgm": case "fga": return s.fga >= 3;
    case "fg2m": return s.fga - s.fg3a >= 2;
    default: return false;
  }
}

/** Anyone on the roster who played in one of the team's last three games (injured players drop out on the board). */
function activeRoster(w: World, team: string) {
  const recent = (w.teamGamesNow[team] ?? []).slice(0, 3).map((g) => w.playedIn.get(g.gi) ?? new Set<string>());
  return Object.values(w.players).filter((p) => {
    if (p.teamId !== team) return false;
    if (!(w.logs[p.id] ?? []).length) return false;
    return recent.length === 0 || recent.some((s) => s.has(p.id));
  });
}

/** Each team's spread for a game: the market's where there is one, else an estimate from points margin and home court. */
function gameSpreads(w: World) {
  const out = new Map<string, number>();
  const net = (t: string) => { const st = w.standings[t]; return st && st[0] + st[1] ? (st[2] - st[3]) / (st[0] + st[1]) : 0; };
  for (const g of w.games) {
    const market = w.odds[g.id]?.odds?.spread?.line ?? null;
    const home = market ?? Math.round(-(net(g.homeId) - net(g.awayId) + 2.5) * 2) / 2;
    out.set(`${g.id}|${g.homeId}`, home);
    out.set(`${g.id}|${g.awayId}`, -home);
  }
  return out;
}

function buildProps(w: World, only?: Set<string>): Prop[] {
  const props: Prop[] = [];
  const spreads = gameSpreads(w);
  for (const game of w.games) {
    for (const [team, opp, home] of [[game.homeId, game.awayId, true], [game.awayId, game.homeId, false]] as const) {
      // `only`: a second pass for players back from an absence, who have no game in the team's last three.
      const roster = only ? Object.values(w.players).filter((p) => p.teamId === team && only.has(p.id) && (w.logs[p.id] ?? []).length) : activeRoster(w, team);
      for (const pl of roster) {
        const log = w.logs[pl.id];
        const all = w.records[pl.id] ?? [];
        const s = averages(log);
        for (const m of NBA_MARKETS) {
          if (!eligible(m.id, s, pl.role === "starter")) continue;
          const mlog = m.needs ? log.filter((g) => g.stats[m.needs!] != null) : log;
          if (m.needs && mlog.length < 3) continue;
          const vals = mlog.map((g) => m.value(g.stats));
          const yes = m.kind === "yesno";
          const l10 = avg(vals.slice(0, 10));
          const l5 = avg(vals.slice(0, 5));
          const szn = avg(vals);
          const oppRank = dvpRank(w, opp, pl.position, m.primaryStat);

          let line = 0.5, projection: number, base = 0.5, allowedNow: number | undefined, vsLg: number | undefined;
          // Game script: starters lose fourth-quarter minutes when a big spread points to a blowout.
          const spr = spreads.get(`${game.id}|${team}`) ?? null;
          const script = pl.role === "starter" && spr !== null && Math.abs(spr) >= 9 ? 1 - Math.min(0.08, (Math.abs(spr) - 8) * 0.012) : 1;
          const spread = Math.max(0.8, sd(vals));
          let probs;
          if (yes) {
            probs = yesProbs(vals);
            projection = probs.over;
          } else {
            const lg = leagueAllowed(w, "pos", pl.position, m.primaryStat, "szn");
            const vsLeague = lg ? allowedAvg(w, "pos", opp, pl.position, m.primaryStat, "szn") / lg - 1 : 0;
            const matchup = 1 + Math.max(-0.12, Math.min(0.12, vsLeague * 0.5));
            // The line a book would post: his form and minutes, half the matchup, and the blowout risk.
            line = modelLine(vals, mlog.map((g) => g.stats.min ?? 0), (1 + (matchup - 1) * 0.6) * script);
            allowedNow = allowedAvg(w, "pos", opp, pl.position, m.primaryStat, "szn"); vsLg = vsLeague;
            projection = (0.5 * l10 + 0.3 * szn + 0.2 * l5) * matchup * script * (home ? 1.015 : 0.985);
            probs = lineProbs(vals, projection, spread, line);
            // Sanity: a book's line can't sit far off a sound projection. If either side is under about 36%, step it closer.
            for (let k = 0; k < 3 && (probs.over < 0.36 || probs.under < 0.36); k++) {
              const next = probs.over < 0.36 ? line - 1 : line + 1;
              if (next < 0.5) break;
              line = next;
              probs = lineProbs(vals, projection, spread, line);
            }
            base = (vals.filter((v) => v > line).length + 1) / (vals.length + 2);
          }
          const pOver = probs.over;
          // Lean: what the projection adds over his own season record at this line.
          const edge = yes || m.noValue ? 0 : pOver - base;
          const over = fairOdds(probs.over, probs.push), under = fairOdds(probs.under, probs.push);
          const last10 = mlog.slice(0, 10).reverse().map((g) => {
            const v = m.value(g.stats);
            return { value: v, hit: v > line, date: g.date, opp: w.teams[g.opponentId]?.abbr ?? "" };
          });
          const h2hVals = all.filter((g) => g.opp === opp && (!m.needs || g.stats[m.needs] != null)).map((g) => m.value(g.stats));
          const sum = summarise(vals, line);
          const nTeams = Math.max(1, Object.keys(w.allowed.pos).length);
          const gIn: Omit<GradeInput, "side" | "pSide"> = {
            line, vals, yes, projection: yes ? undefined : projection, mins: mlog.map((g) => g.stats.min ?? 0),
            oppRank, nTeams, oppRankL10: dvpRank(w, opp, pl.position, m.primaryStat, "l10"), h2h: h2hVals,
            oppAbbr: w.teams[opp]?.abbr, posName: (POSITION_GROUPS.find((x) => x.key === pl.position)?.label ?? "his position").toLowerCase(),
            // Period bets: the defence numbers are full-game, so the reason gives the rank rather than a count.
            statName: m.short, allowed: m.parent ? undefined : allowedNow, vsLeague: vsLg,
          };
          const grades = { over: gradeProp({ ...gIn, side: "over", pSide: probs.over }), under: gradeProp({ ...gIn, side: "under", pSide: probs.under }) };
          props.push({
            id: `${game.id}:${pl.id}:${m.id}`, sport: w.league, playerId: pl.id, gameId: game.id, marketId: m.id,
            line, book: "model", over, under,
            prices: [{ book: "model", line, over, under, openLine: line, openOver: over, openUnder: under, openedAt: w.generatedAt, updatedAt: w.generatedAt }],
            l10: last10, hits: last10.filter((x) => x.hit).length,
            h2h: { n: h2hVals.length, rate: h2hVals.length ? h2hVals.filter((v) => v > line).length / h2hVals.length : 0 },
            streak: sum.streak ? (sum.streak.side === "over" ? sum.streak.count : sum.streak.side === "under" ? -sum.streak.count : 0) : 0,
            diff: round1(l10 - line),
            rates: hitRates(vals, line), games: vals.length,
            recent: log.slice(0, 20).reverse().map((g) => ({ value: m.value(g.stats), date: g.date, opp: w.teams[g.opponentId]?.abbr ?? "", home: g.home })),
            grade: grades.over.grade, grades, oppRank,
            projection: yes ? pOver : projection, sd: spread, pOver, edge,
            lean: edge > 0.04 ? "over" : edge < -0.04 ? "under" : "none",
          });
        }
      }
    }
  }
  return props;
}

/* ---------------------------------------------------------------- loading */

export type BasketLeague = "nba" | "euroleague" | "wnba";
/** Regular-season games per team, so later games count as postseason. */
const SEASON_GAMES: Record<BasketLeague, number> = { nba: 82, euroleague: 38, wnba: 44 };
/**
 * The league the next call reads. The adapters for each league set it, synchronously, before calling
 * into this module; every exported function reads world() before its first await, so calls never mix.
 */
let active: BasketLeague = "nba";
export function withLeague<A extends unknown[], R>(l: BasketLeague, fn: (...a: A) => R): (...a: A) => R {
  return (...a: A) => { active = l; return fn(...a); };
}
const worldP: Partial<Record<BasketLeague, Promise<World>>> = {};
function world(): Promise<World> {
  const l = active;
  const periods: Promise<Periods | null> = l === "nba"
    ? fetch(`${import.meta.env.BASE_URL}data/nba-periods.json`, { cache: "no-cache" }).then((r) => (r.ok ? (r.json() as Promise<Periods>) : null)).catch(() => null)
    : Promise.resolve(null);
  const p = worldP[l] ??= fetch(`${import.meta.env.BASE_URL}data/${l}.json`, { cache: "no-cache" })
    .then((res) => {
      if (!res.ok) throw new Error("No data for this league yet. It refreshes every few hours.");
      return res.json() as Promise<Snapshot>;
    })
    .then(async (snap) => {
      const w = build(snap, l, await periods);
      if (hasReport(l)) await addReturning(w).catch(() => undefined);
      return w;
    });
  p.catch(() => { delete worldP[l]; });
  return p;
}

/* ---------------------------------------------------------------- public API */

/** Site team ids keyed by the data source's numeric team ids. */
export async function teamIdMap(): Promise<Map<number, string>> {
  return (await world()).tid;
}

export async function getSlate(): Promise<Slate> {
  const w = await world();
  return { sport: w.league, games: w.games, teams: w.teams, players: w.players, props: w.props.filter((p) => !NBA_MARKET_MAP[p.marketId]?.cardOnly), cardProps: w.props.filter((p) => !!NBA_MARKET_MAP[p.marketId]?.parent), generatedAt: w.generatedAt, source: w.source, season: w.season };
}

/** Accepts a slug (egor-demin) or a raw id. */
export async function resolvePlayer(slugOrId: string): Promise<string | null> {
  const w = await world();
  return w.bySlug[slugOrId] ?? (w.players[slugOrId] ? slugOrId : null);
}

/** A player's report for one game: the given game if he plays in it, else his next one. */
export async function getPlayerDetail(playerId: string, gameId?: string): Promise<PlayerDetail | null> {
  const w = await world();
  const player = w.players[playerId];
  if (!player) return null;
  const mine = w.games.filter((g) => g.homeId === player.teamId || g.awayId === player.teamId);
  const game = mine.find((g) => g.id === gameId) ?? mine[0];
  if (!game) return null;
  const oppId = game.homeId === player.teamId ? game.awayId : game.homeId;
  const log = w.logs[playerId] ?? [];
  const games = w.records[playerId] ?? [];
  const together = new Map<string, number>();
  for (const g of games) for (const id of g.withIds) together.set(id, (together.get(id) ?? 0) + 1);
  const teammates = [...together.keys()].sort((a, b) =>
    Number(w.players[b]?.teamId === player.teamId) - Number(w.players[a]?.teamId === player.teamId) || together.get(b)! - together.get(a)!);
  return {
    player, team: w.teams[player.teamId], game, opponent: w.teams[oppId],
    props: w.props.filter((p) => p.playerId === playerId && p.gameId === game.id),
    averages: { szn: { games: log.length, stats: averages(log) }, l10: { games: Math.min(10, log.length), stats: averages(log.slice(0, 10)) } },
    log, games, teammates,
  };
}

/** Opponent defence rank for every team against a position and stat. 1 = toughest. */
export async function getOppRanks(position: string, stat: string): Promise<Record<string, number>> {
  const w = await world();
  return Object.fromEntries(Object.keys(w.allowed.pos).map((t) => [t, dvpRank(w, t, position, stat)]));
}

const SLOTS: DepthPos[] = ["PG", "SG", "SF", "PF", "C"];

/**
 * Depth chart from the team's last 10 games. Likely starters are the five available players who start
 * most often when they play; slots go guard to centre by position, height and assists. Bench players go
 * to the slot nearest their own build. Projected minutes blend last-10 and season averages, add the
 * minutes of players who are out, and trim starters when a big spread points to a blowout.
 */
export async function getDepthChart(teamId: string, gameId?: string): Promise<DepthChart> {
  const w = await world();
  const tg = w.teamGamesNow[teamId] ?? [];
  const last10 = tg.slice(0, 10);
  const teamRows = (g: TeamGame) => (w.rowsByGame.get(g.gi) ?? []).filter((r) => r.team === teamId);

  interface Cand { id: string; starts: number; played: number; missed: number; l10: number; season: number; ast: number; reb: number; heightCm: number | null; pos: string }
  const cands = new Map<string, Cand>();
  for (const g of last10) {
    for (const r of teamRows(g)) {
      const p = w.players[r.pid];
      if (!p || p.teamId !== teamId) continue; // traded away since
      const c = cands.get(r.pid) ?? { id: r.pid, starts: 0, played: 0, missed: 0, l10: 0, season: 0, ast: 0, reb: 0, heightCm: p.heightCm, pos: p.position };
      if (r.stats.min > 0) { c.played++; c.l10 += r.stats.min; c.ast += r.stats.ast ?? 0; c.reb += r.stats.reb ?? 0; }
      if (r.starter) c.starts++;
      cands.set(r.pid, c);
    }
  }
  // Players back from a long absence may have no game in the last 10: judge them on their season.
  const back = new Set<string>();
  for (const id of w.returning.keys()) {
    const p = w.players[id];
    if (p?.teamId !== teamId) continue;
    back.add(id);
    if (!cands.has(id)) cands.set(id, { id, starts: 0, played: 0, missed: 0, l10: 0, season: 0, ast: 0, reb: 0, heightCm: p.heightCm, pos: p.position });
  }
  for (const c of cands.values()) {
    if (back.has(c.id)) {
      const log = (w.records[c.id] ?? []).filter((g) => g.minutes > 0 && g.season === "current" && g.teamId === teamId).slice(0, 10);
      c.played = log.length; c.starts = log.filter((g) => g.starter).length;
      c.l10 = log.reduce((a, g) => a + g.minutes, 0); c.ast = log.reduce((a, g) => a + (g.stats.ast ?? 0), 0); c.reb = log.reduce((a, g) => a + (g.stats.reb ?? 0), 0);
    }
    const n = Math.max(1, c.played);
    c.l10 /= n; c.ast /= n; c.reb /= n;
    const log = (w.logs[c.id] ?? []).filter((g) => g.minutes > 0);
    c.season = log.length ? avg(log.map((g) => g.minutes)) : c.l10;
    // Season assists and rebounds describe a player's role better than a short run.
    if (log.length >= 5) { c.ast = avg(log.map((g) => g.stats.ast ?? 0)); c.reb = avg(log.map((g) => g.stats.reb ?? 0)); }
    for (const g of tg) {
      if (w.playedIn.get(g.gi)?.has(c.id)) break;
      c.missed++;
    }
  }
  const base = (c: Cand) => 0.6 * c.l10 + 0.4 * c.season;
  const rotation = [...cands.values()].filter((c) => c.played >= 2 && base(c) >= 8);
  // OUT on the official report is out. Once the team has filed for this game, anyone not ruled out
  // plays; before that, two straight missed games also counts as out.
  const report = await getInjuryReport(w.league);
  const filed = !!report?.teams.includes(teamId);
  const isOut = (c: Cand) => report?.players[c.id]?.status === "Out" || (!filed && c.missed >= 2);
  const out = rotation.filter(isOut);
  const active = rotation.filter((c) => !isOut(c));

  // Starters: start rate when playing, then minutes.
  const startRate = (c: Cand) => c.starts / Math.max(1, c.played);
  const starters = active.slice().sort((a, b) => startRate(b) - startRate(a) || base(b) - base(a)).slice(0, 5);
  const posIdx = (c: Cand) => ({ G: 0, F: 1, C: 2 })[c.pos as "G" | "F" | "C"] ?? 1;
  const size = (c: Cand) => (c.heightCm ?? 200) + c.reb * 2 - c.ast * 2;
  starters.sort((a, b) => posIdx(a) - posIdx(b) || (posIdx(a) === 0 ? b.ast - a.ast : size(a) - size(b)));

  // Natural slot for a bench player.
  const natural = (c: Cand) => {
    if (c.pos === "C") return 4;
    if (c.pos === "G") return c.ast >= 4 || (c.heightCm ?? 200) <= 188 ? 0 : 1;
    const h = c.heightCm ?? 203;
    return h >= 206 || (h > 201 && c.reb >= 5) ? 3 : 2;
  };
  const bench = active.filter((c) => !starters.includes(c)).sort((a, b) => base(b) - base(a));

  // Which slots a player can cover: his natural slot and the ones next to it, crossing from guard to forward
  // or forward to centre only when his build allows it.
  const eligible = (c: Cand, i: number) => {
    const n = natural(c);
    if (Math.abs(i - n) > 1) return false;
    const h = c.heightCm ?? 200;
    if (c.pos === "G") return i <= 1 || (n === 1 && h >= 196);
    if (c.pos === "C") return i === 4 || h <= 208 || c.ast >= 2.5;
    if (i === 1) return n === 2 && (c.ast >= 3 || h <= 201);
    if (i === 4) return n === 3 && h >= 206;
    return true;
  };

  // Two backups a slot. Each bench player goes to his own slot first, else the nearest that fits; then empty
  // places take players who already back up a slot next door (at most two slots each), then deeper bench.
  const DEPTH = 2;
  const backups: Cand[][] = [[], [], [], [], []];
  const listed = new Map<string, number>();
  const place = (c: Cand, i: number) => { backups[i].push(c); listed.set(c.id, (listed.get(c.id) ?? 0) + 1); };
  const fitOrder = (c: Cand) => [0, 1, 2, 3, 4].filter((i) => eligible(c, i)).sort((x, y) => Math.abs(x - natural(c)) - Math.abs(y - natural(c)));
  for (const c of bench) {
    const i = fitOrder(c).find((j) => backups[j].length < DEPTH);
    if (i !== undefined) place(c, i);
  }
  const deep = [...cands.values()]
    .filter((c) => !rotation.includes(c) && !isOut(c) && c.played >= 1 && base(c) >= 3)
    .sort((a, b) => base(b) - base(a));
  // Last resort: a starter from another slot who can slide over.
  const others = (i: number) => starters.filter((_, j) => j !== i);
  for (const pool of [bench, deep, null]) {
    for (let i = 0; i < 5; i++) {
      while (backups[i].length < DEPTH) {
        const pick = (pool ?? others(i))
          .filter((c) => eligible(c, i) && !backups[i].includes(c) && (listed.get(c.id) ?? 0) < (pool ? 2 : 1))
          .sort((a, b) => Math.abs(natural(a) - i) - Math.abs(natural(b) - i) || base(b) - base(a))[0];
        if (!pick) break;
        place(pick, i);
      }
    }
  }
  for (const list of backups) list.sort((a, b) => Number(starters.includes(a)) - Number(starters.includes(b)) || base(b) - base(a));

  // Projected minutes.
  const min = new Map<string, number>(active.map((c) => [c.id, base(c)]));
  // Minutes of players out are already absent from recent games for most; only share out a recent absence's minutes
  // that the last-10 average still carries, half to the slot's backup and half across the rotation.
  for (const o of out) {
    const extra = base(o) * Math.min(1, o.played / Math.max(1, last10.length));
    if (extra < 1) continue;
    const same = active.filter((c) => natural(c) === natural(o) || (o.pos === c.pos));
    const sameTotal = same.reduce((a, c) => a + (min.get(c.id) ?? 0), 0);
    const allTotal = active.reduce((a, c) => a + (min.get(c.id) ?? 0), 0);
    for (const c of active) {
      const m = min.get(c.id) ?? 0;
      const share = (same.includes(c) && sameTotal ? 0.5 * (m / sameTotal) : 0) + (allTotal ? (same.length ? 0.5 : 1) * (m / allTotal) : 0);
      min.set(c.id, m + extra * share);
    }
  }
  // Game script: a big spread means starters may sit in the fourth quarter.
  const odds = gameId ? w.odds[gameId] : undefined;
  const homeLine = odds?.odds?.spread?.line ?? null;
  const isHome = gameId ? w.games.find((g) => g.id === gameId)?.homeId === teamId : false;
  let spread = homeLine === null ? null : isHome ? homeLine : -homeLine;
  // No market spread yet: estimate from each team's points margin per game, plus 2.5 for home court.
  let estimated = false;
  const game = gameId ? w.games.find((g) => g.id === gameId) : undefined;
  if (spread === null && game) {
    const net = (t: string) => { const st = w.standings[t]; return st && st[0] + st[1] ? (st[2] - st[3]) / (st[0] + st[1]) : 0; };
    const homeMargin = net(game.homeId) - net(game.awayId) + 2.5;
    spread = Math.round((isHome ? -homeMargin : homeMargin) * 2) / 2;
    estimated = true;
  }
  const abs = spread === null ? 0 : Math.abs(spread);
  const blowout = abs >= 9;
  if (blowout) {
    const cut = Math.min(0.1, (abs - 8) * 0.012);
    let freed = 0;
    for (const c of starters) { const m = min.get(c.id) ?? 0; freed += m * cut; min.set(c.id, m * (1 - cut)); }
    const benchTotal = bench.reduce((a, c) => a + (min.get(c.id) ?? 0), 0);
    for (const c of bench) { const m = min.get(c.id) ?? 0; if (benchTotal) min.set(c.id, m + freed * (m / benchTotal)); }
  }
  for (const [id, m] of min) min.set(id, Math.min(40, m));

  const view = (c: Cand): DepthPlayer => ({ id: c.id, min: Math.round(min.get(c.id) ?? base(c)), starts: c.starts, played: c.played, missed: c.missed });
  return {
    slots: starters.map((c, i) => ({ position: SLOTS[i], starter: view(c), bench: backups[i].map(view) })),
    others: bench.filter((c) => !listed.has(c.id)).map(view),
    out: out.sort((a, b) => base(b) - base(a)).map((c) => ({ ...view(c), min: 0 })),
    spread,
    estimated,
    blowout,
  };
}

/**
 * Team results with and without one player across both seasons (only games after he joined them),
 * his role, and the teammates whose output moves most when he sits.
 */
export async function getInjuryImpact(teamId: string, playerId: string): Promise<Impact | null> {
  const w = await world();
  const mine = (w.records[playerId] ?? []).filter((g) => g.teamId === teamId && !g.postseason);
  if (!mine.length) return null;
  const joined = mine[mine.length - 1].date;
  // Every team game any current teammate played, from their own records.
  const games = new Map<string, ImpactGame>();
  for (const p of Object.values(w.players)) {
    if (p.teamId !== teamId) continue;
    for (const g of w.records[p.id] ?? []) {
      if (g.teamId !== teamId || g.postseason || g.date < joined || games.has(g.id)) continue;
      games.set(g.id, { id: g.id, season: g.season, date: g.date, for: g.teamScore, against: g.oppScore, win: g.win });
    }
  }
  const played = new Map(mine.map((g) => [g.id, g]));
  // A cameo before getting hurt counts as neither.
  const withG = [...games.values()].filter((g) => (played.get(g.id)?.minutes ?? 0) >= 10);
  const without = [...games.values()].filter((g) => !played.has(g.id));
  const cur = mine.filter((g) => g.season === "current");
  const base = cur.length >= 5 ? cur : mine;
  const a = (k: string) => avg(base.map((g) => g.stats[k] ?? 0));
  const min = avg(base.map((g) => g.minutes)), pts = a("pts"), reb = a("reb"), ast = a("ast"), pra = pts + reb + ast;
  const tier = (min >= 28 && pra >= 21) || pts >= 18 || pra >= 28 ? "key" : min >= 20 || pra >= 15 ? "rotation" : "minor";
  const note = tier === "key" ? "Key player: a big share of their minutes and output" : tier === "rotation" ? "Rotation player" : "Fringe minutes: little effect expected";
  const outIds = new Set(without.map((g) => g.id)), inIds = new Set(withG.map((g) => g.id));
  const mates: MateShift[] = [];
  for (const m of Object.values(w.players)) {
    if (m.teamId !== teamId || m.id === playerId) continue;
    const ml = (w.records[m.id] ?? []).filter((g) => g.teamId === teamId && !g.postseason);
    const on = ml.filter((g) => inIds.has(g.id)), off = ml.filter((g) => outIds.has(g.id));
    if (on.length < 5 || off.length < 3 || avg(ml.map((g) => g.minutes)) < 12) continue;
    const v = (gs: GameRecord[]) => avg(gs.map((g) => (g.stats.pts ?? 0) + (g.stats.reb ?? 0) + (g.stats.ast ?? 0)));
    mates.push({ id: m.id, stat: "PRA", with: round1(v(on)), without: round1(v(off)), delta: round1(v(off) - v(on)), games: off.length });
  }
  const sw = side(withG), so = side(without);
  return {
    role: { min: round1(min), line: [{ label: "PTS", value: round1(pts) }, { label: "REB", value: round1(reb) }, { label: "AST", value: round1(ast) }, { label: "PRA", value: round1(pra) }], tier, note },
    with: sw, without: so, bySeason: bySeason(withG, without),
    mates: mates.sort((x, y) => y.delta - x.delta).slice(0, 4),
    verdict: verdict(sw, so, "pts"),
  };
}

/**
 * A past game's box score for both teams, and the regulars who missed it: players who averaged
 * 12+ minutes for that team that season, had played for it before, and were still with it after
 * (so traded players don't show). The reason comes from that day's official report, when there is one.
 */
export async function getGameBox(gameId: string): Promise<GameBox | null> {
  const w = await world();
  const both = w.gameIx.get(gameId);
  if (!both?.length) return null;
  const hist = await getReportHistory(w.league);
  const g0 = both[0];
  const rows = w.rowsByGame.get(g0.gi) ?? [];
  const home = both.find((g) => g.home) ?? g0, away = both.find((g) => !g.home) ?? g0;
  const when = Date.parse(g0.date);
  const report = hist?.days.get(etDate(g0.ts));
  const sides: GameBox["sides"] = {};
  for (const tg of [home, away]) {
    // Each schedule row names the other side, so the home row's opponent is the away team.
    const teamId = tg === home ? away.opp : home.opp;
    const mine = rows.filter((r) => r.team === teamId);
    const players: BoxLine[] = mine.filter((r) => r.stats.min > 0)
      .map((r) => ({ playerId: r.pid, name: w.players[r.pid]?.name ?? "Unknown", position: w.players[r.pid]?.position ?? "", starter: r.starter, stats: r.stats }))
      .sort((a, b) => Number(b.starter) - Number(a.starter) || b.stats.min - a.stats.min);
    const played = new Set(players.map((p) => p.playerId));
    const dnp = new Set(mine.filter((r) => r.stats.min <= 0).map((r) => r.pid));
    const missing: BoxMissing[] = [];
    for (const [pid, recs] of Object.entries(w.records)) {
      if (played.has(pid)) continue;
      const season = recs.filter((g) => g.season === (tg.current ? "current" : "last"));
      const forTeam = season.filter((g) => g.teamId === teamId);
      if (!forTeam.length) continue;
      const before = forTeam.some((g) => Date.parse(g.date) < when);
      const later = season.filter((g) => Date.parse(g.date) > when);
      // Still with the team: his next game was for them, or he hasn't played since.
      const stayed = later.length ? later[later.length - 1].teamId === teamId : true;
      if (!before || !stayed) continue;
      const mpg = avg(forTeam.map((g) => g.minutes));
      const e = report?.get(pid);
      if (mpg < 12 && !(e && e[0] === "Out")) continue;
      const name = w.players[pid]?.name;
      if (!name) continue;
      missing.push({ playerId: pid, name, mpg: round1(mpg), status: e?.[0] ?? (dnp.has(pid) ? "DNP" : "Out"), reason: e?.[1] ? shortReason(e[1]) : dnp.has(pid) ? "Coach's decision" : null });
    }
    sides[teamId] = { players, missing: missing.sort((a, b) => b.mpg - a.mpg) };
  }
  return { id: gameId, date: g0.date, homeId: away.opp, awayId: home.opp, homeScore: home.ts_, awayScore: home.os, sides };
}

export async function getAbsences(teamId: string): Promise<Absence[]> {
  const w = await world();
  const tg = w.teamGamesNow[teamId] ?? [];
  if (!tg.length) return [];
  const out: Absence[] = [];
  for (const p of Object.values(w.players)) {
    if (p.teamId !== teamId) continue;
    const log = w.logs[p.id] ?? [];
    if (log.length < 5) continue;
    const mpg = avg(log.map((g) => g.minutes));
    if (mpg < 15) continue;
    let missed = 0;
    for (const g of tg) {
      if (w.playedIn.get(g.gi)?.has(p.id)) break;
      if (Date.parse(g.date) < Date.parse(log[log.length - 1].date)) break;
      missed++;
    }
    if (!missed) continue;
    const played = new Set(tg.filter((g) => w.playedIn.get(g.gi)?.has(p.id)).map((g) => g.id));
    const impact: Absence["usageImpact"] = [];
    for (const mate of Object.values(w.players)) {
      if (mate.teamId !== teamId || mate.id === p.id) continue;
      const ml = (w.records[mate.id] ?? []).filter((g) => g.season === "current" && g.teamId === teamId);
      const a = ml.filter((g) => played.has(g.id));
      const b = ml.filter((g) => !played.has(g.id));
      if (a.length < 3 || b.length < 2 || avg(ml.map((g) => g.minutes)) < 15) continue;
      const delta = avg(b.map((g) => g.stats.usg)) - avg(a.map((g) => g.stats.usg));
      if (delta >= 1) impact.push({ playerId: mate.id, delta: round1(delta), games: b.length });
    }
    out.push({ playerId: p.id, missed, lastPlayed: log[0]?.date ?? null, minutes: round1(mpg), usageImpact: impact.sort((x, y) => y.delta - x.delta).slice(0, 4) });
  }
  return out.sort((a, b) => b.minutes - a.minutes);
}

const etFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
/** A game's date in Eastern time, which is how the league dates its injury reports. */
const etDate = (ts: number) => etFmt.format(new Date(ts * 1000));
const isGLeague = (reason: string) => shortReason(reason) === "G League";

/**
 * Players back for the next game after missing three or more straight: the team has filed its report and he is
 * not ruled out (Out or Doubtful). They get props too, though they have no game in the team's last three.
 */
async function addReturning(w: World) {
  const [rep, hist] = await Promise.all([readInjuryReport(w.tid, w.league), getReportHistory(w.league)]);
  if (!rep) return;
  const playing = new Set(w.games.flatMap((g) => [g.homeId, g.awayId]));
  for (const p of Object.values(w.players)) {
    if (!playing.has(p.teamId) || !rep.teams.includes(p.teamId)) continue;
    const st = rep.players[p.id]?.status ?? null;
    if (st === "Out" || st === "Doubtful") continue;
    const run: TeamGame[] = [];
    for (const g of (w.teamGamesNow[p.teamId] ?? []).filter((x) => x.current)) {
      if (w.playedIn.get(g.gi)?.has(p.id)) break;
      run.push(g);
    }
    if (run.length < 3) continue;
    // A rotation player for this team before the absence, not a two-way player back from the G League.
    const recs = (w.records[p.id] ?? []).filter((g) => g.season === "current" && g.teamId === p.teamId);
    if (recs.length < 3 || avg(recs.map((g) => g.minutes)) < 12) continue;
    const count = new Map<string, number>();
    let gl = 0;
    for (const g of run) {
      const e = hist?.days.get(etDate(g.ts))?.get(p.id);
      if (!e) continue;
      if (isGLeague(e[1])) { gl++; continue; }
      count.set(e[1], (count.get(e[1]) ?? 0) + 1);
    }
    if (gl * 2 > run.length) continue;
    const reason = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    // Injuries only: not a coach's decision, rest, personal leave or a suspension.
    if (!reason || NOT_INJURY.has(shortReason(reason))) continue;
    w.returning.set(p.id, { games: run.length, short: reason ? shortReason(reason) : null, status: st === "Questionable" || st === "Probable" ? st : null });
  }
  if (w.returning.size) w.props.push(...buildProps(w, new Set(w.returning.keys())));
}

/** Players back for the next game after an absence (leagues with an injury report). */
export async function getReturning(): Promise<Record<string, Returning>> {
  const w = await world();
  return Object.fromEntries(w.returning);
}

/**
 * Every run of games each current player missed for this team this season, the reason the official
 * report gave on those days, and whether his minutes dipped once he was back.
 */
export async function getInjuryHistory(teamId: string): Promise<InjuryHistory[]> {
  const w = await world();
  const hist = await getReportHistory(w.league);
  const tg = [...(w.teamGamesNow[teamId] ?? [])].reverse(); // oldest first
  if (!tg.length) return [];
  const out: InjuryHistory[] = [];
  for (const p of Object.values(w.players)) {
    if (p.teamId !== teamId) continue;
    const all = (w.records[p.id] ?? []).filter((g) => g.season === "current");
    const recs = all.filter((g) => g.teamId === teamId);
    const byGame = new Map(recs.map((g) => [g.id, g]));
    const entry = (g: TeamGame) => hist?.days.get(etDate(g.ts))?.get(p.id);
    // From his first game for this team, or from the first report that listed him if he has
    // been out since before that (not for a player who arrived in a trade).
    let start = tg.findIndex((g) => byGame.has(g.id));
    const listed = tg.findIndex((g) => !!entry(g) && !isGLeague(entry(g)![1]));
    if (listed >= 0 && (start < 0 || (listed < start && all.length === recs.length))) start = listed;
    if (start < 0) continue;
    const mpg = recs.length ? avg(recs.map((g) => g.minutes)) : 0;
    const stints: InjuryStint[] = [];
    for (let i = start; i < tg.length; i++) {
      if (byGame.has(tg[i].id)) continue;
      let j = i;
      while (j + 1 < tg.length && !byGame.has(tg[j + 1].id)) j++;
      const run = tg.slice(i, j + 1);
      const count = new Map<string, number>();
      let gLeague = 0;
      for (const g of run) {
        const e = entry(g);
        if (!e) continue;
        if (isGLeague(e[1])) { gLeague++; continue; }
        count.set(e[1], (count.get(e[1]) ?? 0) + 1);
      }
      const reason = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      const short = reason ? shortReason(reason) : null;
      const keep = reason ? true : !gLeague && mpg >= 15;
      if (keep) {
        const ongoing = j === tg.length - 1;
        let back: InjuryStint["back"] = null;
        // Minutes once back only mean something after an injury, not a rest day or a personal absence.
        if (!ongoing && short && !NOT_INJURY.has(short)) {
          const after: GameRecord[] = [];
          for (let k = j + 1; k < tg.length && byGame.has(tg[k].id); k++) after.push(byGame.get(tg[k].id)!);
          let base = tg.slice(0, i).map((g) => byGame.get(g.id)).filter((g): g is GameRecord => !!g).slice(-10);
          // Not enough games before (hurt early in the season): his usual minutes from the rest of the season.
          if (base.length < 3) base = recs.filter((g) => !after.slice(0, 5).includes(g));
          const before = avg(base.map((g) => g.minutes));
          if (base.length >= 3 && before >= 12) {
            let limited = 0;
            let cleared = false;
            for (const g of after) {
              if (g.minutes >= before * 0.85) { cleared = true; break; }
              if (Math.abs(g.margin) >= 20) continue; // a blowout says nothing about a limit
              limited++;
            }
            // One short night after a return is noise; a limit is a run of games, or the only game so far.
            if (limited === 1 && cleared) limited = 0;
            const first = after.slice(0, 5);
            back = {
              date: after[0].date, before: round1(before), after: round1(avg(first.map((g) => g.minutes))),
              played: first.length, limited, cleared,
            };
          }
        }
        stints.push({ from: run[0].date, to: run[run.length - 1].date, games: run.length, reason, short, ongoing, back });
      }
      i = j;
    }
    if (!stints.length) continue;
    out.push({ playerId: p.id, minutes: round1(mpg), missed: stints.reduce((n, s) => n + s.games, 0), stints: stints.reverse() });
  }
  return out.sort((a, b) => b.minutes - a.minutes);
}

export async function getTeamContext(teamId: string, gameStartsAt: string): Promise<TeamContext> {
  const w = await world();
  const tg = w.teamGamesNow[teamId] ?? [];
  const st = w.standings[teamId];
  const wins = st ? st[0] : tg.filter((g) => g.ts_ > g.os).length;
  const losses = st ? st[1] : tg.length - wins;
  const shift = 8 * 3600000;
  const dayStart = (t: number) => Math.floor((t - shift) / DAY) * DAY;
  const rest = tg[0] ? Math.max(0, Math.round((dayStart(Date.parse(gameStartsAt)) - dayStart(Date.parse(tg[0].date))) / DAY) - 1) : 3;
  const allowedPts = (t: string) => {
    const s = w.standings[t];
    return s && s[0] + s[1] ? s[3] / (s[0] + s[1]) : avg((w.teamGamesNow[t] ?? []).map((g) => g.os));
  };
  const rank = (fn: (t: string) => number, highFirst: boolean) => {
    const mine = fn(teamId);
    return Object.keys(w.teamGamesNow).filter((t) => (highFirst ? fn(t) > mine : fn(t) < mine)).length + 1;
  };
  return {
    teamId, record: `${wins}-${losses}`, restDays: rest, backToBack: rest === 0,
    paceRank: rank((t) => w.pace[t] ?? 0, true), defRank: rank(allowedPts, false),
    last: tg.slice(0, 8).map((g) => ({ gameId: g.id, date: g.date, opponentId: g.opp, home: g.home, result: g.ts_ > g.os ? "W" : "L", score: `${g.ts_}-${g.os}` })),
  };
}

export async function getDvp(teamId: string, pos: string): Promise<DvpRow[]> {
  const w = await world();
  return DVP_STATS.map(({ key, label }) => {
    const mine = allowedAvg(w, "pos", teamId, pos, key, "szn");
    const lg = leagueAllowed(w, "pos", pos, key, "szn");
    return {
      stat: key, label, allowed: round1(mine),
      rank: { szn: dvpRank(w, teamId, pos, key, "szn"), l10: dvpRank(w, teamId, pos, key, "l10"), l5: dvpRank(w, teamId, pos, key, "l5") },
      vsLeague: lg ? mine / lg - 1 : 0,
    };
  });
}

export async function getDvpWindow(teamId: string, group: string, window: Window, by: DvpGroupBy = "pos") {
  const w = await world();
  return Object.fromEntries(DVP_STATS.map(({ key }) => {
    const lg = leagueAllowed(w, by, group, key, window);
    return [key, lg ? allowedAvg(w, by, teamId, group, key, window) / lg - 1 : 0];
  }));
}

/** All 30 teams against one position or play style, for the DvP page. */
export async function getDvpTable(by: DvpGroupBy, group: string, window: Window): Promise<DvpTeamRow[]> {
  const w = await world();
  const paceRank = (t: string) => Object.keys(w.pace).filter((x) => w.pace[x] > w.pace[t]).length + 1;
  return Object.keys(w.allowed[by]).filter((t) => w.teams[t]).map((t) => ({
    teamId: t,
    games: Math.min(w.allowed[by][t][group]?.length ?? 0, window === "l10" ? 10 : window === "l5" ? 5 : Infinity),
    pace: round1(w.pace[t] ?? 0),
    paceRank: paceRank(t),
    stats: Object.fromEntries(DVP_STATS.map(({ key: stat }) => {
      const mine = allowedAvg(w, by, t, group, stat, window);
      const lg = leagueAllowed(w, by, group, stat, window);
      return [stat, { allowed: round1(mine), rank: dvpRank(w, t, group, stat, window, by), vsLeague: lg ? mine / lg - 1 : 0 }];
    })),
  }));
}

/**
 * Likely primary defenders: opponent players at the same position, starters from their latest game
 * first, then by minutes. Tracking data (possessions guarded, FG% allowed) is not in the source.
 */
export async function getDefenders(playerId: string, oppId: string): Promise<Defender[]> {
  const w = await world();
  const me = w.players[playerId];
  const last = (w.teamGamesNow[oppId] ?? [])[0];
  const starters = new Set((last ? w.rowsByGame.get(last.gi) ?? [] : []).filter((r) => r.team === oppId && r.starter).map((r) => r.pid));
  return Object.values(w.players)
    .filter((p) => p.teamId === oppId && grpOf(p.position) === grpOf(me?.position) && (w.logs[p.id]?.length ?? 0) >= 3)
    .map((p) => ({ p, mpg: avg((w.logs[p.id] ?? []).slice(0, 10).map((g) => g.minutes)) }))
    // Regular rotation players only: 14+ minutes a game lately.
    .filter((x) => x.mpg >= 14)
    .sort((a, b) => Number(starters.has(b.p.id)) - Number(starters.has(a.p.id)) || b.mpg - a.mpg)
    .slice(0, 4)
    .map(({ p, mpg }) => ({
      playerId: p.id, minutes: round1(mpg),
      reason: starters.has(p.id) ? `Started ${w.teams[oppId].abbr}'s last game` : `Bench ${({ G: "guard", F: "forward", C: "centre" })[grpOf(p.position)]}`,
    }));
}

type Grp = "G" | "F" | "C";
const grpOf = (pos: string | undefined): Grp => (pos?.[0] === "C" ? "C" : pos?.[0] === "F" ? "F" : "G");
interface DefAcc { w: number; fga: number; fgm: number; efgm: number; pts: number; epts: number }
interface DefModel {
  /** On: weighted to him. Off: the same team's games weighted to the rest (and games he missed). */
  on: Map<string, Record<Grp, DefAcc>>;
  off: Map<string, Record<Grp, DefAcc>>;
  games: Map<string, { n: number; min: number; stl: number; blk: number }>;
  /** Season FG% and points a minute per player, shrunk towards his group. */
  base: Map<string, { pct: number; ppm: number; pts: number }>;
  /** Composite rank in his own group, and the same score against each group. */
  score: Map<string, Record<Grp, number>>;
  ranks: Map<string, { rank: number; of: number }>;
}
const defCache = new WeakMap<World, DefModel>();
const diffOf = (x: DefAcc) => (x.fga ? (x.fgm - x.efgm) / x.fga : 0);

/**
 * Who guards whom isn't in a box score, so this estimates it. In each game, the shots and points of the
 * opponent's guards (forwards, centres) are compared with what those players make and score on the season.
 * A defender takes a share of his own group's: his minutes over his team's minutes at that position, so a
 * 36-minute starter carries most of it. For the other groups he gets the floor share (minutes / 48).
 * The rest of each game (and games he missed) is his team without him, so on minus off takes out the
 * team's scheme. Ranks blend that (shrunk for small samples) with steals and blocks a 36 minutes.
 */
function defModel(w: World): DefModel {
  const hit = defCache.get(w);
  if (hit) return hit;
  const grpTot: Record<Grp, [number, number]> = { G: [0, 0], F: [0, 0], C: [0, 0] };
  const tot = new Map<string, { fgm: number; fga: number; pts: number; min: number }>();
  for (const [pid, log] of Object.entries(w.logs)) {
    const t = { fgm: 0, fga: 0, pts: 0, min: 0 };
    for (const g of log) { t.fgm += g.stats.fgm ?? 0; t.fga += g.stats.fga ?? 0; t.pts += g.stats.pts ?? 0; t.min += g.minutes; }
    tot.set(pid, t);
    const gp = grpTot[grpOf(w.players[pid]?.position)]; gp[0] += t.fgm; gp[1] += t.fga;
  }
  const base = new Map<string, { pct: number; ppm: number; pts: number }>();
  for (const [pid, t] of tot) {
    const gp = grpTot[grpOf(w.players[pid]?.position)];
    const lg = gp[1] ? gp[0] / gp[1] : 0.46;
    base.set(pid, { pct: (t.fgm + lg * 25) / (t.fga + 25), ppm: t.min ? t.pts / t.min : 0, pts: w.logs[pid]?.length ? t.pts / w.logs[pid].length : 0 });
  }
  const zero = (): DefAcc => ({ w: 0, fga: 0, fgm: 0, efgm: 0, pts: 0, epts: 0 });
  const trio = (): Record<Grp, DefAcc> => ({ G: zero(), F: zero(), C: zero() });
  const add = (x: DefAcc, o: DefAcc, wt: number) => { x.w += wt; x.fga += wt * o.fga; x.fgm += wt * o.fgm; x.efgm += wt * o.efgm; x.pts += wt * o.pts; x.epts += wt * o.epts; };
  const on = new Map<string, Record<Grp, DefAcc>>(), off = new Map<string, Record<Grp, DefAcc>>();
  const games = new Map<string, { n: number; min: number; stl: number; blk: number }>();
  // Per team, each game's opponent output by group, and who played how long.
  const teamGames = new Map<string, { off: Record<Grp, DefAcc>; share: Map<string, Record<Grp, number>> }[]>();
  const seen = new Set<number>();
  for (const list of Object.values(w.teamGamesNow)) {
    for (const tg of list) {
      if (!tg.current || tg.post || seen.has(tg.gi)) continue;
      seen.add(tg.gi);
      const rows = (w.rowsByGame.get(tg.gi) ?? []).filter((r) => r.stats.min > 0);
      for (const team of [...new Set(rows.map((r) => r.team))]) {
        const mine = rows.filter((r) => r.team === team), theirs = rows.filter((r) => r.team !== team);
        const o3 = trio();
        for (const r of theirs) {
          const b = base.get(r.pid); if (!b) continue;
          const o = o3[grpOf(w.players[r.pid]?.position)];
          o.fga += r.stats.fga ?? 0; o.fgm += r.stats.fgm ?? 0; o.efgm += (r.stats.fga ?? 0) * b.pct; o.pts += r.stats.pts ?? 0; o.epts += r.stats.min * b.ppm;
        }
        const minAt: Record<Grp, number> = { G: 0, F: 0, C: 0 };
        for (const r of mine) minAt[grpOf(w.players[r.pid]?.position)] += r.stats.min;
        const share = new Map<string, Record<Grp, number>>();
        for (const r of mine) {
          const g = grpOf(w.players[r.pid]?.position);
          const sh = { G: 0, F: 0, C: 0 } as Record<Grp, number>;
          for (const P of ["G", "F", "C"] as Grp[]) sh[P] = P === g ? (minAt[g] ? r.stats.min / minAt[g] : 0) : Math.min(1, r.stats.min / 48);
          share.set(r.pid, sh);
          const gm = games.get(r.pid) ?? { n: 0, min: 0, stl: 0, blk: 0 };
          gm.n++; gm.min += r.stats.min; gm.stl += r.stats.stl ?? 0; gm.blk += r.stats.blk ?? 0; games.set(r.pid, gm);
        }
        const tl = teamGames.get(team) ?? []; tl.push({ off: o3, share }); teamGames.set(team, tl);
      }
    }
  }
  for (const [pid, p] of Object.entries(w.players)) {
    const tl = teamGames.get(p.teamId);
    if (!tl || !games.has(pid)) continue;
    const a = trio(), b = trio();
    for (const g of tl) {
      const sh = g.share.get(pid);
      for (const P of ["G", "F", "C"] as Grp[]) { const x = sh?.[P] ?? 0; add(a[P], g.off[P], x); add(b[P], g.off[P], 1 - x); }
    }
    on.set(pid, a); off.set(pid, b);
  }
  // Score: on minus off FG% v expected, shrunk, against his group's regulars; blended with steals and blocks.
  const regular = (pid: string) => { const g = games.get(pid); return !!g && g.n >= 10 && g.min / g.n >= 18; };
  const score = new Map<string, Record<Grp, number>>();
  const ranks = new Map<string, { rank: number; of: number }>();
  for (const G of ["G", "F", "C"] as Grp[]) {
    const pool = [...on.keys()].filter((pid) => grpOf(w.players[pid]?.position) === G && regular(pid));
    const rel = (pid: string, P: Grp) => { const x = on.get(pid)![P], y = off.get(pid)![P]; return (diffOf(x) - diffOf(y)) * (x.fga / (x.fga + 150)) * (y.fga / (y.fga + 150)); };
    const act = (pid: string) => { const g = games.get(pid)!; return ((g.stl + (G === "G" ? 0.6 : 1) * g.blk) / g.min) * 36; };
    const z = (vals: number[]) => { const m = avg(vals), d = sd(vals) || 1; return vals.map((v) => (v - m) / d); };
    const zAct = z(pool.map(act));
    for (const P of ["G", "F", "C"] as Grp[]) {
      const zRel = z(pool.map((pid) => rel(pid, P)));
      pool.forEach((pid, i) => {
        const cur = score.get(pid) ?? { G: 0, F: 0, C: 0 };
        cur[P] = 0.65 * -zRel[i] + 0.35 * zAct[i];
        score.set(pid, cur);
      });
    }
    [...pool].sort((x, y) => score.get(y)![G] - score.get(x)![G]).forEach((pid, i) => ranks.set(pid, { rank: i + 1, of: pool.length }));
  }
  const m = { on, off, games, base, score, ranks };
  defCache.set(w, m);
  return m;
}

export async function getDefenderProfile(playerId: string): Promise<DefenderProfile | null> {
  const w = await world();
  const m = defModel(w);
  const a = m.on.get(playerId), b0 = m.off.get(playerId), gm = m.games.get(playerId);
  const me = w.players[playerId];
  if (!a || !gm || !me) return null;
  const g = grpOf(me.position);
  const rk = m.ranks.get(playerId);
  const groups: DefVsGroup[] = (["G", "F", "C"] as Grp[]).map((P) => {
    const x = a[P], y = b0![P];
    const own = P === g;
    // Every group is ranked among his own group's regulars, so "how he does v centres" compares like with like.
    let rank: number | null = null, of = 0;
    const mine = m.score.get(playerId)?.[P];
    if (rk && mine != null) {
      const pool = [...m.ranks.keys()].filter((pid) => grpOf(w.players[pid]?.position) === g).map((pid) => m.score.get(pid)![P]);
      rank = own ? rk.rank : pool.filter((v) => v > mine).length + 1; of = own ? rk.of : pool.length;
    }
    return {
      group: P, primary: own, fga: Math.round(x.fga), fgPct: x.fga ? x.fgm / x.fga : 0, expPct: x.fga ? x.efgm / x.fga : 0,
      offPct: y.fga ? y.fgm / y.fga : 0, offExp: y.fga ? y.efgm / y.fga : 0, ptsVs: gm.n ? (x.pts - x.epts) / gm.n : 0, rank, of,
    };
  });
  const r = rk ? rk.rank / rk.of : null;
  const tier = r == null ? null : r <= 0.1 ? "Lockdown" : r <= 0.3 ? "Strong" : r <= 0.7 ? "Average" : r <= 0.9 ? "Weak" : "Target";

  // His likely matchup in each of his last 10 games.
  const log: DefMatchup[] = [];
  for (const rec of (w.records[playerId] ?? []).filter((x) => x.season === "current" && !x.postseason && x.minutes >= 12).slice(0, 10)) {
    const gi = w.gameIx.get(rec.id)?.[0]?.gi;
    if (gi == null) continue;
    const opp = (w.rowsByGame.get(gi) ?? []).filter((x) => x.team === rec.opp && x.stats.min >= 10 && grpOf(w.players[x.pid]?.position) === g);
    const pool = opp.filter((x) => x.starter === rec.starter);
    const pickFrom = pool.length ? pool : opp;
    const t = pickFrom.sort((x, y) => (y.stats.fga ?? 0) - (x.stats.fga ?? 0))[0];
    if (!t) continue;
    const b = m.base.get(t.pid);
    const fgm = t.stats.fgm ?? 0, fga = t.stats.fga ?? 0, pts = t.stats.pts ?? 0;
    const avgPts = b?.pts ?? 0, avgPct = b?.pct ?? 0;
    const pct = fga ? fgm / fga : avgPct;
    const ratio = avgPts ? pts / avgPts : 1;
    const verdict = ratio <= 0.7 && pct <= avgPct - 0.06 ? "Locked up" : ratio <= 0.9 && pct <= avgPct ? "Held" : ratio >= 1.25 && pct >= avgPct + 0.04 ? "Got cooked" : "Even";
    log.push({ gameId: rec.id, date: rec.date, opp: rec.opp, playerId: t.pid, fgm, fga, pts, avgPts: round1(avgPts), avgPct, verdict });
  }
  return { playerId, group: g, games: gm.n, mpg: round1(gm.min / gm.n), stocks: round1(((gm.stl + gm.blk) / gm.min) * 36), groups, tier, log };
}

/** Every player with this season's per-game averages (last season's when he hasn't played yet), for the players list. */
export async function getPlayerIndex(): Promise<{ id: string; gp: number; last: boolean; min: number; pts: number; reb: number; ast: number; fg3m: number; stl: number; blk: number }[]> {
  const w = await world();
  const out = [];
  for (const p of Object.values(w.players)) {
    const rec = (w.records[p.id] ?? []).filter((g) => !g.postseason && g.minutes > 0);
    const cur = rec.filter((g) => g.season === "current");
    const use = cur.length ? cur : rec.filter((g) => g.season === "last");
    if (!use.length) continue;
    const a = (k: string) => round1(avg(use.map((g) => g.stats[k] ?? 0)));
    out.push({ id: p.id, gp: use.length, last: !cur.length, min: round1(avg(use.map((g) => g.minutes))), pts: a("pts"), reb: a("reb"), ast: a("ast"), fg3m: a("fg3m"), stl: a("stl"), blk: a("blk") });
  }
  return out;
}

/** Game ids in which a player took the floor, both seasons. */
export async function getPlayedGameIds(playerId: string): Promise<Set<string>> {
  const w = await world();
  return new Set((w.records[playerId] ?? []).map((g) => g.id));
}

export async function getSimilar(playerId: string, oppId: string, position: string, marketId: string): Promise<SimilarRow[]> {
  const w = await world();
  const m = NBA_MARKET_MAP[marketId];
  const mine = avg((w.logs[playerId] ?? []).map((g) => m.value(g.stats)));
  const rows: (SimilarRow & { t: number })[] = [];
  for (const p of Object.values(w.players)) {
    if (p.id === playerId || p.position !== position || p.teamId === oppId) continue;
    const log = w.logs[p.id] ?? [];
    if (log.length < 5) continue;
    const theirs = avg(log.map((g) => m.value(g.stats)));
    if (m.kind === "ou" && (theirs < mine * 0.6 || theirs > mine * 1.5 || theirs < 0.5)) continue;
    log.forEach((g, i) => {
      if (g.opponentId !== oppId) return;
      const t = Date.parse(g.date);
      const daysAgo = Math.max(1, Math.round((w.now - t) / DAY));
      if (daysAgo > 40) return;
      const before = log.slice(i + 1).map((x) => m.value(x.stats));
      const line = m.kind === "yesno" ? 0.5 : before.length >= 3 ? Math.max(0.5, Math.floor(avg(before)) + 0.5) : null;
      rows.push({ t, gameId: w.records[p.id]?.find((x) => x.date === g.date)?.id, playerId: p.id, daysAgo, minutes: g.minutes, value: m.value(g.stats), line, book: line === null ? null : "model", result: g.result, home: g.home });
    });
  }
  return rows.sort((a, b) => b.t - a.t).slice(0, 12).map(({ t: _t, ...rest }) => rest);
}

export async function getRankings(playerId: string): Promise<RankingRow[]> {
  const w = await world();
  const pool = Object.keys(w.logs).filter((id) => w.logs[id].length >= 10 && avg(w.logs[id].map((g) => g.minutes)) >= 15);
  if (!pool.includes(playerId)) pool.push(playerId);
  const avgs = new Map(pool.map((id) => [id, averages(w.logs[id] ?? [])]));
  const mine = avgs.get(playerId)!;
  return NBA_STATS.filter((s) => s.key !== "pf").map((s) => {
    const higherBetter = s.key !== "tov";
    const vals = pool.map((id) => avgs.get(id)![s.key]);
    const rank = vals.filter((v) => (higherBetter ? v > mine[s.key] : v < mine[s.key])).length + 1;
    return { stat: s.key, label: s.long, value: round1(mine[s.key]), rank, of: pool.length };
  });
}

/**
 * Key strengths and weaknesses. Every label is a fixed threshold, or a rank in his position group
 * (guards, forwards, centres), on this season's games, so a big isn't judged as a guard. "Elite" labels
 * need the top tenth of the group. NBA labels also read his shot locations. Strongest first: at most four of each.
 */
export async function getTraits(playerId: string): Promise<Trait[]> {
  const w = await world();
  const p = w.players[playerId];
  const games = (w.records[playerId] ?? []).filter((g) => g.season === "current" && !g.postseason && g.minutes > 0);
  if (!p || games.length < 8) return [];
  const sd0 = w.league === "nba" ? await (await import("./shots")).getShotData().catch(() => null) : null;
  const pos = (["G", "F", "C"].includes(p.position[0]) ? p.position[0] : "G") as "G" | "F" | "C";
  const groupWord = { G: "guards", F: "forwards", C: "centres" }[pos];
  const by = <T,>(x: Record<"G" | "F" | "C", T>) => x[pos];
  const a = averages(games);
  const n = games.length;
  // Whole-number percentages, so a label's threshold matches the number it shows.
  const pct = (m: number, t: number) => (t ? Math.round((m / t) * 100) : 0);
  const fg2a = a.fga - a.fg3a;
  const fg2 = pct(a.fgm - a.fg3m, fg2a);
  const fg3 = pct(a.fg3m, a.fg3a);
  const ft = pct(a.ftm, a.fta);
  const ts = a.fga + a.fta ? Math.round((a.pts / (2 * (a.fga + 0.44 * a.fta))) * 100) : 0;
  const f1 = (x: number) => x.toFixed(1);
  const f0 = (x: number) => x.toFixed(0);

  // Rank among his position group (10+ games, 15+ minutes a game) for counting stats.
  const pool = Object.values(w.players).filter((q) => {
    const g = (w.logs[q.id] ?? []);
    return (q.position[0] === pos || (pos === "G" && !["F", "C"].includes(q.position[0]))) && g.length >= 10 && avg(g.map((x) => x.minutes)) >= 15;
  });
  const poolAvg = new Map(pool.map((q) => [q.id, averages(w.logs[q.id])]));
  const rankIn = (key: string) => {
    const mine = a[key];
    return { rank: [...poolAvg.values()].filter((x) => x[key] > mine).length + 1, of: Math.max(poolAvg.size, 1) };
  };
  const top = (key: string, share: number) => { const r = rankIn(key); return poolAvg.size >= 20 && r.rank <= Math.ceil(r.of * share); };
  const rankWord = (key: string) => { const r = rankIn(key); return `${ordinalWord(r.rank)} of ${r.of} ${groupWord}`; };
  const topOf = (key: string) => (top(key, 0.15) ? `, ${rankWord(key)}` : "");

  // Production against top-10 teams (by win rate) versus everyone else.
  const winPct = (t: string) => { const s = w.standings[t]; return s && s[0] + s[1] ? s[0] / (s[0] + s[1]) : 0; };
  const top10 = new Set(Object.keys(w.standings).sort((x, y) => winPct(y) - winPct(x)).slice(0, 10));
  const pra = (g: { stats: StatLine }) => g.stats.pts + g.stats.reb + g.stats.ast;
  const vsTop = games.filter((g) => top10.has(g.opp));
  const vsRest = games.filter((g) => !top10.has(g.opp));
  const topAvg = avg(vsTop.map(pra));
  const restAvg = avg(vsRest.map(pra));
  const topShift = vsTop.length >= 4 && vsRest.length >= 4 && restAvg >= 10 ? topAvg / restAvg - 1 : 0;

  const praAll = games.map(pra);
  const praAvg = avg(praAll);
  const cv = praAvg ? sd(praAll) / praAvg : 0;
  const min5 = avg(games.slice(0, 5).map((g) => g.minutes));

  // Form: last five games against the rest of the season, with minutes held level so a role change isn't read as form.
  const l5 = games.slice(0, 5), prior = games.slice(5);
  const perMin = (list: typeof games) => { const m = list.reduce((x, g) => x + g.minutes, 0); return m ? list.reduce((x, g) => x + pra(g), 0) / m : 0; };
  const formShift = n >= 12 && praAvg >= 12 && perMin(prior) ? perMin(l5) / perMin(prior) - 1 : 0;
  const sum = (list: typeof games, k: string) => list.reduce((x, g) => x + (g.stats[k] ?? 0), 0);
  const l5_3a = sum(l5, "fg3a"), l5_3 = pct(sum(l5, "fg3m"), l5_3a);

  // Shot locations (NBA): restricted area, the rest of the paint, mid-range, corner and above-the-break threes.
  const sh = sd0?.players[playerId];
  const zone = (ix: number[]) => { const c = ix.reduce((x, i) => [x[0] + (sh?.z[i]?.[0] ?? 0), x[1] + (sh?.z[i]?.[1] ?? 0)], [0, 0]); return { m: c[0], a: c[1], pg: sh?.g ? c[1] / sh.g : 0, pct: pct(c[0], c[1]) }; };
  const lgZone = (ix: number[]) => { const c = ix.reduce((x, i) => [x[0] + (sd0?.league.z[i]?.[0] ?? 0), x[1] + (sd0?.league.z[i]?.[1] ?? 0)], [0, 0]); return pct(c[0], c[1]); };
  const rim = zone([0]), paint = zone([0, 1]), mid = zone([2, 3, 4]), corner = zone([5, 6]);
  const lgRim = sd0 ? lgZone([0]) : 0, lgMid = sd0 ? lgZone([2, 3, 4]) : 0;
  const type = (i: number) => (sh?.g ? (sh.t[i]?.[0] ?? 0) / sh.g : 0);
  const lobs = type(2) + type(11); // dunks and alley-oops made a game
  const astShare = sh && sh.ast[1] >= 40 ? Math.round((sh.ast[0] / sh.ast[1]) * 100) : null;
  const paintPts = sh?.g ? (paint.m * 2) / sh.g : 0;

  type Rule = { key: string; label: string; kind: Trait["kind"]; on: boolean; score: number; detail: () => string };
  const over = (v: number, t: number) => (v - t) / t;
  const under = (v: number, t: number) => (t - v) / t;
  const eliteShooter = a.fg3a >= 5 && fg3 >= 39;
  const eliteReb = top("reb", 0.1) && a.reb >= by({ G: 5.5, F: 7.5, C: 10 });
  const rules: Rule[] = [
    // Strengths
    { key: "elite3", kind: "strength", label: "Elite shooter", on: eliteShooter, score: over(fg3, 39) * 3 + over(a.fg3a, 5) + 0.6,
      detail: () => `${f0(fg3)}% from three on ${f1(a.fg3a)} tries a game${topOf("fg3m")}` },
    { key: "flame", kind: "strength", label: "Flamethrower", on: !eliteShooter && a.fg3a >= 8 && fg3 >= 36, score: over(a.fg3a, 8) + 0.3,
      detail: () => `${f1(a.fg3m)} threes a game on ${f1(a.fg3a)} tries (${f0(fg3)}%)${topOf("fg3m")}` },
    { key: "sniper", kind: "strength", label: "Sharpshooter", on: !eliteShooter && a.fg3a >= 3 && a.fg3a < 5 && fg3 >= 41, score: over(fg3, 41) * 3,
      detail: () => `${f0(fg3)}% from three on ${f1(a.fg3a)} tries a game` },
    { key: "corner", kind: "strength", label: "Corner specialist", on: corner.pg >= 1.5 && corner.pct >= 43, score: over(corner.pct, 43) * 2,
      detail: () => `${f0(corner.pct)}% on ${f1(corner.pg)} corner threes a game` },
    { key: "scorer", kind: "strength", label: a.pts >= 28 ? "Elite scorer" : "Volume scorer", on: a.pts >= 24, score: over(a.pts, 24) + 0.4,
      detail: () => `${f1(a.pts)} points a game${topOf("pts")}` },
    { key: "beast", kind: "strength", label: "Paint beast", on: paint.pg >= by({ G: 7, F: 8, C: 9 }) && paint.pct >= by({ G: 56, F: 58, C: 62 }), score: over(paintPts, 10) + 0.5,
      detail: () => `${f1(paintPts)} points in the paint a game, ${f0(paint.pct)}% on ${f1(paint.pg)} tries` },
    { key: "rim", kind: "strength", label: "Elite finisher at the rim", on: rim.pg >= 3 && rim.a >= 40 && rim.pct >= lgRim + 7, score: over(rim.pct, lgRim + 7) * 3 + 0.2,
      detail: () => `${f0(rim.pct)}% at the rim on ${f1(rim.pg)} tries a game, league ${f0(lgRim)}%` },
    { key: "mid", kind: "strength", label: "Mid-range killer", on: mid.pg >= 2.5 && mid.a >= 30 && mid.pct >= 47, score: over(mid.pct, 47) * 3,
      detail: () => `${f0(mid.pct)}% from mid-range on ${f1(mid.pg)} tries a game, league ${f0(lgMid)}%` },
    { key: "lob", kind: "strength", label: "Lob threat", on: lobs >= 1.8, score: over(lobs, 1.8),
      detail: () => `${f1(lobs)} dunks and alley-oops a game` },
    { key: "self", kind: "strength", label: "Shot creator", on: astShare != null && a.fgm >= 7 && astShare <= 35, score: under(astShare ?? 100, 35) + 0.2,
      detail: () => `Only ${astShare}% of his makes are assisted on ${f1(a.fgm)} makes a game` },
    { key: "inside", kind: "strength", label: "Efficient inside", on: fg2a >= 6 && fg2 >= by({ G: 56, F: 58, C: 62 }) && !(paint.pg >= 7), score: over(fg2, by({ G: 56, F: 58, C: 62 })) * 3,
      detail: () => `${f0(fg2)}% on ${f1(fg2a)} twos a game` },
    { key: "fta", kind: "strength", label: "Foul magnet", on: a.fta >= 7, score: over(a.fta, 7),
      detail: () => `${f1(a.fta)} free throws a game at ${f0(ft)}%` },
    { key: "ftauto", kind: "strength", label: "Automatic at the line", on: a.fta >= 4 && ft >= 88, score: over(ft, 88) * 3,
      detail: () => `${f0(ft)}% on ${f1(a.fta)} free throws a game` },
    { key: "play", kind: "strength", label: top("ast", 0.1) && a.ast >= by({ G: 7, F: 5, C: 4.5 }) ? "Elite playmaker" : "Playmaker", on: a.ast >= by({ G: 7, F: 5, C: 4.5 }), score: over(a.ast, by({ G: 7, F: 5, C: 4.5 })) + 0.2,
      detail: () => `${f1(a.ast)} assists a game, ${rankWord("ast")}` },
    { key: "glass", kind: "strength", label: eliteReb ? "Elite rebounder" : "Glass cleaner", on: eliteReb || a.reb >= by({ G: 6, F: 8, C: 11 }), score: over(a.reb, by({ G: 6, F: 8, C: 11 })) + (eliteReb ? 0.5 : 0.1),
      detail: () => `${f1(a.reb)} rebounds a game, ${rankWord("reb")}` },
    { key: "oreb", kind: "strength", label: "Crashes the offensive glass", on: a.oreb >= by({ G: 1.5, F: 2.4, C: 3.4 }), score: over(a.oreb, by({ G: 1.5, F: 2.4, C: 3.4 })),
      detail: () => `${f1(a.oreb)} offensive rebounds a game${topOf("oreb")}` },
    { key: "blk", kind: "strength", label: "Rim protector", on: a.blk >= by({ G: 0.8, F: 1.3, C: 2 }), score: over(a.blk, by({ G: 0.8, F: 1.3, C: 2 })),
      detail: () => `${f1(a.blk)} blocks a game${topOf("blk")}` },
    { key: "stl", kind: "strength", label: "Pickpocket", on: a.stl >= 1.6, score: over(a.stl, 1.6),
      detail: () => `${f1(a.stl)} steals a game${topOf("stl")}` },
    { key: "safe", kind: "strength", label: "Safe hands", on: a.ast >= 4 && a.tov > 0 && a.ast / a.tov >= 3.5, score: over(a.ast / Math.max(a.tov, 0.1), 3.5),
      detail: () => `${f1(a.ast / a.tov)} assists per turnover` },
    { key: "work", kind: "strength", label: "Workhorse", on: a.min >= 35, score: over(a.min, 35),
      detail: () => `${f1(a.min)} minutes a game` },
    { key: "hot", kind: "strength", label: "Heating up", on: formShift >= 0.18, score: formShift + 0.3,
      detail: () => `${f1(avg(l5.map(pra)))} pts+reb+ast over his last 5, ${f1(avg(prior.map(pra)))} before, minutes held level` },
    { key: "big", kind: "strength", label: "Steps up v top teams", on: topShift >= 0.15, score: topShift,
      detail: () => `${f1(topAvg)} pts+reb+ast v top-10 teams (${vsTop.length} games), ${f1(restAvg)} v the rest` },
    { key: "steady", kind: "strength", label: "Steady", on: n >= 12 && praAvg >= 15 && cv <= 0.2, score: under(cv, 0.2),
      detail: () => `His pts+reb+ast moves about ${f1(sd(praAll))} either side of his ${f1(praAvg)} average` },

    // Weaknesses
    { key: "form-", kind: "weakness", label: "Form dropping", on: formShift <= -0.18, score: -formShift + 0.4,
      detail: () => `${f1(avg(l5.map(pra)))} pts+reb+ast over his last 5, ${f1(avg(prior.map(pra)))} before, minutes held level` },
    { key: "cold5", kind: "weakness", label: "Cold spell from three", on: !(a.fg3a >= 3 && fg3 < 32) && l5_3a >= 12 && l5_3 <= fg3 - 10, score: (fg3 - l5_3) / 20,
      detail: () => `${f0(l5_3)}% from three over his last 5 (${sum(l5, "fg3m")}/${l5_3a}), ${f0(fg3)}% on the season` },
    { key: "rim-", kind: "weakness", label: "Struggles at the rim", on: rim.pg >= 2.5 && rim.a >= 35 && rim.pct < lgRim - by({ G: 6, F: 5, C: 4 }), score: under(rim.pct, lgRim) * 3 + 0.3,
      detail: () => `${f0(rim.pct)}% at the rim on ${f1(rim.pg)} tries a game, league ${f0(lgRim)}%` },
    { key: "mid-", kind: "weakness", label: "Bricks the mid-range", on: mid.pg >= 2.5 && mid.a >= 30 && mid.pct < 37, score: under(mid.pct, 37) * 3,
      detail: () => `${f0(mid.pct)}% from mid-range on ${f1(mid.pg)} tries a game, league ${f0(lgMid)}%` },
    { key: "cold3", kind: "weakness", label: "Cold from three", on: a.fg3a >= 3 && fg3 < 32, score: under(fg3, 32) * 3,
      detail: () => `${f0(fg3)}% on ${f1(a.fg3a)} threes a game` },
    { key: "no3", kind: "weakness", label: "No outside shot", on: pos !== "C" && a.min >= 20 && a.fg3a < by({ G: 1.2, F: 0.8, C: 0 }), score: 0.4,
      detail: () => `${f1(a.fg3a)} three-point tries a game, rare for ${pos === "G" ? "a guard" : "a forward"}` },
    { key: "inside-", kind: "weakness", label: "Struggles inside", on: fg2a >= 6 && fg2 < by({ G: 46, F: 48, C: 53 }) && !(rim.pg >= 2.5 && rim.pct < lgRim - 4), score: under(fg2, by({ G: 46, F: 48, C: 53 })) * 3,
      detail: () => `${f0(fg2)}% on ${f1(fg2a)} twos a game` },
    { key: "ts", kind: "weakness", label: "Inefficient scorer", on: a.pts >= 14 && ts < 54, score: under(ts, 54) * 3,
      detail: () => `${f0(ts)}% true shooting on ${f1(a.pts)} points a game` },
    { key: "setup", kind: "weakness", label: "Needs to be set up", on: astShare != null && a.fgm >= 4 && astShare >= 80 && pos !== "C", score: over(astShare ?? 0, 80),
      detail: () => `${astShare}% of his makes are assisted: few shots of his own` },
    { key: "ft", kind: "weakness", label: "Free throw liability", on: a.fta >= 3 && ft < 70, score: under(ft, 70) * 2,
      detail: () => `${f0(ft)}% on ${f1(a.fta)} free throws a game` },
    { key: "tov", kind: "weakness", label: "Turnover prone", on: a.tov >= 3 || (pos === "G" && a.tov >= 2 && a.ast / a.tov < 1.7), score: Math.max(over(a.tov, 3), pos === "G" && a.tov ? under(a.ast / a.tov, 1.7) : 0) + 0.2,
      detail: () => `${f1(a.tov)} turnovers a game, ${f1(a.ast / Math.max(a.tov, 0.1))} assists per turnover` },
    { key: "pass", kind: "weakness", label: "Rarely creates", on: pos === "G" && a.min >= 25 && a.ast < 3.2, score: under(a.ast, 3.2),
      detail: () => `${f1(a.ast)} assists a game in ${f0(a.min)} minutes` },
    { key: "reb-", kind: "weakness", label: "Soft on the glass", on: pos !== "G" && a.min >= 22 && a.reb < by({ G: 0, F: 5, C: 7.5 }), score: under(a.reb, by({ G: 1, F: 5, C: 7.5 })),
      detail: () => `${f1(a.reb)} rebounds a game in ${f0(a.min)} minutes` },
    { key: "fouls", kind: "weakness", label: "Foul trouble", on: a.pf >= by({ G: 3.1, F: 3.3, C: 3.6 }), score: over(a.pf, by({ G: 3.1, F: 3.3, C: 3.6 })),
      detail: () => `${f1(a.pf)} fouls a game in ${f0(a.min)} minutes` },
    { key: "low", kind: "weakness", label: "Low minutes", on: a.min < 22, score: under(a.min, 22) + 0.3,
      detail: () => `${f1(a.min)} minutes a game` },
    { key: "slip", kind: "weakness", label: "Minutes slipping", on: a.min >= 20 && min5 <= a.min - 4, score: (a.min - min5) / a.min + 0.2,
      detail: () => `${f1(min5)} minutes over his last 5, ${f1(a.min)} on the season` },
    { key: "fade", kind: "weakness", label: "Fades v top teams", on: topShift <= -0.15 && vsTop.length >= 5, score: -topShift,
      detail: () => `${f1(topAvg)} pts+reb+ast v top-10 teams (${vsTop.length} games), ${f1(restAvg)} v the rest` },
    { key: "streaky", kind: "weakness", label: "Boom or bust", on: n >= 12 && praAvg >= 12 && cv >= 0.42, score: over(cv, 0.42),
      detail: () => `His pts+reb+ast swings about ${f1(sd(praAll))} either side of his ${f1(praAvg)} average` },
  ];
  const pick = (kind: Trait["kind"]) => rules.filter((r) => r.kind === kind && r.on).sort((x, y) => y.score - x.score).slice(0, 4)
    .map((r) => ({ key: r.key, label: r.label, kind: r.kind, detail: r.detail() }));
  return [...pick("strength"), ...pick("weakness")];
}

const ordinalWord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

export async function getGameOdds(gameId: string): Promise<GameOdds | null> {
  const w = await world();
  const u = w.odds[gameId];
  if (!u) return null;
  const o = u.odds;
  const pick = (sel: string[], prices: Line[], names: string[]) => {
    const idx = names.map((n) => sel.findIndex((s) => s.toUpperCase() === n));
    const at = (p: Line, i: number) => (idx[i] < 0 ? [null, null] : [p[1 + idx[i] * 2], p[2 + idx[i] * 2]]) as [number | null, Movement];
    return prices.map((p) => ({ book: p[0], a: at(p, 0), b: at(p, 1) }));
  };
  return {
    moneyline: (o?.ml ?? []).map(([book, home, moveHome, away, moveAway, updatedAt]) => ({ book, home, away, moveHome, moveAway, updatedAt })),
    spread: o?.spread ? { line: o.spread.line, prices: pick(o.spread.sel, o.spread.prices, ["HOME", "AWAY"]).map((x) => ({ book: x.book, home: x.a[0], moveHome: x.a[1], away: x.b[0], moveAway: x.b[1] })) } : null,
    total: o?.total ? { line: o.total.line, prices: pick(o.total.sel, o.total.prices, ["OVER", "UNDER"]).map((x) => ({ book: x.book, over: x.a[0], moveOver: x.a[1], under: x.b[0], moveUnder: x.b[1] })) } : null,
    prediction: u.pred ? { home: u.pred.home, away: u.pred.away, confidence: u.pred.confidence } : null,
  };
}

/* ------------------------------------------------------------------ matchup numbers per market */

interface TeamSums { games: number; opp: StatLine; own: StatLine; pos: Record<string, StatLine> }
const sumsCache = new WeakMap<World, Record<string, TeamSums>>();
/** Season totals per team: what opponents put up against them (all and by position) and their own box. */
function teamSums(w: World): Record<string, TeamSums> {
  const hit = sumsCache.get(w);
  if (hit) return hit;
  const out: Record<string, TeamSums> = {};
  const add = (into: StatLine, s: StatLine) => { for (const k of STAT_KEYS) into[k] = (into[k] ?? 0) + (s[k] ?? 0); };
  for (const [team, list] of Object.entries(w.teamGamesNow)) {
    const t: TeamSums = { games: 0, opp: {}, own: {}, pos: { G: {}, F: {}, C: {} } };
    for (const g of list) {
      const rows = w.rowsByGame.get(g.gi);
      if (!rows?.length) continue;
      t.games++;
      for (const r of rows) {
        if (r.team === team) add(t.own, r.stats);
        else {
          add(t.opp, r.stats);
          const into = (t.pos[w.players[r.pid]?.position ?? "F"] ??= {});
          add(into, r.stats);
          if ((r.stats.min ?? 0) >= ROLE_MIN) into._n = (into._n ?? 0) + 1;
        }
      }
    }
    out[team] = t;
  }
  sumsCache.set(w, out);
  return out;
}

type Metric = { key: string; label: string; scope: MatchupStat["scope"]; fmt?: "pct"; /** Higher helps the over. */ up: boolean; get: (t: TeamSums, pos: string) => number | null };
const per = (k: string) => (t: TeamSums) => (t.games ? (t.opp[k] ?? 0) / t.games : null);
/** Per opposing player of his position with a real role, not the position's combined total. */
const perPos = (k: string) => (t: TeamSums, pos: string) => (t.pos[pos]?._n ? (t.pos[pos][k] ?? 0) / t.pos[pos]._n : null);
const own = (k: string) => (t: TeamSums) => (t.games ? (t.own[k] ?? 0) / t.games : null);
const ratio = (src: "opp" | "own", a: string, b: string) => (t: TeamSums) => ((t[src][b] ?? 0) ? (t[src][a] ?? 0) / t[src][b] : null);
const posRatio = (a: string, b: string) => (t: TeamSums, pos: string) => ((t.pos[pos]?.[b] ?? 0) ? t.pos[pos][a] / t.pos[pos][b] : null);
const sub = (f: (t: TeamSums, pos: string) => number | null, g: (t: TeamSums, pos: string) => number | null) => (t: TeamSums, pos: string) => { const x = f(t, pos), y = g(t, pos); return x == null || y == null ? null : x - y; };

const M: Record<string, Metric> = {
  posPts: { key: "posPts", label: "Points allowed to his position", scope: "pos", up: true, get: perPos("pts") },
  teamPts: { key: "teamPts", label: "Points allowed", scope: "team", up: true, get: per("pts") },
  oppFg: { key: "oppFg", label: "FG% allowed", scope: "team", fmt: "pct", up: true, get: ratio("opp", "fgm", "fga") },
  posFg: { key: "posFg", label: "FG% allowed to his position", scope: "pos", fmt: "pct", up: true, get: posRatio("fgm", "fga") },
  oppFta: { key: "oppFta", label: "FTA allowed", scope: "team", up: true, get: per("fta") },
  posFta: { key: "posFta", label: "FTA allowed to his position", scope: "pos", up: true, get: perPos("fta") },
  posReb: { key: "posReb", label: "Rebounds allowed to his position", scope: "pos", up: true, get: perPos("reb") },
  posOreb: { key: "posOreb", label: "Off rebounds allowed to his position", scope: "pos", up: true, get: perPos("oreb") },
  posDreb: { key: "posDreb", label: "Def rebounds allowed to his position", scope: "pos", up: true, get: sub(perPos("reb"), perPos("oreb")) },
  teamReb: { key: "teamReb", label: "Rebounds allowed", scope: "team", up: true, get: per("reb") },
  teamOreb: { key: "teamOreb", label: "Off rebounds allowed", scope: "team", up: true, get: per("oreb") },
  teamDreb: { key: "teamDreb", label: "Def rebounds allowed", scope: "team", up: true, get: sub(per("reb"), per("oreb")) },
  theirMiss: { key: "theirMiss", label: "Their missed shots", scope: "them", up: true, get: (t) => (t.games ? ((t.own.fga ?? 0) - (t.own.fgm ?? 0)) / t.games : null) },
  theirFg: { key: "theirFg", label: "Their own FG%", scope: "them", fmt: "pct", up: false, get: ratio("own", "fgm", "fga") },
  theirReb: { key: "theirReb", label: "Their own rebounds", scope: "them", up: false, get: own("reb") },
  theirOreb: { key: "theirOreb", label: "Their offensive rebounds", scope: "them", up: false, get: own("oreb") },
  posAst: { key: "posAst", label: "Assists allowed to his position", scope: "pos", up: true, get: perPos("ast") },
  teamAst: { key: "teamAst", label: "Assists allowed", scope: "team", up: true, get: per("ast") },
  oppFgm: { key: "oppFgm", label: "Made shots allowed", scope: "team", up: true, get: per("fgm") },
  forced: { key: "forced", label: "Turnovers they force", scope: "team", up: false, get: per("tov") },
  theirStl: { key: "theirStl", label: "Their steals", scope: "them", up: false, get: own("stl") },
  posTov: { key: "posTov", label: "Turnovers forced from his position", scope: "pos", up: true, get: perPos("tov") },
  theirStlUp: { key: "theirStlUp", label: "Their steals", scope: "them", up: true, get: own("stl") },
  forcedUp: { key: "forcedUp", label: "Turnovers they force", scope: "team", up: true, get: per("tov") },
  posFg3m: { key: "posFg3m", label: "3PM allowed to his position", scope: "pos", up: true, get: perPos("fg3m") },
  posFg3a: { key: "posFg3a", label: "3PA allowed to his position", scope: "pos", up: true, get: perPos("fg3a") },
  posFg3p: { key: "posFg3p", label: "3P% allowed to his position", scope: "pos", fmt: "pct", up: true, get: posRatio("fg3m", "fg3a") },
  teamFg3m: { key: "teamFg3m", label: "3PM allowed", scope: "team", up: true, get: per("fg3m") },
  teamFg3a: { key: "teamFg3a", label: "3PA allowed", scope: "team", up: true, get: per("fg3a") },
  teamFg3p: { key: "teamFg3p", label: "3P% allowed", scope: "team", fmt: "pct", up: true, get: ratio("opp", "fg3m", "fg3a") },
  posStl: { key: "posStl", label: "Steals by his position against them", scope: "pos", up: true, get: perPos("stl") },
  theirTov: { key: "theirTov", label: "Their turnovers", scope: "them", up: true, get: own("tov") },
  posBlk: { key: "posBlk", label: "Blocks by his position against them", scope: "pos", up: true, get: perPos("blk") },
  theirFga: { key: "theirFga", label: "Their shot attempts", scope: "them", up: true, get: own("fga") },
  theirFta: { key: "theirFta", label: "Their FTA drawn", scope: "them", up: true, get: own("fta") },
  defRtg: { key: "defRtg", label: "Defensive rating (pts per 100)", scope: "team", up: true, get: (t) => { const o = t.opp; const poss = (o.fga ?? 0) - (o.oreb ?? 0) + (o.tov ?? 0) + 0.44 * (o.fta ?? 0); return poss ? (100 * (o.pts ?? 0)) / poss : null; } },
  posPf: { key: "posPf", label: "Fouls by his position against them", scope: "pos", up: true, get: perPos("pf") },
  theirPf: { key: "theirPf", label: "Their fouls", scope: "them", up: true, get: own("pf") },
};

/** Opponent numbers for each stat, most direct first. */
const FOR_STAT: Record<string, string[]> = {
  pts: ["posPts", "teamPts", "defRtg", "posFg", "oppFg", "teamFg3m", "posFta", "oppFta"],
  reb: ["posReb", "posDreb", "posOreb", "teamReb", "teamDreb", "teamOreb", "theirMiss", "theirFg", "theirReb", "theirOreb"],
  ast: ["posAst", "teamAst", "oppFgm", "oppFg", "forced", "theirStl"],
  fg3m: ["posFg3m", "posFg3a", "posFg3p", "teamFg3m", "teamFg3a", "teamFg3p"],
  stl: ["posStl", "theirTov"],
  blk: ["posBlk", "theirFga"],
  tov: ["posTov", "forcedUp", "theirStlUp"],
  pf: ["posPf", "theirFta"],
  fta: ["posFta", "oppFta", "theirPf"],
  ftm: ["posFta", "oppFta", "theirPf"],
  fgm: ["posFg", "oppFg", "oppFgm"],
};

/** Every opponent number that bears on a market, with each team's value. Higher "up" values help the over. */
export async function getMatchupTable(pos: string, marketId: string, playerId?: string): Promise<MatchupMetric[]> {
  const w = await world();
  const m = NBA_MARKET_MAP[marketId];
  if (!m) return [];
  const comps = Object.keys(FOR_STAT).filter((k) => m.value({ [k]: 1 }) > 0);
  const stats = comps.length ? comps : [m.primaryStat];
  const sums = teamSums(w);
  const teams = Object.keys(sums).filter((t) => sums[t].games && w.teams[t]);
  const seen = new Set<string>();
  const out: MatchupMetric[] = [];
  // Interleave so a combo market shows each part's best numbers before the rest.
  const lists = stats.map((s) => FOR_STAT[s] ?? []);
  const depth = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < depth; i++) for (const l of lists) {
    const k = l[i];
    if (!k || seen.has(k)) continue;
    seen.add(k);
    const metric = M[k];
    const values: Record<string, number> = {};
    for (const t of teams) { const x = metric.get(sums[t], pos); if (x != null) values[t] = metric.fmt === "pct" ? x * 100 : x; }
    out.push({ key: k, label: metric.label.replace(" to his position", "").replace(/ against them$/, ""), fmt: metric.fmt === "pct" ? "pct" : "dec", up: metric.up, scope: metric.scope, values });
  }
  const res = out.slice(0, 11);
  // Against his play style: the same stats, allowed to players who play like him (high-usage guards, rim bigs...).
  const st = playerId ? w.style[playerId] : undefined;
  const stLabel = STYLE_GROUPS.find((g) => g.key === st)?.label;
  if (st && stLabel) {
    const LBL: Record<string, string> = { pts: "Points", reb: "Rebounds", ast: "Assists", fg3m: "Threes", stl: "Steals", blk: "Blocks", tov: "Turnovers", pf: "Fouls", fta: "FTA", ftm: "FTM", fgm: "FGM" };
    for (const k of stats) {
      if (!LBL[k]) continue;
      res.push({ key: `sty_${k}`, label: `${LBL[k]} allowed per ${stLabel.toLowerCase().replace(/s$/, "")}`, fmt: "dec", up: true, scope: "style",
        values: Object.fromEntries(teams.map((t) => [t, allowedEach(w, "style", t, st, k)])) });
    }
  }
  return res;
}

export async function getMatchupStats(oppId: string, pos: string, marketId: string, playerId?: string): Promise<MatchupStat[]> {
  return statsFromTable(oppId, await getMatchupTable(pos, marketId, playerId));
}

/** Stat web spokes by position: what matters for each. */
const WEB: Record<string, string[]> = {
  G: ["pts", "ast", "fg3m", "reb", "stl", "fta", "tov"],
  F: ["pts", "reb", "ast", "fg3m", "stl", "blk"],
  C: ["pts", "reb", "oreb", "ast", "blk", "fta"],
};

/**
 * His spokes as percentiles among regulars at his position (10+ games, 15+ minutes), and tonight's
 * opponent's as percentiles of what all teams allow to the position (100 = gives up the most).
 */
export async function getStatWeb(playerId: string, oppId: string): Promise<StatWebData | null> {
  const w = await world();
  const p = w.players[playerId];
  const pos = p ? (["G", "F", "C"].includes(p.position[0]) ? p.position[0] : "G") : null;
  if (!p || !pos || (w.logs[playerId]?.length ?? 0) < 3) return null;
  const pool = Object.keys(w.logs).filter((id) => w.players[id]?.position[0] === pos && w.logs[id].length >= 10 && avg(w.logs[id].map((g) => g.minutes)) >= 15);
  if (!pool.includes(playerId)) pool.push(playerId);
  const avgs = new Map(pool.map((id) => [id, averages(w.logs[id] ?? [])]));
  const mine = avgs.get(playerId)!;
  const teams = Object.keys(w.allowed.pos).filter((t) => w.teams[t]);
  const pct = (x: number, vals: number[]) => (vals.length > 1 ? (vals.filter((v) => v < x).length / (vals.length - 1)) * 100 : 50);
  const axes: WebAxis[] = WEB[pos].map((key) => {
    const v = mine[key] ?? 0;
    const vals = pool.map((id) => avgs.get(id)![key] ?? 0);
    const dvals = teams.map((t) => allowedAvg(w, "pos", t, pos, key, "szn"));
    const d = allowedAvg(w, "pos", oppId, pos, key, "szn");
    return {
      key, label: NBA_STATS.find((s) => s.key === key)?.long ?? ({ oreb: "Off rebounds", fta: "Free throw attempts" } as Record<string, string>)[key] ?? key,
      player: v, playerPct: pct(v, vals), playerRank: vals.filter((x) => x > v).length + 1,
      def: d, defPct: pct(d, dvals), defRank: dvals.filter((x) => x < d).length + 1,
    };
  });
  return { pos, axes, pool: pool.length, teams: teams.length };
}

/** The games behind one team's DvP row, newest first, in the same window: each opposing player from the group and his line. */
export async function getDvpGames(by: DvpGroupBy, group: string, teamId: string, window: Window): Promise<DvpGameRow[]> {
  const w = await world();
  const n = window === "l10" ? 10 : window === "l5" ? 5 : Infinity;
  const out: DvpGameRow[] = [];
  for (const g of w.teamGamesNow[teamId] ?? []) {
    if (out.length >= n) break;
    const rows = w.rowsByGame.get(g.gi);
    if (!rows?.length) continue;
    const mine = rows.filter((r) => r.team !== teamId && (by === "pos" ? (w.players[r.pid]?.position ?? "F") === group : (w.style[r.pid] ?? "wing") === group));
    const total: Record<string, number> = {};
    for (const r of mine) for (const [k, v] of Object.entries(r.stats)) if (typeof v === "number") total[k] = (total[k] ?? 0) + v;
    out.push({
      gameId: g.id, date: g.date, oppId: g.opp, home: g.home, score: `${g.ts_}-${g.os}`, total,
      players: mine.map((r) => ({ id: r.pid, name: w.players[r.pid]?.name ?? r.pid, slug: w.players[r.pid]?.slug, stats: r.stats as Record<string, number> }))
        .sort((a, b) => (b.stats.min ?? 0) - (a.stats.min ?? 0)),
    });
  }
  return out;
}
