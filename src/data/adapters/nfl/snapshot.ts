import type { GameWeather } from "@/lib/weather";
/*
 * NFL data from public/data/nfl.json, built every hour by scripts/build-nfl.mjs from nflverse:
 * weekly box scores for skill players (QB, RB, WR, TE), snap shares, the schedule with its
 * consensus lines, rosters and the official injury report.
 *
 * What the source does not have, and how it is handled:
 * - Player prop lines: model lines with the model's fair odds, labelled, as for basketball.
 * - Defenders and tracking data: not shown.
 * - "Minutes" are offensive snap share in per cent.
 */
import type { Returning,
  Absence, BoxLine, BoxMissing, Defender, DepthChart, DepthPlayer, DepthPos, DvpGameRow, DvpGroupBy, DvpRow, DvpTeamRow, Game, GameBox, GameLogEntry, GameOdds, MatchupMetric, MatchupStat,
  InjuryReport, InjuryStatus, Player, PlayerDetail, Prop, RankingRow, SimilarRow, Slate, StatLine, StatWebData, Team, WebAxis, TeamContext, Trait,
} from "../../types";
import { statsFromTable } from "../../types";
import { fairOdds, lineProbs, modelLine, summarise, type GameRecord } from "@/stats/engine";
import { bySeason, side, verdict, type Impact, type ImpactGame, type MateShift } from "@/stats/impact";
import { hitRates } from "../../derive";
import { slugify } from "../nba/snapshot";
import { gradeProp, type GradeInput } from "@/stats/grade";
import { DVP_FOR, NFL_DEF, NFL_DVP_STATS, NFL_MARKETS, NFL_MARKET_MAP, NFL_STATS, POS_STATS, nflEligible, scrimmageTds } from "./markets";

/* ---------------------------------------------------------------- file format */

type RawGame = [
  string, number, number, string, number, string, string, number | null, number | null, number | null, number | null,
  number | null, number | null, string | null, string | null, number | null, number | null, string | null,
  string | null, string | null, number | null, number | null, number | null, number | null, number | null, number | null,
];
interface Raw {
  /** Per game index and player: [Q1 rec, rec yds, rush yds, pass yds, then the same for the first half]. */
  periods?: Record<string, Record<string, number[]>>;
  /** game id -> [temp C, rain mm, top rain chance %, top wind km/h, top gust km/h, worst WMO code] */
  weather?: Record<string, [number, number, number | null, number, number, number]>;
  v: number;
  generatedAt: string;
  source: string;
  season: number;
  teams: [string, string, string, string, string, string, string, string][];
  players: Record<string, [string, string, string, string | null, number | null, string | null, number | null, number | null]>;
  games: RawGame[];
  rowKeys: string[];
  rows: (string | number | null)[][];
  injuries: Record<string, [string, string, string, number]>;
  injWeeks?: Record<string, Record<string, [string, string]>>;
  /** The live report (scripts/build-nfl-injuries.mjs), joined in by world(). */
  live?: LiveReport | null;
  /** [game index, receiver, offence, defence, air yards, direction 0 left 1 middle 2 right, caught, yards, td, yards to goal, first read 1/0/null] */
  targets?: [number, string, string, string, number | null, number | null, number, number, number, number | null, number | null, (number | null)?][];
  /** [game index, rusher, offence, defence, yards, yards to goal, td] */
  /** [game, rusher, offence, defence, yards, yards to goal, td, lane 0-4 (left end to right end) | null, flags: 1 scramble, 2 first down, 4 box 7+, 8 charted]. */
  carries?: [number, string, string, string, number, number | null, number, (number | null)?, number?][];
}

/** status: Out, Doubtful, Questionable, IR or Suspended. `back`: cleared after an injury. */
interface LiveReport {
  v: number; generatedAt: string; season: number;
  players: Record<string, [string, string, string, string, string | null]>;
  back: Record<string, [string, string]>;
}

/* ---------------------------------------------------------------- world */

export const NFL_POSITIONS = ["QB", "RB", "WR", "TE", "DL", "LB"];
export const NFL_POSITION_GROUPS = [{ key: "QB", label: "Quarterbacks" }, { key: "RB", label: "Running backs" }, { key: "WR", label: "Receivers" }, { key: "TE", label: "Tight ends" }];
export const NFL_STYLE_GROUPS = [
  { key: "rb1", label: "Lead backs" }, { key: "rb2", label: "Other backs" },
  { key: "wr1", label: "WR1s" }, { key: "wr2", label: "Other receivers" }, { key: "te1", label: "Lead tight ends" },
];
const DAY = 86400000;

interface BoxRow { pid: string; team: string; stats: StatLine; starter: boolean }
interface TeamGame {
  gi: number; id: string; date: string; ts: number; week: number; opp: string; home: boolean; ts_: number; os: number;
  current: boolean; post: boolean; spread: number | null; total: number | null; rest: number | null;
}
interface World {
  now: number;
  generatedAt: string;
  season: number;
  teams: Record<string, Team>;
  /** Stadium by home team. */
  venues: Record<string, string>;
  players: Record<string, Player>;
  status: Record<string, string | null>;
  bySlug: Record<string, string>;
  raw: Raw;
  records: Record<string, GameRecord[]>;
  logs: Record<string, GameLogEntry[]>;
  teamGamesNow: Record<string, TeamGame[]>;
  playedIn: Map<number, Set<string>>;
  rowsByGame: Map<number, BoxRow[]>;
  gameIx: Map<string, TeamGame[]>;
  standings: Record<string, { w: number; l: number; t: number; pf: number; pa: number; gp: number }>;
  games: Game[];
  week: number | null;
  report: InjuryReport | null;
  /** Cleared to play after time on the report: back in the props even without a recent game. */
  back: Map<string, { injury: string; date: string }>;
  allowed: Record<DvpGroupBy, Record<string, Record<string, StatLine[]>>>;
  /** Role within his team: rb1, wr1, te1 and so on. */
  style: Record<string, string>;
  props: Prop[];
}

const avg = (n: number[]) => (n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0);
const sd = (n: number[]) => { const m = avg(n); return Math.sqrt(avg(n.map((x) => (x - m) ** 2))); };
const round1 = (n: number) => Math.round(n * 10) / 10;
const posOf = (p: string) => (p === "FB" ? "RB" : NFL_POSITIONS.includes(p) ? p : "WR");
const height = (inches: number | null) => (inches ? `${Math.floor(inches / 12)}'${inches % 12}"` : "");
const etHour = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" });
/** American odds to decimal. */
const dec = (a: number | null) => (a == null || a === 0 ? null : Math.round((a > 0 ? 1 + a / 100 : 1 + 100 / -a) * 100) / 100);
const STATUS: Record<string, InjuryStatus> = { Out: "Out", Doubtful: "Doubtful", Questionable: "Questionable" };
/** Off the active roster: injured reserve, practice squad, cut, retired and so on. */
const INACTIVE = new Set(["RES", "INA", "CUT", "RET", "DEV", "EXE", "TRC", "TRT"]);

/** Fixed domes are indoors whatever the forecast; a blank roof on an upcoming game is a retractable one. */
function gameWeather(raw: Raw, g: Raw["games"][number]): GameWeather | undefined {
  // Played games say how the roof was: "closed" or "open" for a retractable one on the day.
  const roof: GameWeather["roof"] = g[13] === "dome" || g[13] === "closed" ? "dome" : g[13] === "outdoors" || g[13] === "open" ? "open" : "retractable";
  const x = raw.weather?.[g[0]];
  if (!x) return roof === "dome" ? { temp: 0, rain: 0, chance: 0, wind: 0, gust: 0, code: 0, roof } : undefined;
  return { temp: x[0], rain: x[1], chance: x[2] ?? (x[1] >= 0.5 ? 100 : 0), wind: x[3], gust: x[4], code: x[5], roof };
}

function build(raw: Raw): World {
  const now = Date.now();
  const teams: Record<string, Team> = {};
  for (const [abbr, name, nick, , , , logo, logo2] of raw.teams) {
    teams[abbr] = { id: abbr, abbr, name: nick, city: name.replace(` ${nick}`, ""), logo, logoAlt: logo2 };
  }
  const k = Object.fromEntries(raw.rowKeys.map((key, i) => [key, i + 4]));

  // Schedules, both seasons. Played games only.
  const teamGames: Record<string, TeamGame[]> = {};
  const venues: Record<string, string> = {};
  raw.games.forEach((g, gi) => {
    const [id, season, week, type, ts, home, away, hs, as, spread, total] = g;
    if (g[17] && season === raw.season) venues[home] = g[17];
    if (hs == null || as == null) return;
    const date = new Date(ts * 1000).toISOString();
    for (const [team, opp, isHome] of [[home, away, true], [away, home, false]] as const) {
      (teamGames[team] ??= []).push({
        gi, id, date, ts, week, opp, home: isHome, ts_: isHome ? hs : as, os: isHome ? as : hs, current: season === raw.season, post: type !== "REG",
        spread: spread == null ? null : isHome ? spread : -spread, total, rest: null,
      });
    }
  });
  const tgIndex = new Map<string, TeamGame>();
  for (const [team, list] of Object.entries(teamGames)) {
    list.sort((a, b) => b.ts - a.ts);
    list.forEach((g, i) => {
      const prev = list[i + 1];
      const rest = prev ? Math.round((g.ts - prev.ts) / 86400) - 1 : null;
      g.rest = rest !== null && rest <= 30 ? Math.max(0, rest) : null;
      tgIndex.set(`${team}|${g.gi}`, g);
    });
  }
  const gameIx: World["gameIx"] = new Map();
  for (const list of Object.values(teamGames)) for (const g of list) { const a = gameIx.get(g.id) ?? []; a.push(g); gameIx.set(g.id, a); }
  const teamGamesNow = Object.fromEntries(Object.entries(teamGames).map(([t, l]) => [t, l.filter((g) => g.current)]));

  // Box rows. Snap share stands in for minutes; when the week's snap counts aren't out yet, his usual share does.
  const rowsByGame: World["rowsByGame"] = new Map();
  const playedIn: World["playedIn"] = new Map();
  const snapsOf = new Map<string, number[]>();
  for (const r of raw.rows) if (r[k.snap] != null) { const a = snapsOf.get(r[1] as string) ?? []; a.push(r[k.snap] as number); snapsOf.set(r[1] as string, a); }
  for (const r of raw.rows) {
    const gi = r[0] as number, pid = r[1] as string;
    const stats: StatLine = {};
    for (const key of raw.rowKeys) stats[key] = (r[k[key]] as number | null) ?? 0;
    stats.min = (r[k.snap] as number | null) ?? Math.round(avg(snapsOf.get(pid) ?? [0]));
    stats.td = scrimmageTds(stats);
    stats.yds = stats.ryd + stats.recyd;
    // First quarter and half, where play-by-play covers the game.
    const per = raw.periods?.[String(gi)];
    if (per) {
      const q = per[pid] ?? [0, 0, 0, 0, 0, 0, 0, 0];
      [stats.q1rec, stats.q1recyd, stats.q1ryd, stats.q1pyd, stats.h1rec, stats.h1recyd, stats.h1ryd, stats.h1pyd] = q;
    }
    const row = { pid, team: r[2] as string, stats, starter: r[3] === 1 };
    if (!rowsByGame.has(gi)) rowsByGame.set(gi, []);
    rowsByGame.get(gi)!.push(row);
    if (!playedIn.has(gi)) playedIn.set(gi, new Set());
    playedIn.get(gi)!.add(pid);
  }

  const records: World["records"] = {};
  for (const [gi, rows] of rowsByGame) {
    for (const row of rows) {
      const tg = tgIndex.get(`${row.team}|${gi}`);
      if (!tg) continue;
      (records[row.pid] ??= []).push({
        id: tg.id, date: tg.date, season: tg.current ? "current" : "last", postseason: tg.post,
        teamId: row.team, opp: tg.opp, home: tg.home, win: tg.ts_ > tg.os, margin: tg.ts_ - tg.os,
        teamScore: tg.ts_, oppScore: tg.os, minutes: Math.round(row.stats.min), starter: row.starter, rest: tg.rest,
        venue: tg.home ? row.team : tg.opp, tipHour: Number(etHour.format(new Date(tg.ts * 1000))) % 24,
        total: tg.total, spread: tg.spread, stats: row.stats, weather: gameWeather(raw, raw.games[gi]),
        withIds: rows.filter((x) => x.team === row.team && x.pid !== row.pid).map((x) => x.pid),
      });
    }
  }
  const logs: World["logs"] = {};
  for (const [pid, list] of Object.entries(records)) {
    list.sort((a, b) => b.date.localeCompare(a.date));
    logs[pid] = list.filter((g) => g.season === "current").map((g) => ({
      date: g.date, opponentId: g.opp, home: g.home, result: g.win ? "W" : "L", teamScore: g.teamScore, oppScore: g.oppScore, minutes: g.minutes, stats: g.stats,
    }));
  }

  const players: Record<string, Player> = {};
  const status: Record<string, string | null> = {};
  const bySlug: Record<string, string> = {};
  for (const [pid, [name, pos, team, head, num, st, ht]] of Object.entries(raw.players)) {
    const s = (records[pid] ?? []).filter((g) => g.season === "current").slice(0, 4);
    let slug = slugify(name);
    if (bySlug[slug]) slug = `${slug}-${pid.replace(/\D/g, "")}`;
    bySlug[slug] = pid;
    status[pid] = st;
    players[pid] = {
      id: pid, name, teamId: team, position: posOf(pos), height: height(ht), heightCm: ht ? Math.round(ht * 2.54) : null, number: num ?? 0,
      role: s.length && s.filter((g) => g.starter).length >= s.length / 2 ? "starter" : "bench", slug, photo: head, photoAlt: null,
    };
  }

  // Role within his team for the style groups: lead back by carries, WR1 by targets, lead TE by snaps.
  const style: Record<string, string> = {};
  const byTeamPos = new Map<string, { id: string; v: number }[]>();
  for (const p of Object.values(players)) {
    const log = (logs[p.id] ?? []).filter((g) => records[p.id]?.find((r) => r.date === g.date)?.teamId === p.teamId);
    if (log.length < 2 || p.position === "QB" || NFL_DEF.has(p.position)) continue;
    const v = avg(log.map((g) => (p.position === "RB" ? g.stats.car : p.position === "WR" ? g.stats.tgt : g.stats.min)));
    const key = `${p.teamId}|${p.position}`;
    byTeamPos.set(key, [...(byTeamPos.get(key) ?? []), { id: p.id, v }]);
  }
  for (const [key, list] of byTeamPos) {
    const pos = key.split("|")[1];
    list.sort((a, b) => b.v - a.v).forEach((x, i) => {
      style[x.id] = pos === "RB" ? (i === 0 ? "rb1" : "rb2") : pos === "WR" ? (i === 0 ? "wr1" : "wr2") : i === 0 ? "te1" : "te2";
    });
  }

  // What each defence allowed per game, by position and by role. This season.
  const allowed: World["allowed"] = { pos: {}, style: {} };
  const SUM_KEYS = [...raw.rowKeys, "min", "td", "yds"];
  for (const [team, list] of Object.entries(teamGamesNow)) {
    allowed.pos[team] = Object.fromEntries(NFL_POSITIONS.map((p) => [p, [] as StatLine[]]));
    allowed.style[team] = Object.fromEntries(NFL_STYLE_GROUPS.map((s) => [s.key, [] as StatLine[]]));
    for (const g of list) {
      const rows = rowsByGame.get(g.gi);
      if (!rows?.length) continue;
      const pos: Record<string, StatLine> = Object.fromEntries(NFL_POSITIONS.map((p) => [p, {}]));
      const sty: Record<string, StatLine> = Object.fromEntries(NFL_STYLE_GROUPS.map((s) => [s.key, {}]));
      for (const row of rows) {
        if (row.team === team) continue;
        const p = players[row.pid]?.position ?? "WR";
        const st = style[row.pid];
        for (const key of SUM_KEYS) {
          if (key === "min" || key === "snap" || key === "snaps" || key === "tshare") continue;
          pos[p][key] = (pos[p][key] ?? 0) + row.stats[key];
          if (st && sty[st]) sty[st][key] = (sty[st][key] ?? 0) + row.stats[key];
        }
        // Players with a real role (a quarter of the snaps), to turn the group's total into a figure per player.
        if ((row.stats.snap ?? 0) >= 25) pos[p]._n = (pos[p]._n ?? 0) + 1;
      }
      for (const p of NFL_POSITIONS) allowed.pos[team][p].push(pos[p]);
      for (const s of NFL_STYLE_GROUPS) allowed.style[team][s.key].push(sty[s.key]);
    }
  }

  // Standings this season.
  const standings: World["standings"] = {};
  for (const [team, list] of Object.entries(teamGamesNow)) {
    const reg = list.filter((g) => !g.post);
    standings[team] = {
      w: reg.filter((g) => g.ts_ > g.os).length, l: reg.filter((g) => g.ts_ < g.os).length, t: reg.filter((g) => g.ts_ === g.os).length,
      pf: reg.reduce((s, g) => s + g.ts_, 0), pa: reg.reduce((s, g) => s + g.os, 0), gp: reg.length,
    };
  }

  // This week's games still to play (or under way), earliest week first.
  const ahead = raw.games.filter((g) => g[1] === raw.season && g[7] == null && g[4] * 1000 > now - 5 * 3600000);
  const week = ahead.length ? Math.min(...ahead.map((g) => g[2])) : null;
  const games: Game[] = ahead.filter((g) => g[2] === week).sort((a, b) => a[4] - b[4]).map((g) => ({
    id: g[0], sport: "nfl", startsAt: new Date(g[4] * 1000).toISOString(), homeId: g[5], awayId: g[6], venue: g[17] ?? "",
    weather: gameWeather(raw, g),
  }));

  // The live report when there is a fresh one; otherwise the weekly report, when it is this week's.
  let report: InjuryReport | null = null;
  const back = new Map<string, { injury: string; date: string }>();
  const live = raw.live && raw.live.season === raw.season && now - Date.parse(raw.live.generatedAt) < 9 * DAY ? raw.live : null;
  if (live) {
    const list: InjuryReport["players"] = {};
    const filed = new Set<string>();
    for (const [pid, [st, inj, note]] of Object.entries(live.players)) {
      if (!players[pid]) continue;
      const long = st === "IR" || st === "Suspended";
      // IR and suspensions mean he is off the active roster too.
      if (long) status[pid] = "RES";
      else if (INACTIVE.has(status[pid] ?? "")) status[pid] = "ACT"; // listed for the game: back on the roster
      const tag = st === "IR" ? `IR${inj ? `: ${inj}` : ""}` : st === "Suspended" ? "Suspended" : inj;
      list[pid] = { status: long ? "Out" : (st as InjuryStatus), reason: [tag || st, note && note.length > 25 ? note : ""].filter(Boolean).join(". "), short: tag || st };
      filed.add(players[pid].teamId);
    }
    // Back: cleared lately after being out (on a reserve list, or ruled out on one of the last four weekly reports).
    const weeksNow = Object.keys(raw.injWeeks ?? {}).map(Number).sort((x, y) => y - x).slice(0, 4);
    const wasOut = (pid: string) => INACTIVE.has(status[pid] ?? "") || weeksNow.some((wk) => ["Out", "Doubtful"].includes(raw.injWeeks?.[String(wk)]?.[pid]?.[0] ?? ""));
    for (const [pid, [inj, date]] of Object.entries(live.back)) {
      if (!players[pid] || list[pid] || now - Date.parse(date) > 10 * DAY || !wasOut(pid)) continue;
      back.set(pid, { injury: inj, date });
      // Activated: the weekly roster file can still say reserve list.
      if (INACTIVE.has(status[pid] ?? "")) status[pid] = "ACT";
    }
    const d = new Date(live.generatedAt);
    report = { report: `Updated ${d.toLocaleDateString("en-AU", { day: "numeric", month: "short" })}`, players: list, teams: [...filed] };
  } else {
    const repWeek = Math.max(0, ...Object.values(raw.injuries).map((x) => x[3]));
    if (week != null && repWeek === week) {
      const list: InjuryReport["players"] = {};
      const filed = new Set<string>();
      for (const [pid, [st, inj]] of Object.entries(raw.injuries)) {
        const s = STATUS[st];
        if (!s || !players[pid]) continue;
        list[pid] = { status: s, reason: inj || "Not listed", short: inj || s };
        filed.add(players[pid].teamId);
      }
      report = { report: `Week ${week}`, players: list, teams: [...filed] };
    }
  }

  const w: World = {
    now, generatedAt: raw.generatedAt, season: raw.season, teams, venues, players, status, bySlug, raw, records, logs, teamGamesNow, playedIn, rowsByGame, gameIx,
    standings, games, week, report, back, allowed, style, props: [],
  };
  w.props = buildProps(w);
  return w;
}

/* ---------------------------------------------------------------- defence */

type Window = "szn" | "l10" | "l5";
/** What a defence allowed each player of the position with a real role, not the position's combined total. */
function allowedEach(w: World, team: string, group: string, stat: string) {
  const list = w.allowed.pos[team]?.[group] ?? [];
  const n = list.reduce((a, s) => a + (s._n ?? 0), 0);
  return n ? list.reduce((a, s) => a + (s[stat] ?? 0), 0) / n : 0;
}
function allowedAvg(w: World, by: DvpGroupBy, team: string, group: string, stat: string, window: Window) {
  const list = w.allowed[by][team]?.[group] ?? [];
  const n = window === "l10" ? 10 : window === "l5" ? 5 : list.length;
  return avg(list.slice(0, n).map((s) => s[stat] ?? 0));
}
const rankCache = new WeakMap<World, Map<string, Map<string, number>>>();
/** Rank 1 allows the least (toughest). */
function dvpRank(w: World, team: string, group: string, stat: string, window: Window = "szn", by: DvpGroupBy = "pos") {
  let cache = rankCache.get(w);
  if (!cache) { cache = new Map(); rankCache.set(w, cache); }
  const ck = `${by}|${group}|${stat}|${window}`;
  let ranks = cache.get(ck);
  if (!ranks) {
    const vals = Object.keys(w.allowed[by]).map((t) => [t, allowedAvg(w, by, t, group, stat, window)] as const);
    ranks = new Map(vals.map(([t, v]) => [t, vals.filter(([, x]) => x < v).length + 1]));
    cache.set(ck, ranks);
  }
  return ranks.get(team) ?? 16;
}
function leagueAllowed(w: World, by: DvpGroupBy, group: string, stat: string, window: Window) {
  return avg(Object.keys(w.allowed[by]).map((t) => allowedAvg(w, by, t, group, stat, window)));
}

/* ---------------------------------------------------------------- props */

const STAT_KEYS = ["dsk", "qbh", "tkl", "tfl", "min", "snaps", "cmp", "att", "pyd", "ptd", "int", "sk", "car", "ryd", "rtd", "rec", "tgt", "recyd", "rectd", "fuml", "fpts", "airyd", "tshare", "td", "yds"];
function averages(list: { stats: StatLine }[]): StatLine {
  return Object.fromEntries(STAT_KEYS.map((key) => [key, avg(list.map((g) => g.stats[key] ?? 0))]));
}
const pts = (w: World, t: string) => { const s = w.standings[t]; return s?.gp ? s.pf / s.gp : 22; };

/** Who can play this week: on the active roster, not ruled out, and part of the team lately (or just back from injury).
 * Questionable and doubtful players keep their props; out, IR and suspended players lose them. */
function activeRoster(w: World, team: string) {
  const recent = (w.teamGamesNow[team] ?? []).slice(0, 3).map((g) => w.playedIn.get(g.gi) ?? new Set<string>());
  return Object.values(w.players).filter((p) => {
    if (p.teamId !== team || INACTIVE.has(w.status[p.id] ?? "")) return false;
    const inj = w.report?.players[p.id];
    if (inj?.status === "Out") return false;
    const mine = (w.records[p.id] ?? []).filter((g) => g.season === "current" && g.teamId === team);
    if (mine.length < 2) return false;
    return recent.length === 0 || recent.some((s) => s.has(p.id)) || !!inj || w.back.has(p.id);
  });
}

function buildProps(w: World): Prop[] {
  const props: Prop[] = [];
  const nTeams = Math.max(1, Object.keys(w.allowed.pos).length);
  for (const game of w.games) {
    const raw = w.raw.games.find((g) => g[0] === game.id);
    const homeSpread = raw?.[9] ?? null, total = raw?.[10] ?? null;
    for (const [team, opp, home] of [[game.homeId, game.awayId, true], [game.awayId, game.homeId, false]] as const) {
      // Game script: points the lines expect from this team against what it usually scores.
      const spread = homeSpread == null ? null : home ? homeSpread : -homeSpread;
      const implied = total != null && spread != null ? (total - spread) / 2 : null;
      const script = implied ? Math.max(0.85, Math.min(1.15, implied / pts(w, team))) : 1;
      for (const pl of activeRoster(w, team)) {
        const log0 = w.logs[pl.id];
        const all = w.records[pl.id] ?? [];
        const s = averages(log0);
        for (const m of NFL_MARKETS) {
          if (!nflEligible(m.id, pl.position, s)) continue;
          const log = m.needs ? log0.filter((g) => g.stats[m.needs!] != null) : log0;
          if (m.needs && log.length < 3) continue;
          const vals = log.map((g) => m.value(g.stats));
          const yes = m.kind === "yesno";
          const l10 = avg(vals.slice(0, 10)), l5 = avg(vals.slice(0, 5)), szn = avg(vals);
          const oppRank = dvpRank(w, opp, pl.position, m.primaryStat);
          const lg = leagueAllowed(w, "pos", pl.position, m.primaryStat, "szn");
          const vsLeague = lg ? allowedAvg(w, "pos", opp, pl.position, m.primaryStat, "szn") / lg - 1 : 0;
          const matchup = 1 + Math.max(-0.15, Math.min(0.15, vsLeague * 0.5));
          const scr = m.id === "int" || m.id === "sk" ? 1 : yes ? script : Math.sqrt(script);
          let line = 0.5, projection: number, base = 0.5, pOver: number, push = 0;
          const spreadSd = Math.max(0.8, sd(vals));
          if (yes) {
            // Touchdowns: a Poisson rate from his scoring, blended with how often he has done it.
            // Sacks: games with a sack, counted as events; touchdowns: scrimmage touchdowns.
            const ev = (g: { stats: StatLine }) => (m.id === "dsk" ? (g.stats.dsk > 0 ? Math.max(1, g.stats.dsk) : 0) : g.stats.td);
            const rate = (0.6 * avg(log.slice(0, 8).map(ev)) + 0.4 * avg(log.map(ev))) * matchup * scr;
            const pPois = m.id === "atd" || m.id === "dsk" ? 1 - Math.exp(-rate) : 1 - Math.exp(-rate) * (1 + rate);
            const emp = (vals.filter((v) => v > 0).length + 1) / (vals.length + 2);
            pOver = 0.65 * pPois + 0.35 * emp;
            projection = pOver;
          } else {
            line = modelLine(vals, log.map((g) => g.stats.min ?? 0), 1 + (matchup - 1) * 0.6);
            projection = (0.45 * l10 + 0.35 * szn + 0.2 * l5) * matchup * scr * (home ? 1.01 : 0.99);
            let probs = lineProbs(vals, projection, spreadSd, line);
            // Sanity: a book's line can't sit far off a sound projection. If either side is under about 36%, step it closer.
            const step = line >= 30 ? 5 : line >= 10 ? 2 : 1;
            for (let k = 0; k < 4 && (probs.over < 0.36 || probs.under < 0.36); k++) {
              const next = probs.over < 0.36 ? line - step : line + step;
              if (next < 0.5) break;
              line = next;
              probs = lineProbs(vals, projection, spreadSd, line);
            }
            pOver = probs.over; push = probs.push;
            base = (vals.filter((v) => v > line).length + 1) / (vals.length + 2);
          }
          const pUnder = Math.max(0, 1 - pOver - push);
          const edge = yes || m.noValue ? 0 : pOver - base;
          const over = fairOdds(pOver, push), under = fairOdds(pUnder, push);
          const last10 = log.slice(0, 10).reverse().map((g) => {
            const v = m.value(g.stats);
            return { value: v, hit: v > line, date: g.date, opp: w.teams[g.opponentId]?.abbr ?? "" };
          });
          const h2hVals = all.filter((g) => g.opp === opp && (!m.needs || g.stats[m.needs] != null)).map((g) => m.value(g.stats));
          const sum = summarise(vals, line);
          const gIn: Omit<GradeInput, "side" | "pSide"> = {
            line, vals, yes, projection: yes ? undefined : projection, mins: log.map((g) => g.stats.min ?? 0), minsUnit: "snaps",
            oppRank, nTeams, oppRankL10: dvpRank(w, opp, pl.position, m.primaryStat, "l10"), h2h: h2hVals,
            oppAbbr: w.teams[opp]?.abbr, posName: (NFL_POSITION_GROUPS.find((x) => x.key === pl.position)?.label ?? "his position").toLowerCase(),
            statName: m.short, allowed: m.parent ? undefined : allowedAvg(w, "pos", opp, pl.position, m.primaryStat, "szn"), vsLeague,
          };
          const grades = { over: gradeProp({ ...gIn, side: "over", pSide: pOver }), under: gradeProp({ ...gIn, side: "under", pSide: pUnder }) };
          props.push({
            id: `${game.id}:${pl.id}:${m.id}`, sport: "nfl", playerId: pl.id, gameId: game.id, marketId: m.id,
            line, book: "model", over, under,
            prices: [{ book: "model", line, over, under, openLine: line, openOver: over, openUnder: under, openedAt: w.generatedAt, updatedAt: w.generatedAt }],
            l10: last10, hits: last10.filter((x) => x.hit).length,
            h2h: { n: h2hVals.length, rate: h2hVals.length ? h2hVals.filter((v) => v > line).length / h2hVals.length : 0 },
            streak: sum.streak ? (sum.streak.side === "over" ? sum.streak.count : sum.streak.side === "under" ? -sum.streak.count : 0) : 0,
            diff: round1(l10 - line), rates: hitRates(vals, line), games: vals.length,
            recent: log.slice(0, 20).reverse().map((g) => ({ value: m.value(g.stats), date: g.date, opp: w.teams[g.opponentId]?.abbr ?? "", home: g.home })),
            grade: grades.over.grade, grades, oppRank,
            projection: yes ? pOver : round1(projection), sd: spreadSd, pOver, edge,
            lean: edge > 0.04 ? "over" : edge < -0.04 ? "under" : "none",
          });
        }
      }
    }
  }
  return props;
}

/* ---------------------------------------------------------------- loading */

/** Stadium names by home team, once the data has loaded. */
export const nflVenues: Record<string, string> = {};
let worldP: Promise<World> | null = null;
function world(): Promise<World> {
  const live = fetch(`${import.meta.env.BASE_URL}data/nfl-injuries.json`, { cache: "no-cache" })
    .then((r) => (r.ok ? (r.json() as Promise<LiveReport>) : null)).catch(() => null);
  worldP ??= fetch(`${import.meta.env.BASE_URL}data/nfl.json`, { cache: "no-cache" })
    .then((res) => {
      if (!res.ok) throw new Error("No NFL data yet. It refreshes every hour.");
      return res.json() as Promise<Raw>;
    })
    .then(async (raw) => { raw.live = await live; return raw; })
    .then((raw) => { const w = build(raw); Object.assign(nflVenues, w.venues); return w; });
  worldP.catch(() => { worldP = null; });
  return worldP;
}

/* ---------------------------------------------------------------- public API */

export async function getSlate(): Promise<Slate> {
  const w = await world();
  return { sport: "nfl", games: w.games, teams: w.teams, players: w.players, props: w.props.filter((p) => !NFL_MARKET_MAP[p.marketId]?.cardOnly), cardProps: w.props.filter((p) => !!NFL_MARKET_MAP[p.marketId]?.parent), generatedAt: w.generatedAt, source: "nflverse", season: String(w.season) };
}

export async function resolvePlayer(slugOrId: string): Promise<string | null> {
  const w = await world();
  return w.bySlug[slugOrId] ?? (w.players[slugOrId] ? slugOrId : null);
}

export async function getPlayerDetail(playerId: string, gameId?: string): Promise<PlayerDetail | null> {
  const w = await world();
  const player = w.players[playerId];
  if (!player) return null;
  const mine = w.games.filter((g) => g.homeId === player.teamId || g.awayId === player.teamId);
  // On a bye or after the season: his team's next scheduled game, else the last one, so the page still opens.
  let game = mine.find((g) => g.id === gameId) ?? mine[0];
  if (!game) {
    const next = w.raw.games.filter((g) => (g[5] === player.teamId || g[6] === player.teamId) && g[7] == null).sort((a, b) => a[4] - b[4])[0]
      ?? w.raw.games.filter((g) => g[5] === player.teamId || g[6] === player.teamId).sort((a, b) => b[4] - a[4])[0];
    if (!next) return null;
    game = { id: next[0], sport: "nfl", startsAt: new Date(next[4] * 1000).toISOString(), homeId: next[5], awayId: next[6], venue: next[17] ?? "", weather: gameWeather(w.raw, next) };
  }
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

export async function getOppRanks(position: string, stat: string): Promise<Record<string, number>> {
  const w = await world();
  return Object.fromEntries(Object.keys(w.allowed.pos).map((t) => [t, dvpRank(w, t, position, stat === "rry" ? "yds" : stat)]));
}

const DEPTH_ROWS: { pos: string; label: DepthPos; from: number }[] = [
  { pos: "QB", label: "QB", from: 0 }, { pos: "RB", label: "RB", from: 0 },
  { pos: "WR", label: "WR", from: 0 }, { pos: "WR", label: "WR", from: 3 }, { pos: "TE", label: "TE", from: 0 },
];
/**
 * Depth chart from the team's last three games: at each position, most snaps first. Projected snap
 * share is his recent average. Anyone ruled out on this week's report, or missing the last two games
 * while on it, is listed as out.
 */
export async function getDepthChart(teamId: string, gameId?: string): Promise<DepthChart> {
  const w = await world();
  const tg = w.teamGamesNow[teamId] ?? [];
  const last = tg.slice(0, 3);
  interface Cand { id: string; pos: string; starts: number; played: number; missed: number; snap: number }
  const cands = new Map<string, Cand>();
  for (const g of last) {
    for (const r of (w.rowsByGame.get(g.gi) ?? []).filter((x) => x.team === teamId)) {
      const p = w.players[r.pid];
      if (!p || p.teamId !== teamId) continue;
      const c = cands.get(r.pid) ?? { id: r.pid, pos: p.position, starts: 0, played: 0, missed: 0, snap: 0 };
      c.played++; c.snap += r.stats.min; if (r.starter) c.starts++;
      cands.set(r.pid, c);
    }
  }
  for (const c of cands.values()) {
    c.snap /= Math.max(1, c.played);
    for (const g of tg) { if (w.playedIn.get(g.gi)?.has(c.id)) break; c.missed++; }
  }
  const isOut = (c: Cand) => INACTIVE.has(w.status[c.id] ?? "") || w.report?.players[c.id]?.status === "Out" || (c.missed >= 2 && !w.report?.players[c.id] && !w.back.has(c.id));
  const all = [...cands.values()];
  const out = all.filter((c) => isOut(c) && c.snap >= 25);
  const view = (c: Cand): DepthPlayer => ({ id: c.id, min: Math.round(c.snap), starts: c.starts, played: c.played, missed: c.missed });
  const byPos = (pos: string) => all.filter((c) => c.pos === pos && !isOut(c)).sort((a, b) => b.snap - a.snap);
  const slots = DEPTH_ROWS.map((r) => {
    const list = byPos(r.pos).slice(r.from, r.from + 3);
    return list.length ? { position: r.label, starter: view(list[0]), bench: list.slice(1).map(view) } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x);
  const g = gameId ? w.raw.games.find((x) => x[0] === gameId) : undefined;
  const spread = g?.[9] == null ? null : g[5] === teamId ? g[9] : -g[9];
  return { slots, others: [], out: out.sort((a, b) => b.snap - a.snap).map((c) => ({ ...view(c), min: 0 })), spread, estimated: false, blowout: false };
}

/**
 * Players back for the next game after missing two or more straight: cleared off the report lately, or listed as
 * questionable or doubtful (not ruled out) after the absence.
 */
export async function getReturning(): Promise<Record<string, Returning>> {
  const w = await world();
  const playing = new Set(w.games.flatMap((g) => [g.homeId, g.awayId]));
  const out: Record<string, Returning> = {};
  for (const p of Object.values(w.players)) {
    if (!playing.has(p.teamId) || INACTIVE.has(w.status[p.id] ?? "")) continue;
    const inj = w.report?.players[p.id];
    const bk = w.back.get(p.id);
    if (inj?.status === "Doubtful" || (!bk && inj?.status !== "Questionable")) continue;
    let games = 0;
    for (const g of (w.teamGamesNow[p.teamId] ?? []).filter((x) => x.current)) {
      if (w.playedIn.get(g.gi)?.has(p.id)) break;
      games++;
    }
    const mine = (w.records[p.id] ?? []).filter((g) => g.season === "current" && g.teamId === p.teamId);
    if (games < 2 || mine.length < 2) continue;
    out[p.id] = { games, short: bk?.injury || inj?.short || null, status: inj?.status === "Questionable" ? inj.status : null };
  }
  return out;
}

export async function getInjuryReport(): Promise<InjuryReport | null> {
  return (await world()).report;
}

export async function getInjuryImpact(teamId: string, playerId: string): Promise<Impact | null> {
  const w = await world();
  const mine = (w.records[playerId] ?? []).filter((g) => g.teamId === teamId && !g.postseason);
  if (!mine.length) return null;
  const joined = mine[mine.length - 1].date;
  const games = new Map<string, ImpactGame>();
  for (const [team, list] of [[teamId, [...(w.teamGamesNow[teamId] ?? [])]]] as const) {
    void team;
    for (const g of list) if (!g.post && g.date >= joined) games.set(g.id, { id: g.id, season: "current", date: g.date, for: g.ts_, against: g.os, win: g.ts_ > g.os, draw: g.ts_ === g.os });
  }
  for (const p of Object.values(w.players)) {
    if (p.teamId !== teamId) continue;
    for (const g of w.records[p.id] ?? []) {
      if (g.teamId !== teamId || g.postseason || g.date < joined || games.has(g.id)) continue;
      games.set(g.id, { id: g.id, season: g.season, date: g.date, for: g.teamScore, against: g.oppScore, win: g.win, draw: g.teamScore === g.oppScore });
    }
  }
  const played = new Map(mine.map((g) => [g.id, g]));
  const withG = [...games.values()].filter((g) => (played.get(g.id)?.minutes ?? 0) >= 25);
  const without = [...games.values()].filter((g) => !played.has(g.id));
  const cur = mine.filter((g) => g.season === "current");
  const base = cur.length >= 4 ? cur : mine;
  const a = averages(base);
  const pos = w.players[playerId]?.position ?? "WR";
  const line = pos === "QB" ? [["PASS YD", a.pyd], ["PASS TD", a.ptd], ["RUSH YD", a.ryd]] : pos === "RB" ? [["CAR", a.car], ["RUSH YD", a.ryd], ["REC", a.rec]] : [["TGT", a.tgt], ["REC", a.rec], ["REC YD", a.recyd]];
  const tier = (pos === "QB" && a.att >= 20) || a.min >= 70 || a.fpts >= 14 ? "key" : a.min >= 40 || a.fpts >= 7 ? "rotation" : "minor";
  const note = tier === "key" ? "Key player: most snaps and a big share of the offence" : tier === "rotation" ? "Regular: a steady share of snaps" : "Few snaps: little effect expected";
  const outIds = new Set(without.map((g) => g.id)), inIds = new Set(withG.map((g) => g.id));
  const mates: MateShift[] = [];
  for (const m of Object.values(w.players)) {
    if (m.teamId !== teamId || m.id === playerId) continue;
    const ml = (w.records[m.id] ?? []).filter((g) => g.teamId === teamId && !g.postseason);
    const on = ml.filter((g) => inIds.has(g.id)), off = ml.filter((g) => outIds.has(g.id));
    if (on.length < 3 || off.length < 2 || avg(ml.map((g) => g.minutes)) < 30) continue;
    const v = (gs: GameRecord[]) => avg(gs.map((g) => g.stats.fpts ?? 0));
    mates.push({ id: m.id, stat: "FPTS", with: round1(v(on)), without: round1(v(off)), delta: round1(v(off) - v(on)), games: off.length });
  }
  const sw = side(withG), so = side(without);
  return {
    role: { min: round1(a.min), line: [...line.map(([label, value]) => ({ label: label as string, value: round1(value as number) })), { label: "FPTS", value: round1(a.fpts) }], tier, note },
    with: sw, without: so, bySeason: bySeason(withG, without), mates: mates.sort((x, y) => y.delta - x.delta).slice(0, 4), verdict: verdict(sw, so, "pts"),
  };
}

/** A past game's box score for both teams and the regulars who missed it, with the report's reason that week. */
export async function getGameBox(gameId: string): Promise<GameBox | null> {
  const w = await world();
  const both = w.gameIx.get(gameId);
  if (!both?.length) return null;
  const g0 = both[0];
  const rows = w.rowsByGame.get(g0.gi) ?? [];
  const home = both.find((g) => g.home) ?? g0, away = both.find((g) => !g.home) ?? g0;
  const when = Date.parse(g0.date);
  const report = g0.current ? w.raw.injWeeks?.[String(g0.week)] : undefined;
  const ORDER: Record<string, number> = { QB: 0, RB: 1, WR: 2, TE: 3 };
  const sides: GameBox["sides"] = {};
  for (const tg of [home, away]) {
    const teamId = tg === home ? away.opp : home.opp;
    const players: BoxLine[] = rows.filter((r) => r.team === teamId)
      .map((r) => ({ playerId: r.pid, name: w.players[r.pid]?.name ?? "Unknown", position: w.players[r.pid]?.position ?? "", starter: r.starter, stats: r.stats }))
      .sort((a, b) => (ORDER[a.position] ?? 9) - (ORDER[b.position] ?? 9) || b.stats.min - a.stats.min);
    const played = new Set(players.map((p) => p.playerId));
    const missing: BoxMissing[] = [];
    for (const [pid, recs] of Object.entries(w.records)) {
      if (played.has(pid)) continue;
      const season = recs.filter((g) => g.season === (tg.current ? "current" : "last"));
      const forTeam = season.filter((g) => g.teamId === teamId);
      if (!forTeam.length || !forTeam.some((g) => Date.parse(g.date) < when)) continue;
      const later = season.filter((g) => Date.parse(g.date) > when);
      if (later.length && later[later.length - 1].teamId !== teamId) continue;
      const snap = avg(forTeam.map((g) => g.minutes));
      const e = report?.[pid];
      if (snap < 40 && !(e && e[0] === "Out")) continue;
      const name = w.players[pid]?.name;
      if (!name) continue;
      missing.push({ playerId: pid, name, mpg: round1(snap), status: e?.[0] ?? "Out", reason: e?.[1] || null });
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
    const log = (w.records[p.id] ?? []).filter((g) => g.season === "current" && g.teamId === teamId);
    if (log.length < 3) continue;
    const snap = avg(log.map((g) => g.minutes));
    if (snap < 40) continue;
    let missed = 0;
    for (const g of tg) {
      if (w.playedIn.get(g.gi)?.has(p.id)) break;
      if (Date.parse(g.date) < Date.parse(log[log.length - 1].date)) break;
      missed++;
    }
    if (!missed) continue;
    const played = new Set(log.map((g) => g.id));
    const impact: Absence["usageImpact"] = [];
    for (const mate of Object.values(w.players)) {
      if (mate.teamId !== teamId || mate.id === p.id || mate.position === "QB") continue;
      const ml = (w.records[mate.id] ?? []).filter((g) => g.season === "current" && g.teamId === teamId);
      const a = ml.filter((g) => played.has(g.id)), b = ml.filter((g) => !played.has(g.id));
      if (a.length < 2 || b.length < 1) continue;
      const delta = avg(b.map((g) => g.stats.tshare)) - avg(a.map((g) => g.stats.tshare));
      if (delta >= 2) impact.push({ playerId: mate.id, delta: round1(delta), games: b.length });
    }
    out.push({ playerId: p.id, missed, lastPlayed: log[0]?.date ?? null, minutes: round1(snap), usageImpact: impact.sort((x, y) => y.delta - x.delta).slice(0, 4) });
  }
  return out.sort((a, b) => b.minutes - a.minutes);
}

export async function getTeamContext(teamId: string, gameStartsAt: string): Promise<TeamContext> {
  const w = await world();
  const tg = w.teamGamesNow[teamId] ?? [];
  const st = w.standings[teamId];
  const rest = tg[0] ? Math.max(0, Math.round((Date.parse(gameStartsAt) - Date.parse(tg[0].date)) / DAY) - 1) : 6;
  const per = (t: string, f: "pf" | "pa") => { const s = w.standings[t]; return s?.gp ? s[f] / s.gp : 0; };
  const rank = (fn: (t: string) => number, highFirst: boolean) => {
    const mine = fn(teamId);
    return Object.keys(w.standings).filter((t) => (highFirst ? fn(t) > mine : fn(t) < mine)).length + 1;
  };
  return {
    teamId, record: st ? `${st.w}-${st.l}${st.t ? `-${st.t}` : ""}` : "0-0", restDays: rest, backToBack: rest <= 4,
    paceRank: rank((t) => per(t, "pf"), true), defRank: rank((t) => per(t, "pa"), false),
    last: tg.slice(0, 8).map((g) => ({ gameId: g.id, date: g.date, opponentId: g.opp, home: g.home, result: g.ts_ > g.os ? "W" : "L", score: `${g.ts_}-${g.os}` })),
  };
}

const dvpKeys = (group: string) => DVP_FOR[group] ?? NFL_DVP_STATS.map((s) => s.key);
export async function getDvp(teamId: string, pos: string): Promise<DvpRow[]> {
  const w = await world();
  return NFL_DVP_STATS.filter((s) => dvpKeys(pos).includes(s.key)).map(({ key, label }) => {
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
  return Object.fromEntries(NFL_DVP_STATS.map(({ key }) => {
    const lg = leagueAllowed(w, by, group, key, window);
    return [key, lg ? allowedAvg(w, by, teamId, group, key, window) / lg - 1 : 0];
  }));
}

/** All 32 defences against one position or role. "Pace" here is points allowed a game. */
export async function getDvpTable(by: DvpGroupBy, group: string, window: Window): Promise<DvpTeamRow[]> {
  const w = await world();
  const pa = (t: string) => { const list = (w.teamGamesNow[t] ?? []).slice(0, window === "l10" ? 10 : window === "l5" ? 5 : 99); return avg(list.map((g) => g.os)); };
  return Object.keys(w.allowed[by]).filter((t) => w.teams[t]).map((t) => ({
    teamId: t,
    games: Math.min(w.allowed[by][t][group]?.length ?? 0, window === "l10" ? 10 : window === "l5" ? 5 : Infinity),
    pace: round1(pa(t)),
    paceRank: Object.keys(w.allowed[by]).filter((x) => pa(x) > pa(t)).length + 1,
    stats: Object.fromEntries(NFL_DVP_STATS.map(({ key: stat }) => {
      const mine = allowedAvg(w, by, t, group, stat, window);
      const lg = leagueAllowed(w, by, group, stat, window);
      return [stat, { allowed: round1(mine), rank: dvpRank(w, t, group, stat, window, by), vsLeague: lg ? mine / lg - 1 : 0 }];
    })),
  }));
}

/** The source has no defensive player data. */
export async function getDefenders(_playerId: string, _oppId: string): Promise<Defender[]> {
  return [];
}

export async function getPlayerIndex(): Promise<{ id: string; gp: number; last: boolean; stats: StatLine }[]> {
  const w = await world();
  const out = [];
  for (const p of Object.values(w.players)) {
    const rec = (w.records[p.id] ?? []).filter((g) => !g.postseason);
    const cur = rec.filter((g) => g.season === "current");
    const use = cur.length ? cur : rec.filter((g) => g.season === "last");
    if (!use.length) continue;
    const a = averages(use);
    out.push({ id: p.id, gp: use.length, last: !cur.length, stats: Object.fromEntries(Object.entries(a).map(([key, v]) => [key, round1(v)])) });
  }
  return out;
}

/** This season's weekly reports for one player: week -> [status, injury] (injury may be blank). */
export async function getInjuryWeeks(playerId: string): Promise<{ season: number; weeks: Map<number, [string, string]> }> {
  const w = await world();
  const weeks = new Map<number, [string, string]>();
  for (const [wk, list] of Object.entries(w.raw.injWeeks ?? {})) if (list[playerId]) weeks.set(Number(wk), list[playerId]);
  // Fill weeks the weekly file has not caught up on from the daily history: each day counts for the team's next game.
  const hist = await dailyHistory();
  const team = w.players[playerId]?.teamId;
  if (hist && hist.season === w.season && team) {
    const sched = w.raw.games.filter((g) => g[1] === w.season && (g[5] === team || g[6] === team)).sort((a, b) => a[4] - b[4]);
    for (const [day, list] of Object.entries(hist.days).sort().reverse()) { // the last report before each game wins
      const e = list[playerId];
      if (!e) continue;
      const t = Date.parse(`${day}T12:00:00-05:00`) / 1000;
      const g = sched.find((x) => x[4] > t - 6 * 3600);
      if (!g || weeks.has(g[2])) continue;
      const st = e[0] === "IR" ? "Out" : e[0] === "Suspended" ? "Out" : e[0];
      weeks.set(g[2], [st, e[0] === "IR" ? `IR${e[1] ? `: ${e[1]}` : ""}` : e[1]]);
    }
  }
  return { season: w.season, weeks };
}

let histP: Promise<{ season: number; days: Record<string, Record<string, [string, string]>> } | null> | null = null;
function dailyHistory() {
  histP ??= fetch(`${import.meta.env.BASE_URL}data/nfl-injury-history.json`, { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return histP;
}

export async function getPlayedGameIds(playerId: string): Promise<Set<string>> {
  const w = await world();
  return new Set((w.records[playerId] ?? []).map((g) => g.id));
}

export async function getSimilar(playerId: string, oppId: string, position: string, marketId: string): Promise<SimilarRow[]> {
  const w = await world();
  const m = NFL_MARKET_MAP[marketId];
  if (!m) return [];
  const mine = avg((w.logs[playerId] ?? []).map((g) => m.value(g.stats)));
  const rows: (SimilarRow & { t: number })[] = [];
  for (const p of Object.values(w.players)) {
    if (p.id === playerId || p.position !== position || p.teamId === oppId) continue;
    const log = w.logs[p.id] ?? [];
    if (log.length < 3) continue;
    const theirs = avg(log.map((g) => m.value(g.stats)));
    if (m.kind === "ou" && (theirs < mine * 0.6 || theirs > mine * 1.5 || theirs < 0.5)) continue;
    log.forEach((g, i) => {
      if (g.opponentId !== oppId) return;
      const t = Date.parse(g.date);
      const daysAgo = Math.max(1, Math.round((w.now - t) / DAY));
      const before = log.slice(i + 1).map((x) => m.value(x.stats));
      const line = m.kind === "yesno" ? 0.5 : before.length >= 2 ? Math.max(0.5, Math.floor(avg(before)) + 0.5) : null;
      rows.push({ t, gameId: w.records[p.id]?.find((x) => x.date === g.date)?.id, playerId: p.id, daysAgo, minutes: g.minutes, value: m.value(g.stats), line, book: line === null ? null : "model", result: g.result, home: g.home });
    });
  }
  return rows.sort((a, b) => b.t - a.t).slice(0, 12).map(({ t: _t, ...rest }) => rest);
}

/** Per game this season, against his own position (4+ games and a regular share of snaps, or 15+ passes for QBs). */
export async function getRankings(playerId: string): Promise<RankingRow[]> {
  const w = await world();
  const me = w.players[playerId];
  if (!me) return [];
  const pool = Object.keys(w.logs).filter((id) => {
    const p = w.players[id], l = w.logs[id];
    if (p?.position !== me.position || l.length < 4) return false;
    return me.position === "QB" ? avg(l.map((g) => g.stats.att)) >= 15 : avg(l.map((g) => g.minutes)) >= 35;
  });
  if (!pool.includes(playerId)) pool.push(playerId);
  const avgs = new Map(pool.map((id) => [id, averages(w.logs[id] ?? [])]));
  const mine = avgs.get(playerId)!;
  const keys = (POS_STATS[me.position] ?? []).filter((x) => x !== "min");
  const long = (key: string) => NFL_STATS.find((s) => s.key === key)?.long ?? ({ tshare: "Target share %", airyd: "Air yards" } as Record<string, string>)[key] ?? key;
  return keys.map((key) => {
    const higherBetter = key !== "int";
    const vals = pool.map((id) => avgs.get(id)![key]);
    const rank = vals.filter((v) => (higherBetter ? v > mine[key] : v < mine[key])).length + 1;
    return { stat: key, label: long(key), value: round1(mine[key]), rank, of: pool.length };
  });
}

/** Strengths and weaknesses from fixed thresholds on this season's games, set per position. At most three of each. */
export async function getTraits(playerId: string): Promise<Trait[]> {
  const w = await world();
  const p = w.players[playerId];
  const games = (w.records[playerId] ?? []).filter((g) => g.season === "current" && !g.postseason);
  if (!p || games.length < 4) return [];
  const a = averages(games);
  const f1 = (x: number) => x.toFixed(1), f0 = (x: number) => x.toFixed(0);
  const snap3 = avg(games.slice(0, 3).map((g) => g.minutes));
  const cmpPct = a.att ? (a.cmp / a.att) * 100 : 0;
  const ypc = a.car ? a.ryd / a.car : 0;
  const ypt = a.tgt ? a.recyd / a.tgt : 0;
  const adot = a.tgt ? a.airyd / a.tgt : 0;
  type Rule = { key: string; label: string; kind: Trait["kind"]; on: boolean; score: number; detail: () => string };
  const over = (v: number, t: number) => (v - t) / t;
  const under = (v: number, t: number) => (t - v) / t;
  const underBy = under;
  const pos = p.position;
  // Rank in his position (4+ games, regular snaps) and form: last 3 against the rest, per snap so a role change isn't form.
  const peers = Object.keys(w.logs).filter((id) => w.players[id]?.position === pos && (w.logs[id]?.length ?? 0) >= 4 && avg(w.logs[id].map((g) => g.minutes)) >= 35).map((id) => averages(w.logs[id]));
  const rk = (key: string) => { const r = peers.filter((x) => x[key] > a[key]).length + 1; return peers.length >= 20 ? `, ${r}${r % 100 >= 11 && r % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][r % 10] ?? "th"} of ${peers.length} at ${pos}` : ""; };
  const yds = (g: { stats: StatLine }) => (pos === "QB" ? g.stats.pyd + g.stats.ryd : g.stats.ryd + g.stats.recyd);
  const l3 = games.slice(0, 3), before = games.slice(3);
  const perSnap = (l: typeof games) => { const m = l.reduce((x, g) => x + g.minutes, 0); return m ? l.reduce((x, g) => x + yds(g), 0) / m : 0; };
  const form = games.length >= 7 && perSnap(before) > 0 ? perSnap(l3) / perSnap(before) - 1 : 0;
  const tds = games.reduce((x, g) => x + (g.stats.rtd ?? 0) + (g.stats.rectd ?? 0), 0);
  const tdShare = a.fpts ? ((tds * 6) / games.length) / a.fpts : 0;
  const formText = () => `${f0(avg(l3.map(yds)))} yards a game over his last 3, ${f0(avg(before.map(yds)))} before, snaps held level`;
  const ord = (r: number) => `${r}${r % 100 >= 11 && r % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][r % 10] ?? "th"}`;
  const rank = (key: string) => peers.filter((x) => x[key] > a[key]).length + 1;
  // One volume tag per stat at most, worded by where he ranks, so tags never repeat the same number.
  const tier = (key: string, min: number) => peers.length >= 20 && a[key] >= min ? rank(key) / peers.length : 1;

  // Context: his main stat in splits that bear on tonight (venue, game script, cold, strong defences).
  const main = pos === "QB" ? "pyd" : pos === "RB" ? "scrim" : "recyd";
  const mainName = pos === "QB" ? "passing yards" : pos === "RB" ? "scrimmage yards" : "receiving yards";
  const mv = (g: { stats: StatLine }) => (main === "scrim" ? (g.stats.ryd ?? 0) + (g.stats.recyd ?? 0) : g.stats[main] ?? 0);
  const both = (w.records[playerId] ?? []).filter((g) => !g.postseason && g.minutes >= 35);
  const mAvg = avg(both.map(mv));
  const split = (fa: (g: (typeof both)[number]) => boolean, fb: (g: (typeof both)[number]) => boolean, n = 3) => {
    const A = both.filter(fa), B = both.filter(fb);
    if (A.length < n || B.length < n || mAvg < 25) return null;
    const x = avg(A.map(mv)), y = avg(B.map(mv));
    return { x, y, na: A.length, nb: B.length, d: y ? x / y - 1 : 0 };
  };
  const tonight = w.games.find((g) => g.homeId === p.teamId || g.awayId === p.teamId);
  const rawT = tonight ? w.raw.games.find((g) => g[0] === tonight.id) : undefined;
  const homeT = tonight ? tonight.homeId === p.teamId : null;
  const lineT = rawT && rawT[9] != null ? (homeT ? rawT[9] : -rawT[9]) : null;
  const oppT = tonight ? (homeT ? tonight.awayId : tonight.homeId) : null;
  const tempT = tonight?.weather && tonight.weather.roof !== "dome" ? tonight.weather.temp : null;

  const venue = homeT === null ? null : split((g) => g.home === homeT, (g) => g.home !== homeT);
  const script = lineT === null || Math.abs(lineT) < 3 ? null : split((g) => (g.spread ?? 0) * Math.sign(lineT) >= 3, (g) => (g.spread ?? 0) * Math.sign(lineT) < 3);
  const cold = tempT !== null && tempT <= 4 ? split((g) => !!g.weather && g.weather.roof !== "dome" && g.weather.temp <= 4, (g) => !g.weather || g.weather.roof === "dome" || g.weather.temp > 10, 2) : null;
  const dRank = oppT ? dvpRank(w, oppT, pos, pos === "RB" ? "ryd" : main) : 0;
  const nT = Math.max(1, Object.keys(w.allowed.pos).length);
  const toughT = dRank > 0 && dRank <= 10;
  const vsTough = toughT ? split((g) => g.season === "current" && dvpRank(w, g.opp, pos, pos === "RB" ? "ryd" : main) <= 10, (g) => g.season === "current" && dvpRank(w, g.opp, pos, pos === "RB" ? "ryd" : main) > 10, 2) : null;
  const cur = games.map(mv);
  const hiBar = pos === "QB" ? 300 : pos === "RB" ? 120 : 100, loBar = pos === "QB" ? 200 : pos === "RB" ? 50 : 40;
  const hiN = cur.filter((x) => x >= hiBar).length, loN = cur.filter((x) => x < loBar).length;
  const mainCv = avg(cur) ? sd(cur) / avg(cur) : 0;
  const ctx: Rule[] = [
    venue && { key: "venue", kind: venue.d > 0 ? "strength" : "weakness", label: venue.d > 0 ? (homeT ? "Better at home" : "Travels well") : (homeT ? "Flat at home" : "Worse on the road"),
      on: Math.abs(venue.d) >= 0.2, score: Math.abs(venue.d) + 0.4,
      detail: () => `${f0(venue.x)} ${mainName} ${homeT ? "at home" : "away"} (${venue.na} games), ${f0(venue.y)} ${homeT ? "away" : "at home"}. He's ${homeT ? "home" : "away"} tonight` },
    script && lineT !== null && { key: "script", kind: script.d > 0 ? "strength" : "weakness", label: script.d > 0 ? "Game script suits him" : "Game script works against him",
      on: Math.abs(script.d) >= 0.18, score: Math.abs(script.d) + 0.5,
      detail: () => `${f0(script.x)} ${mainName} when his team is ${lineT < 0 ? "favoured" : "the underdog"} by 3+ (${script.na} games), ${f0(script.y)} otherwise. ${lineT < 0 ? "Favoured" : "Underdog"} by ${Math.abs(lineT)} tonight` },
    cold && tempT !== null && { key: "cold", kind: cold.d > 0 ? "strength" : "weakness", label: cold.d > 0 ? "Handles the cold" : "Cold drops his output",
      on: Math.abs(cold.d) >= 0.15, score: Math.abs(cold.d) + 0.7,
      detail: () => `${f0(cold.x)} ${mainName} in ${cold.na} games at 4°C or colder, ${f0(cold.y)} in mild or indoor games. ${tempT}°C at kick-off tonight` },
    vsTough && { key: "tough", kind: vsTough.d > -0.1 ? "strength" : "weakness", label: vsTough.d > -0.1 ? "Beats good defences" : "Struggles v good defences",
      on: vsTough.d > -0.03 || vsTough.d <= -0.2, score: Math.abs(vsTough.d) + 0.4,
      detail: () => `${f0(vsTough.x)} ${mainName} v top-10 defences at ${pos} (${vsTough.na} games), ${f0(vsTough.y)} v the rest. Tonight's opponent ranks ${ord(dRank)} of ${nT}` },
    { key: "ceil", kind: "strength", label: "Big-game ceiling", on: games.length >= 6 && hiN / games.length >= 0.3, score: hiN / games.length,
      detail: () => `${hiBar}+ ${mainName} in ${hiN} of ${games.length} games this season` },
    { key: "floor", kind: "strength", label: "Safe floor", on: games.length >= 6 && loN === 0 && mainCv <= 0.3, score: 0.5 - mainCv,
      detail: () => `Never under ${loBar} ${mainName} in ${games.length} games; he moves about ${f0(sd(cur))} either side of ${f0(avg(cur))}` },
    { key: "dud", kind: "weakness", label: "Dud risk", on: games.length >= 6 && avg(cur) >= loBar * 1.2 && loN / games.length >= 0.25, score: loN / games.length + 0.2,
      detail: () => `Under ${loBar} ${mainName} in ${loN} of ${games.length} games despite a ${f0(avg(cur))} average` },
  ].filter(Boolean) as Rule[];

  const qbT = tier("pyd", 220), rbT = tier("car", 12), wrT = tier("tgt", 5), ydT = tier("recyd", 50);
  const rules: Rule[] = pos === "QB" ? [
    { key: "vol", kind: "strength", label: qbT <= 0.1 ? "Elite passer" : "High-volume passer", on: qbT <= 0.3, score: 1 - qbT, detail: () => `${f0(a.pyd)} passing yards a game, ${ord(rank("pyd"))} of ${peers.length} QBs` },
    { key: "acc", kind: "strength", label: "Accurate", on: a.att >= 20 && cmpPct >= 68, score: over(cmpPct, 68) * 3, detail: () => `${f0(cmpPct)}% of passes completed${rk("cmp")}` },
    { key: "dual", kind: "strength", label: "Dual threat", on: a.ryd >= 30, score: over(a.ryd, 30) + 0.3, detail: () => `${f1(a.ryd)} rushing yards a game on ${f1(a.car)} carries: yards that don't depend on his receivers` },
    { key: "td", kind: "strength", label: "Red-zone passer", on: a.ptd >= 1.9, score: over(a.ptd, 1.9), detail: () => `${f1(a.ptd)} passing touchdowns a game${rk("ptd")}` },
    { key: "deep", kind: "strength", label: "Pushes it deep", on: a.att >= 25 && a.pyd / a.att >= 8, score: over(a.pyd / a.att, 8) * 2, detail: () => `${f1(a.pyd / a.att)} yards an attempt` },
    { key: "int", kind: "weakness", label: "Interception prone", on: a.int >= 0.9, score: over(a.int, 0.9) + 0.2, detail: () => `${f1(a.int)} interceptions a game` },
    { key: "sack", kind: "weakness", label: "Sacked often", on: a.sk >= 3, score: over(a.sk, 3), detail: () => `Sacked ${f1(a.sk)} times a game, which kills drives and yards` },
    { key: "short", kind: "weakness", label: "Low volume", on: a.att > 0 && a.att < 27, score: under(a.att, 27), detail: () => `${f1(a.att)} passes a game` },
    { key: "ypa-", kind: "weakness", label: "Checkdown merchant", on: a.att >= 25 && a.pyd / a.att < 6.4, score: underBy(a.pyd / a.att, 6.4) * 2, detail: () => `${f1(a.pyd / a.att)} yards an attempt: yards come from volume, not big plays` },
  ] : pos === "RB" ? [
    { key: "vol", kind: "strength", label: rbT <= 0.1 && a.min >= 65 ? "Bell cow" : "Workhorse", on: rbT <= 0.3, score: 1 - rbT, detail: () => `${f1(a.car)} carries a game on ${f0(a.min)}% of snaps, ${ord(rank("car"))} of ${peers.length} RBs` },
    { key: "catch", kind: "strength", label: "Pass-catching back", on: a.tgt >= 4.5, score: over(a.tgt, 4.5), detail: () => `${f1(a.tgt)} targets and ${f1(a.rec)} catches a game, so he still gets the ball when trailing` },
    { key: "gl", kind: "strength", label: "Goal-line back", on: a.rtd >= 0.55, score: over(a.rtd, 0.55), detail: () => `${f1(a.rtd)} rushing touchdowns a game${rk("rtd")}` },
    { key: "eff", kind: "strength", label: "Explosive runner", on: a.car >= 8 && ypc >= 5, score: over(ypc, 5) * 2, detail: () => `${f1(ypc)} yards a carry` },
    { key: "split", kind: "weakness", label: "Committee back", on: a.min < 55, score: under(a.min, 55), detail: () => `${f0(a.min)}% of snaps a game: the work is shared` },
    { key: "slow", kind: "weakness", label: "Grinds for yards", on: a.car >= 8 && ypc < 3.8, score: under(ypc, 3.8) * 2, detail: () => `${f1(ypc)} yards a carry` },
    { key: "fum", kind: "weakness", label: "Fumble issues", on: a.fuml >= 0.2, score: over(a.fuml, 0.2), detail: () => `${f1(a.fuml * games.length)} fumbles lost in ${games.length} games` },
    { key: "tdd", kind: "weakness", label: "Touchdown dependent", on: games.length >= 6 && tdShare >= 0.4 && a.car + a.tgt < 16, score: tdShare, detail: () => `${f0(tdShare * 100)}% of his fantasy points come from touchdowns` },
  ] : [
    { key: "vol", kind: "strength", label: wrT <= 0.1 ? "Alpha target" : "Target hog", on: wrT <= 0.3 || a.tshare >= 24, score: 1 - Math.min(wrT, 0.7), detail: () => `${f1(a.tgt)} targets a game (${f0(a.tshare)}% share), ${ord(rank("tgt"))} of ${peers.length} at ${pos}` },
    { key: "yds", kind: "strength", label: "Yardage machine", on: ydT <= 0.1 && wrT > 0.1, score: 1 - ydT, detail: () => `${f0(a.recyd)} receiving yards a game, ${ord(rank("recyd"))} of ${peers.length} at ${pos}` },
    { key: "deep", kind: "strength", label: "Deep threat", on: a.tgt >= 4 && adot >= 13, score: over(adot, 13), detail: () => `${f1(adot)} air yards a target: fewer catches, bigger plays` },
    { key: "rz", kind: "strength", label: "Red-zone threat", on: a.rectd >= 0.5, score: over(a.rectd, 0.5), detail: () => `${f1(a.rectd)} receiving touchdowns a game` },
    { key: "eff", kind: "strength", label: "Efficient", on: a.tgt >= 4 && ypt >= 9.5, score: over(ypt, 9.5), detail: () => `${f1(ypt)} yards a target` },
    { key: "tdd", kind: "weakness", label: "Touchdown dependent", on: games.length >= 6 && tdShare >= 0.4 && a.tgt < 6, score: tdShare, detail: () => `${f0(tdShare * 100)}% of his fantasy points come from touchdowns` },
    { key: "ghost", kind: "weakness", label: "No red-zone role", on: games.length >= 6 && a.tgt >= 5 && tds === 0, score: 0.5, detail: () => `No touchdowns in ${games.length} games on ${f1(a.tgt)} targets a game` },
    { key: "ypt-", kind: "weakness", label: "Inefficient", on: a.tgt >= 4 && ypt < 6.5, score: underBy(ypt, 6.5), detail: () => `${f1(ypt)} yards a target` },
    { key: "low", kind: "weakness", label: "Low target share", on: a.tshare > 0 && a.tshare < (pos === "TE" ? 12 : 15), score: under(a.tshare, pos === "TE" ? 12 : 15), detail: () => `${f0(a.tshare)}% of the team's targets` },
    { key: "snap", kind: "weakness", label: "Part-time role", on: a.min < 50, score: under(a.min, 60), detail: () => `${f0(a.min)}% of snaps a game` },
  ];
  // Tonight's context first: it says more about this bet than a season average does.
  rules.push(...ctx.map((r) => ({ ...r, score: r.score + 0.5 })));
  // Cleared after an injury and missed the team's last game: first game back.
  const bk = w.back.get(playerId);
  const lastTeam = (w.teamGamesNow[p.teamId] ?? []).find((g) => g.current);
  const missedLast = !!lastTeam && !w.playedIn.get(lastTeam.gi)?.has(playerId);
  rules.push(
    { key: "hot", kind: "strength", label: "Heating up", on: form >= 0.3 && avg(l3.map(yds)) >= 40, score: form + 0.3, detail: formText },
    { key: "form-", kind: "weakness", label: "Form dropping", on: form <= -0.3 && avg(before.map(yds)) >= 35, score: -form + 0.3, detail: formText },
    { key: "back", kind: "weakness", label: "Back from injury", on: !!bk && missedLast, score: 2, detail: () => `Cleared${bk?.injury ? ` after a ${bk.injury.toLowerCase()} injury` : ""} and missed the last game. Snaps can be eased in on return` },
    { key: "boom", kind: "weakness", label: "Boom or bust", on: games.length >= 6 && mainCv >= 0.6 && avg(cur) >= loBar && !(avg(cur) >= loBar * 1.2 && loN / games.length >= 0.25), score: mainCv - 0.3, detail: () => `His ${mainName} swing about ${f0(sd(cur))} either side of his ${f0(avg(cur))} average` },
    { key: "slip", kind: "weakness", label: "Snaps slipping", on: a.min >= 40 && snap3 <= a.min - 12, score: (a.min - snap3) / a.min, detail: () => `${f0(snap3)}% of snaps over his last 3, ${f0(a.min)}% on the season` },
  );
  const pick = (kind: Trait["kind"]) => rules.filter((r) => r.kind === kind && r.on).sort((x, y) => y.score - x.score).slice(0, 3)
    .map((r) => ({ key: r.key, label: r.label, kind: r.kind, detail: r.detail() }));
  return [...pick("strength"), ...pick("weakness")];
}

/** The consensus lines nflverse records: moneyline, spread and total with their prices. */
export async function getGameOdds(gameId: string): Promise<GameOdds | null> {
  const w = await world();
  const g = w.raw.games.find((x) => x[0] === gameId);
  if (!g) return null;
  const [, , , , , , , , , spread, total, hml, aml] = g;
  const at = new Date(w.generatedAt).toISOString();
  return {
    moneyline: hml != null && aml != null ? [{ book: "Consensus", home: dec(hml)!, away: dec(aml)!, moveHome: null, moveAway: null, updatedAt: at }] : [],
    spread: spread != null ? { line: spread, prices: [{ book: "Consensus", home: dec(g[22]), away: dec(g[23]), moveHome: null, moveAway: null }] } : null,
    total: total != null ? { line: total, prices: [{ book: "Consensus", over: dec(g[24]), under: dec(g[25]), moveOver: null, moveUnder: null }] } : null,
    prediction: null,
  };
}

/** Upcoming and recent games for the home page: kick-off, lines, the week's results. */
export async function getWeek(): Promise<{ week: number | null; season: number; games: RawGame[]; teams: Record<string, Team>; standings: World["standings"] }> {
  const w = await world();
  return { week: w.week, season: w.season, games: w.raw.games.filter((g) => g[1] === w.season), teams: w.teams, standings: w.standings };
}
export type { RawGame as NflRawGame };

export interface UsageRow {
  id: string; gp: number; snap: number; tgt: number; rec: number; recyd: number; car: number; ryd: number; td: number;
  tgtShare: number; carShare: number;
  /** Targets plus carries over the team's. */
  oppShare: number;
  /** Targets that were the quarterback's first read (or a designed throw), from charting. */
  first: number; firstShare: number;
  /** Air yards on his targets, and his share of the team's. */
  air: number; airShare: number;
  /** Inside the 20: targets and carries. End zone: targets thrown past the goal line. */
  rzTgt: number; rzCar: number; rzShare: number; ezTgt: number;
}
/** Who gets the ball for a team this season, over its last `last` games (all when null): targets, carries and their shares. */
export async function getTeamUsage(teamId: string, last: number | null): Promise<{ games: number; tgt: number; car: number; rows: UsageRow[]; charted: boolean }> {
  const w = await world();
  const tg = (w.teamGamesNow[teamId] ?? []).filter((g) => g.current).slice(0, last ?? 99);
  const by: Record<string, Pick<UsageRow, "id" | "gp" | "snap" | "tgt" | "rec" | "recyd" | "car" | "ryd" | "td">> = {};
  const den: Record<string, { tgt: number; car: number }> = {};
  let tgt = 0, car = 0;
  for (const g of tg) {
    const mine = (w.rowsByGame.get(g.gi) ?? []).filter((r) => r.team === teamId);
    const gt = mine.reduce((a, r) => a + (r.stats.tgt ?? 0), 0), gc = mine.reduce((a, r) => a + (r.stats.car ?? 0), 0);
    for (const r of mine) { const d = (den[r.pid] ??= { tgt: 0, car: 0 }); d.tgt += gt; d.car += gc; }
    for (const r of mine) {
      if (r.team !== teamId) continue;
      const s = r.stats;
      const u = (by[r.pid] ??= { id: r.pid, gp: 0, snap: 0, tgt: 0, rec: 0, recyd: 0, car: 0, ryd: 0, td: 0 });
      u.gp++; u.snap += s.snap ?? 0; u.tgt += s.tgt ?? 0; u.rec += s.rec ?? 0; u.recyd += s.recyd ?? 0; u.car += s.car ?? 0; u.ryd += s.ryd ?? 0; u.td += (s.rtd ?? 0) + (s.rectd ?? 0);
      tgt += s.tgt ?? 0; car += s.car ?? 0;
    }
  }
  // Play by play for the extras: first reads, air yards and the red zone.
  const gis = new Set(tg.map((g) => g.gi));
  const team = new Map<number, { first: number; air: number; rz: number }>();
  const extra: Record<string, { first: number; air: number; rzTgt: number; rzCar: number; ezTgt: number }> = {};
  const ex = (pid: string) => (extra[pid] ??= { first: 0, air: 0, rzTgt: 0, rzCar: 0, ezTgt: 0 });
  const tm = (gi: number) => { let t = team.get(gi); if (!t) team.set(gi, (t = { first: 0, air: 0, rz: 0 })); return t; };
  for (const t of w.raw.targets ?? []) {
    if (t[2] !== teamId || !gis.has(t[0])) continue;
    const e = ex(t[1]), T = tm(t[0]);
    if (t[10] === 1) { e.first++; T.first++; }
    if (t[4] != null) { e.air += t[4]; T.air += t[4]; }
    if (t[9] != null && t[9] <= 20) { e.rzTgt++; T.rz++; }
    if (t[9] != null && t[4] != null && t[4] >= t[9]) e.ezTgt++;
  }
  for (const c of w.raw.carries ?? []) {
    if (c[2] !== teamId || !gis.has(c[0])) continue;
    if (c[5] != null && c[5] <= 20) { ex(c[1]).rzCar++; tm(c[0]).rz++; }
  }
  // Each player's denominators: the team's totals only in the games he played.
  const pden: Record<string, { first: number; air: number; rz: number }> = {};
  for (const g of tg) {
    const T = team.get(g.gi);
    if (!T) continue;
    for (const r of (w.rowsByGame.get(g.gi) ?? []).filter((r) => r.team === teamId)) { const d = (pden[r.pid] ??= { first: 0, air: 0, rz: 0 }); d.first += T.first; d.air += T.air; d.rz += T.rz; }
  }
  const sh = (a: number, b: number | undefined) => (b ? a / b : 0);
  const rows = Object.values(by).filter((u) => u.tgt + u.car > 0 && w.players[u.id]).map((u) => {
    const e = extra[u.id] ?? { first: 0, air: 0, rzTgt: 0, rzCar: 0, ezTgt: 0 };
    const d = den[u.id], pd = pden[u.id];
    return {
      ...u, snap: u.gp ? u.snap / u.gp : 0, tgtShare: sh(u.tgt, d?.tgt), carShare: sh(u.car, d?.car), oppShare: sh(u.tgt + u.car, d ? d.tgt + d.car : 0),
      first: e.first, firstShare: sh(e.first, pd?.first), air: e.air, airShare: sh(Math.max(0, e.air), pd?.air), rzTgt: e.rzTgt, rzCar: e.rzCar, rzShare: sh(e.rzTgt + e.rzCar, pd?.rz), ezTgt: e.ezTgt,
    };
  });
  return { games: tg.length, tgt, car, rows, charted: (w.raw.targets ?? []).some((t) => t[10] != null) };
}

/** Defence numbers that bear on each stat, most direct first. */
const NFL_FOR: Record<string, string[]> = {
  pyd: ["pyd", "cmp", "att", "ptd", "int", "sk"],
  ptd: ["ptd", "pyd", "int"],
  cmp: ["cmp", "att", "pyd", "int"],
  att: ["att", "cmp", "sk"],
  int: ["int", "sk", "att"],
  sk: ["sk", "att"],
  ryd: ["ryd", "car", "td"],
  car: ["car", "ryd"],
  rec: ["rec", "tgt", "recyd"],
  recyd: ["recyd", "rec", "tgt", "td"],
  tgt: ["tgt", "rec"],
  rtd: ["td", "ryd"],
  rectd: ["td", "recyd"],
  fpts: ["fpts", "td"],
  dsk: ["dsk", "qbh"],
};
/** Plays their defence makes, not yards it gives up. */
const DEF_MADE = new Set(["int", "sk"]);
const NFL_LABEL: Record<string, string> = { pyd: "Passing yards", ptd: "Passing TDs", cmp: "Completions", att: "Pass attempts", int: "Interceptions", sk: "Sacks", ryd: "Rushing yards", car: "Carries", rec: "Receptions", recyd: "Receiving yards", tgt: "Targets", td: "Touchdowns", fpts: "Fantasy points", dsk: "Sacks", qbh: "QB hits" };

export async function getMatchupTable(pos: string, marketId: string): Promise<MatchupMetric[]> {
  const w = await world();
  const m = NFL_MARKET_MAP[marketId];
  if (!m) return [];
  const comps = Object.keys(NFL_FOR).filter((k) => m.value({ [k]: 1 }) > 0);
  const stats = comps.length ? comps : [m.primaryStat];
  const teams = Object.keys(w.allowed.pos).filter((t) => w.teams[t]);
  const seen = new Set<string>();
  const out: MatchupMetric[] = [];
  const lists = stats.map((s) => NFL_FOR[s] ?? [s]);
  const depth = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < depth; i++) for (const l of lists) {
    const k = l[i];
    if (!k || seen.has(k)) continue;
    seen.add(k);
    // Sacks and interceptions hurt a quarterback's yards; for their own markets more is the over.
    const up = !(["int", "sk"].includes(k) && !stats.includes(k));
    out.push({ key: k, label: DEF_MADE.has(k) ? (k === "sk" ? "Sacks" : "INT") : `${NFL_LABEL[k] ?? k} allowed`, fmt: "dec", up, scope: "pos", values: Object.fromEntries(teams.map((t) => [t, allowedEach(w, t, pos, k)])) });
  }
  if (NFL_DEF.has(pos)) return out;
  // The game around it: points they allow, and how much their own offence scores.
  const per = (t: string, f: "pf" | "pa") => { const s = w.standings[t]; return s?.gp ? s[f] / s.gp : 0; };
  out.push({ key: "pa", label: "Points allowed", fmt: "dec", up: true, scope: "team", values: Object.fromEntries(teams.map((t) => [t, per(t, "pa")])) });
  out.push({ key: "pf", label: "Their scoring", fmt: "dec", up: true, scope: "them", values: Object.fromEntries(teams.map((t) => [t, per(t, "pf")])) });
  return out;
}

export async function getMatchupStats(oppId: string, pos: string, marketId: string): Promise<MatchupStat[]> {
  return statsFromTable(oppId, await getMatchupTable(pos, marketId));
}


/* ---------------------------------------------------------------- target zones and the stat web */

const posKey = (w: World, pid: string) => { const p = w.raw.players[pid]?.[1]; return p === "FB" ? "RB" : p; };
export const ZONE_DEPTHS = ["Deep 20+", "Intermediate 10-19", "Short 0-9", "Behind the line"] as const;
export const ZONE_DIRS = ["Left", "Middle", "Right"] as const;
/** 0 deep to 3 behind the line, matching ZONE_DEPTHS. */
const depthOf = (ay: number | null) => (ay == null ? null : ay >= 20 ? 0 : ay >= 10 ? 1 : ay >= 0 ? 2 : 3);

export interface ZoneCell {
  depth: number; dir: number;
  /** His targets here, their share of his total, yards a target and catch rate. */
  n: number; share: number; ypt: number; catch: number;
  /** Tonight's defence: targets a game it allows to his position here, its rank (1 = fewest), the league average,
   *  the share of its targets to the position that land here, and the yards a target and catch rate it allows. */
  allowed: number; rank: number; lgAllowed: number; dShare: number; dYpt: number; dCatch: number;
}
/**
 * Where his targets go, by depth and side of the field, and what tonight's defence allows to his position there.
 * `last` counts his last N games and each defence's last N games alike. Rank 1 allows the fewest targets a game in that zone.
 */
export async function getTargetZones(pid: string | null, oppId: string, last: number | null, group?: string): Promise<{ total: number; games: number; teams: number; dTotal: number; dGames: number; cells: ZoneCell[] } | null> {
  const w = await world();
  const all = w.raw.targets;
  if (!all?.length) return null;
  // With no player, a defence alone: what it allows to `group` (QB, RB, WR or TE).
  const pos = pid ? posKey(w, pid) : group;
  const cur = (gi: number) => w.raw.games[gi]?.[1] === w.season;
  const when = (gi: number) => w.raw.games[gi]?.[4] ?? 0;
  const lastN = <T,>(ids: Iterable<T>, key: (x: T) => number) => new Set([...new Set(ids)].sort((a, b) => key(b) - key(a)).slice(0, last ?? 99));
  // A quarterback: his team's passes in games he threw at least five times. The defence side then counts every pass.
  const qb = pos === "QB";
  const team = pid ? w.players[pid]?.teamId : undefined;
  const played = qb && pid ? new Set([...w.rowsByGame].filter(([gi, rows]) => cur(gi) && rows.some((r) => r.pid === pid && (r.stats.att ?? 0) >= 5)).map(([gi]) => gi)) : null;
  const mine = !pid ? [] : all.filter((t) => (qb ? played!.has(t[0]) && t[2] === team : t[1] === pid) && cur(t[0]) && t[5] != null && t[4] != null);
  const keep = lastN(mine.map((t) => t[0]), when);
  const list = mine.filter((t) => keep.has(t[0]));
  // Each defence, over its own last N games: targets to this position by zone.
  const games: Record<string, number[]> = {};
  for (const t of all) if (cur(t[0])) (games[t[3]] ??= []).push(t[0]);
  const window: Record<string, Set<number>> = Object.fromEntries(Object.entries(games).map(([d, g]) => [d, lastN(g, when)]));
  const def: Record<string, Tgt[][]> = {};
  for (const t of all) {
    if (!cur(t[0]) || !window[t[3]]?.has(t[0])) continue;
    const dp = depthOf(t[4]);
    if (dp == null || t[5] == null || (!qb && posKey(w, t[1]) !== pos)) continue;
    ((def[t[3]] ??= Array.from({ length: 12 }, () => []))[dp * 3 + t[5]]).push(t);
  }
  const teams = Object.keys(games).filter((t) => w.teams[t]);
  const per = (t: string, i: number) => (def[t]?.[i]?.length ?? 0) / Math.max(1, window[t]?.size ?? 1);
  const dAll = (def[oppId] ?? []).flat();
  const cells: ZoneCell[] = [];
  for (let dp = 0; dp < 4; dp++) for (let dir = 0; dir < 3; dir++) {
    const i = dp * 3 + dir;
    const z = list.filter((t) => depthOf(t[4]) === dp && t[5] === dir);
    const dz = def[oppId]?.[i] ?? [];
    const allowed = per(oppId, i);
    const vals = teams.map((t) => per(t, i));
    cells.push({
      depth: dp, dir, n: z.length, share: list.length ? z.length / list.length : 0,
      ypt: z.length ? z.reduce((a, t) => a + t[7], 0) / z.length : 0, catch: z.length ? z.reduce((a, t) => a + t[6], 0) / z.length : 0,
      allowed, rank: vals.filter((x) => x < allowed).length + 1, lgAllowed: vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length),
      dShare: dAll.length ? dz.length / dAll.length : 0,
      dYpt: dz.length ? dz.reduce((a, t) => a + t[7], 0) / dz.length : 0, dCatch: dz.length ? dz.reduce((a, t) => a + t[6], 0) / dz.length : 0,
    });
  }
  return { total: list.length, games: keep.size, teams: teams.length, dTotal: dAll.length, dGames: window[oppId]?.size ?? 0, cells };
}

type Tgt = NonNullable<Raw["targets"]>[number];
type Car = NonNullable<Raw["carries"]>[number];

export interface LaneCell {
  lane: number;
  /** His carries in this lane, their share, yards a carry, stuffed (no gain or a loss) and 10+ yard shares, TDs. */
  n: number; share: number; ypc: number; stuff: number; expl: number; td: number;
  /** Tonight's defence: rushing yards a game it allows to his position in this lane, its rank (1 = fewest), the league
   *  average, and the yards a carry it allows there. */
  allowed: number; rank: number; lgAllowed: number; dYpc: number; dCar: number;
}
export interface RushProfileRow {
  key: string; label: string; fmt: "pct" | "dec";
  him: number; lg: number;
  /** What tonight's defence allows to his position, the league average, and its rank: 1 is toughest. */
  def: number; lgDef: number; rank: number;
}

/**
 * Where he runs, by lane along the line (left end to right end, from the offence's view), and what tonight's
 * defence allows to his position in each lane. `last` counts his last N games and each defence's last N games.
 */
export async function getRushLanes(pid: string | null, oppId: string, last: number | null, group?: string): Promise<{ total: number; games: number; teams: number; dTotal: number; dGames: number; scrambles: number; lanes: LaneCell[]; profile: RushProfileRow[] } | null> {
  const w = await world();
  const all = w.raw.carries;
  if (!all?.length || all[0].length < 8) return null;
  const pos = pid ? posKey(w, pid) : group;
  const cur = (gi: number) => w.raw.games[gi]?.[1] === w.season;
  const when = (gi: number) => w.raw.games[gi]?.[4] ?? 0;
  const lastN = (ids: Iterable<number>) => new Set([...new Set(ids)].sort((a, b) => when(b) - when(a)).slice(0, last ?? 99));
  const mine = pid ? all.filter((c) => c[1] === pid && cur(c[0])) : [];
  const keep = lastN(mine.map((c) => c[0]));
  const list = mine.filter((c) => keep.has(c[0]));
  const games: Record<string, number[]> = {};
  for (const c of all) if (cur(c[0])) (games[c[3]] ??= []).push(c[0]);
  const window: Record<string, Set<number>> = Object.fromEntries(Object.entries(games).map(([d, g]) => [d, lastN(g)]));
  const def: Record<string, Car[]> = {};
  for (const c of all) if (cur(c[0]) && window[c[3]]?.has(c[0]) && posKey(w, c[1]) === pos) (def[c[3]] ??= []).push(c);
  const teams = Object.keys(games).filter((t) => w.teams[t]);
  const gms = (t: string) => Math.max(1, window[t]?.size ?? 1);
  const yds = (xs: Car[]) => xs.reduce((a, c) => a + c[4], 0);
  const inLane = (xs: Car[], l: number) => xs.filter((c) => c[7] === l);
  const lanes: LaneCell[] = [];
  const known = list.filter((c) => c[7] != null);
  for (let l = 0; l < 5; l++) {
    const z = inLane(known, l);
    const per = (t: string) => yds(inLane(def[t] ?? [], l)) / gms(t);
    const vals = teams.map(per);
    const dz = inLane(def[oppId] ?? [], l);
    const allowed = per(oppId);
    lanes.push({
      lane: l, n: z.length, share: known.length ? z.length / known.length : 0,
      ypc: z.length ? yds(z) / z.length : 0, stuff: z.length ? z.filter((c) => c[4] <= 0).length / z.length : 0,
      expl: z.length ? z.filter((c) => c[4] >= 10).length / z.length : 0, td: z.reduce((a, c) => a + c[6], 0),
      allowed, rank: vals.filter((x) => x < allowed).length + 1, lgAllowed: vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length),
      dYpc: dz.length ? yds(dz) / dz.length : 0, dCar: dz.length / gms(oppId),
    });
  }
  // His run profile against what the defence allows the position. For each row, a higher `soft` is better for the runner.
  const rate = (xs: Car[], f: (c: Car) => boolean) => (xs.length ? xs.filter(f).length / xs.length : 0);
  const rows: { key: string; label: string; fmt: "pct" | "dec"; of: (xs: Car[], t?: string) => number; soft: 1 | -1 }[] = [
    { key: "ypc", label: "Yards a carry", fmt: "dec", of: (xs) => (xs.length ? yds(xs) / xs.length : 0), soft: 1 },
    { key: "stuff", label: "Stuffed (0 or less)", fmt: "pct", of: (xs) => rate(xs, (c) => c[4] <= 0), soft: -1 },
    { key: "expl", label: "10+ yard runs", fmt: "pct", of: (xs) => rate(xs, (c) => c[4] >= 10), soft: 1 },
    { key: "fd", label: "First downs", fmt: "pct", of: (xs) => rate(xs, (c) => ((c[8] ?? 0) & 2) > 0), soft: 1 },
    { key: "rz", label: "Red-zone carries a game", fmt: "dec", of: (xs, t) => xs.filter((c) => c[5] != null && c[5] <= 20).length / (t ? gms(t) : Math.max(1, keep.size)), soft: 1 },
    { key: "box", label: "Into 7+ in the box", fmt: "pct", of: (xs) => { const ch = xs.filter((c) => ((c[8] ?? 0) & 8) > 0); return rate(ch, (c) => ((c[8] ?? 0) & 4) > 0); }, soft: -1 },
  ];
  // League "him": every regular at his position.
  const posAll = all.filter((c) => cur(c[0]) && posKey(w, c[1]) === pos);
  // Red-zone carries a game for a regular at his position (20+ carries this season).
  const rzLeague = () => {
    const by: Record<string, { n: number; rz: number; g: Set<number> }> = {};
    for (const c of posAll) { const e = (by[c[1]] ??= { n: 0, rz: 0, g: new Set() }); e.n++; e.g.add(c[0]); if (c[5] != null && c[5] <= 20) e.rz++; }
    const xs = Object.values(by).filter((e) => e.n >= 20).map((e) => e.rz / e.g.size);
    return xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  };
  const profile = rows.map((r) => {
    const vals = teams.map((t) => r.of(def[t] ?? [], t));
    const d = r.of(def[oppId] ?? [], oppId);
    return {
      key: r.key, label: r.label, fmt: r.fmt, him: r.of(list), lg: r.key === "rz" ? rzLeague() : r.of(posAll),
      def: d, lgDef: vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length),
      rank: vals.filter((x) => (r.soft === 1 ? x < d : x > d)).length + 1,
    };
  });
  return {
    total: list.length, games: keep.size, teams: teams.length, dTotal: (def[oppId] ?? []).length, dGames: window[oppId]?.size ?? 0,
    scrambles: list.filter((c) => ((c[8] ?? 0) & 1) > 0).length, lanes, profile,
  };
}
/** Kinds of pass. Charted ones need FTN charting for the play; the rest come from play-by-play. */
const PASS_TYPES: { key: string; label: string; charted: boolean; test: (t: Tgt) => boolean }[] = [
  { key: "pa", label: "Play action", charted: true, test: (t) => ((t[11] ?? 0) & 1) > 0 },
  { key: "screen", label: "Screens", charted: true, test: (t) => ((t[11] ?? 0) & 2) > 0 },
  { key: "rpo", label: "RPO", charted: true, test: (t) => ((t[11] ?? 0) & 4) > 0 },
  { key: "motion", label: "With motion", charted: true, test: (t) => ((t[11] ?? 0) & 8) > 0 },
  { key: "blitz", label: "v the blitz", charted: true, test: (t) => ((t[11] ?? 0) & 16) > 0 },
  { key: "oop", label: "QB on the move", charted: true, test: (t) => ((t[11] ?? 0) & 32) > 0 },
  { key: "contest", label: "Contested", charted: true, test: (t) => ((t[11] ?? 0) & 64) > 0 },
  { key: "deep", label: "Deep (20+ air yds)", charted: false, test: (t) => (t[4] ?? 0) >= 20 },
  { key: "short", label: "Short (under 10)", charted: false, test: (t) => t[4] != null && t[4] >= 0 && t[4] < 10 },
  { key: "behind", label: "Behind the line", charted: false, test: (t) => t[4] != null && t[4] < 0 },
  { key: "rz", label: "Red zone", charted: false, test: (t) => t[9] != null && t[9] <= 20 },
];
export interface PassTypeRow {
  key: string; label: string;
  /** His targets (passes for a QB) of this kind, their share of his total, and the position's share league-wide. */
  n: number; share: number; lgShare: number;
  catch: number; ypt: number;
  /** Per game, what tonight's defence allows of this kind to the position, the league average, and its rank (1 = fewest). */
  allowed: number; lgAllowed: number; rank: number;
}

/**
 * His targets split by kind of pass (play action, screens, against the blitz, deep...), and what the
 * opponent allows of each kind to his position. A quarterback gets his team's passes in games he played.
 */
export async function getPassTypes(pid: string, oppId: string, last: number | null): Promise<{ total: number; charted: number; games: number; teams: number; rows: PassTypeRow[] } | null> {
  const w = await world();
  const all = w.raw.targets;
  const p = w.players[pid];
  if (!all?.length || !p) return null;
  const pos = posKey(w, pid);
  if (!pos || NFL_DEF.has(pos)) return null;
  const qb = pos === "QB";
  const cur = (gi: number) => w.raw.games[gi]?.[1] === w.season;
  const played = qb ? new Set([...w.rowsByGame].filter(([gi, rows]) => cur(gi) && rows.some((r) => r.pid === pid && (r.stats.att ?? 0) >= 5)).map(([gi]) => gi)) : null;
  const mineAll = all.filter((t) => cur(t[0]) && (qb ? played!.has(t[0]) && t[2] === p.teamId : t[1] === pid));
  const order = [...new Set(mineAll.map((t) => t[0]))].sort((a, b) => w.raw.games[b][4] - w.raw.games[a][4]);
  const keep = new Set(order.slice(0, last ?? 99));
  const mine = mineAll.filter((t) => keep.has(t[0]));
  if (mine.length < 5) return null;
  // League: targets to the position (all targets for a QB), and each defence's per game.
  const inPos = (t: Tgt) => qb || posKey(w, t[1]) === pos;
  const lg = all.filter((t) => cur(t[0]) && inPos(t));
  const defGames: Record<string, Set<number>> = {};
  for (const t of all) if (cur(t[0])) (defGames[t[3]] ??= new Set()).add(t[0]);
  const teams = Object.keys(defGames).filter((t) => w.teams[t]);
  const charted = (list: Tgt[]) => list.filter((t) => t[11] != null);
  const rows: PassTypeRow[] = PASS_TYPES.map((ty) => {
    const base = ty.charted ? charted(mine) : mine;
    const hits = base.filter(ty.test);
    const lgBase = ty.charted ? charted(lg) : lg;
    const lgHits = lgBase.filter(ty.test);
    const per: Record<string, number> = {};
    for (const t of lgHits) per[t[3]] = (per[t[3]] ?? 0) + 1;
    const vals = teams.map((t) => (per[t] ?? 0) / Math.max(1, defGames[t].size));
    const allowed = (per[oppId] ?? 0) / Math.max(1, defGames[oppId]?.size ?? 1);
    return {
      key: ty.key, label: ty.label, n: hits.length, share: base.length ? hits.length / base.length : 0, lgShare: lgBase.length ? lgHits.length / lgBase.length : 0,
      catch: hits.length ? hits.reduce((a, t) => a + t[6], 0) / hits.length : 0, ypt: hits.length ? hits.reduce((a, t) => a + t[7], 0) / hits.length : 0,
      allowed, lgAllowed: vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length), rank: vals.filter((x) => x < allowed).length + 1,
    };
  });
  return { total: mine.length, charted: charted(mine).length, games: keep.size, teams: teams.length, rows };
}

const WEB: Record<string, [string, string][]> = {
  WR: [["tgt", "Targets"], ["rec", "Receptions"], ["recyd", "Rec yards"], ["airyd", "Air yards"], ["yac", "Yards after catch"], ["rzt", "Red-zone targets"]],
  TE: [["tgt", "Targets"], ["rec", "Receptions"], ["recyd", "Rec yards"], ["airyd", "Air yards"], ["yac", "Yards after catch"], ["rzt", "Red-zone targets"]],
  RB: [["car", "Carries"], ["ryd", "Rush yards"], ["rzc", "Red-zone carries"], ["tgt", "Targets"], ["recyd", "Rec yards"], ["td", "Touchdowns"]],
  QB: [["att", "Pass attempts"], ["cmp", "Completions"], ["pyd", "Pass yards"], ["ptd", "Pass TDs"], ["fpts", "Fantasy pts"], ["car", "Carries"], ["ryd", "Rush yards"]],
  DL: [["dsk", "Sacks"], ["qbh", "QB hits"], ["tfl", "Tackles for loss"], ["tkl", "Tackles"]],
  LB: [["dsk", "Sacks"], ["qbh", "QB hits"], ["tfl", "Tackles for loss"], ["tkl", "Tackles"]],
};
interface WebSums { games: number; s: Record<string, number> }
const webCache = new WeakMap<World, { players: Record<string, WebSums>; defs: Record<string, Record<string, WebSums>> }>();
/** Per game this season: every player's numbers, and what each defence allows to each position. */
function webSums(w: World) {
  const hit = webCache.get(w);
  if (hit) return hit;
  const players: Record<string, WebSums> = {};
  const defs: Record<string, Record<string, WebSums>> = {};
  const oppOf = new Map<string, string>();
  for (const [team, list] of Object.entries(w.teamGamesNow)) for (const g of list) if (g.current) oppOf.set(`${g.gi}|${team}`, g.opp);
  const defGames: Record<string, Set<number>> = {};
  const add = (o: WebSums, k: string, x: number) => { o.s[k] = (o.s[k] ?? 0) + x; };
  for (const [gi, rows] of w.rowsByGame) {
    if (w.raw.games[gi]?.[1] !== w.season) continue;
    for (const r of rows) {
      const p = (players[r.pid] ??= { games: 0, s: {} });
      p.games++;
      const opp = oppOf.get(`${gi}|${r.team}`);
      const pos = posKey(w, r.pid);
      const d = opp && pos ? ((defs[opp] ??= {})[pos] ??= { games: 0, s: {} }) : null;
      if (opp) (defGames[opp] ??= new Set()).add(gi);
      for (const k of ["tgt", "rec", "recyd", "airyd", "car", "ryd", "att", "cmp", "pyd", "ptd", "fpts", "dsk", "qbh", "tkl", "tfl", "min"]) { add(p, k, r.stats[k] ?? 0); if (d) add(d, k, r.stats[k] ?? 0); }
      const td = (r.stats.rtd ?? 0) + (r.stats.rectd ?? 0);
      add(p, "td", td); if (d) add(d, "td", td);
    }
  }
  for (const t of w.raw.targets ?? []) {
    if (w.raw.games[t[0]]?.[1] !== w.season) continue;
    const pos = posKey(w, t[1]);
    const p = (players[t[1]] ??= { games: 0, s: {} }), d = pos ? ((defs[t[3]] ??= {})[pos] ??= { games: 0, s: {} }) : null;
    const yac = t[6] && t[4] != null ? t[7] - t[4] : 0;
    add(p, "yac", yac); if (d) add(d, "yac", yac);
    if (t[9] != null && t[9] <= 20) { add(p, "rzt", 1); if (d) add(d, "rzt", 1); }
  }
  for (const c of w.raw.carries ?? []) {
    if (w.raw.games[c[0]]?.[1] !== w.season || c[5] == null || c[5] > 20) continue;
    const pos = posKey(w, c[1]);
    add((players[c[1]] ??= { games: 0, s: {} }), "rzc", 1);
    if (pos) add(((defs[c[3]] ??= {})[pos] ??= { games: 0, s: {} }), "rzc", 1);
  }
  for (const [team, byPos] of Object.entries(defs)) for (const d of Object.values(byPos)) d.games = defGames[team]?.size ?? 0;
  const out = { players, defs };
  webCache.set(w, out);
  return out;
}

/**
 * Six numbers for his position: where he ranks among players at it (percentile, per game) and where
 * tonight's defence ranks for allowing the same to the position (percentile, 100 = gives up the most).
 */
export async function getStatWeb(pid: string, oppId: string): Promise<StatWebData | null> {
  const w = await world();
  const pos = posKey(w, pid);
  const axes = WEB[pos ?? ""];
  if (!axes) return null;
  const { players, defs } = webSums(w);
  const me = players[pid];
  if (!me?.games) return null;
  // The pool: regulars at his position, so backups don't drag the scale down.
  const lead = pos === "QB" ? "att" : pos === "RB" ? "car" : NFL_DEF.has(pos ?? "") ? "min" : "tgt";
  const floor = pos === "QB" ? 15 : pos === "RB" ? 6 : NFL_DEF.has(pos ?? "") ? 40 : 3;
  const pool = Object.entries(players).filter(([id, p]) => posKey(w, id) === pos && p.games >= 3 && (p.s[lead] ?? 0) / p.games >= floor);
  const pct = (x: number, vals: number[]) => (vals.length > 1 ? (vals.filter((v) => v < x).length / (vals.length - 1)) * 100 : 50);
  const out: WebAxis[] = axes.map(([key, label]) => {
    const v = (me.s[key] ?? 0) / me.games;
    const vals = pool.map(([, p]) => (p.s[key] ?? 0) / p.games);
    const dv = (t: string) => { const d = defs[t]?.[pos!]; return d?.games ? (d.s[key] ?? 0) / d.games : 0; };
    const dvals = Object.keys(defs).filter((t) => w.teams[t]).map(dv);
    const d = dv(oppId);
    return {
      key, label, player: v, playerPct: Math.min(100, pct(v, vals)), playerRank: vals.filter((x) => x > v).length + 1,
      def: d, defPct: pct(d, dvals), defRank: dvals.filter((x) => x < d).length + 1,
    };
  });
  return { pos: pos!, axes: out, pool: pool.length, teams: Object.keys(defs).filter((t) => w.teams[t]).length };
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
    const mine = rows.filter((r) => r.team !== teamId && (by === "pos" ? (w.players[r.pid]?.position ?? "WR") === group : w.style[r.pid] === group));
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
