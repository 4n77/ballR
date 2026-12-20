/*
 * NBA data from the snapshot file public/data/nba.json, built server-side by scripts/build-data.mjs
 * from the Bzzoiro Basketball API. Every number shown in the app is derived here from real box scores.
 *
 * What the source does not have, and how it is handled:
 * - Player prop lines: lines are model lines (recent form, rounded to a half point) and prices are
 *   the model's fair odds with no margin. Both are labelled as such in the UI.
 * - Injury reports: we show who is missing from the team's latest box scores instead.
 * - Shot locations and play types: not shown.
 */
import type {
  Absence, DepthSlot, DvpRow, Game, GameLogEntry, GameOdds, Grade, Movement, Player, PlayerDetail, Prop,
  RankingRow, SimilarRow, Slate, StatLine, Team, TeamContext,
} from "../../types";
import { NBA_MARKETS, NBA_MARKET_MAP, NBA_STATS, DVP_STATS } from "./markets";
import { NBA_TEAMS, VENUES } from "./teams";
import { hitRates } from "../../derive";

/* ---------------------------------------------------------------- file format */

type Row = number[];
type Line = [string, number | null, Movement, number | null, Movement];
interface Snapshot {
  v: number;
  generatedAt: string;
  season: { year: number; name: string };
  source: string;
  teams: { id: number; name: string; short: string }[];
  standings: Record<string, [number, number, number, number, number]>;
  players: [number, string, string, number, number | null, string][];
  games: [number, number, number, number, number, number][];
  rowKeys: string[];
  rows: Row[];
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

interface TeamGame { gi: number; date: string; ts: number; opp: string; home: boolean; ts_: number; os: number }
interface World {
  now: number;
  generatedAt: string;
  season: string;
  source: string;
  teams: Record<string, Team>;
  players: Record<string, Player>;
  logs: Record<string, GameLogEntry[]>; // newest first, games played only
  teamGames: Record<string, TeamGame[]>; // newest first
  playedIn: Map<number, Set<string>>; // game index -> player ids who played
  rowsByGame: Map<number, { pid: string; team: string; stats: StatLine; starter: boolean }[]>;
  standings: Record<string, [number, number, number, number, number]>;
  games: Game[];
  odds: Record<string, Snapshot["upcoming"][number]>;
  /** allowed[team][pos][stat] per game, newest first */
  allowed: Record<string, Record<Pos, StatLine[]>>;
  props: Prop[];
}

const avg = (n: number[]) => (n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0);
const sd = (n: number[]) => {
  const m = avg(n);
  return Math.sqrt(avg(n.map((x) => (x - m) ** 2)));
};
const round1 = (n: number) => Math.round(n * 10) / 10;
function phi(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}
const fair = (p: number) => Math.round((1 / Math.min(0.97, Math.max(0.03, p))) * 100) / 100;
const height = (cm: number | null) => {
  if (!cm) return "";
  const inches = Math.round(cm / 2.54);
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
};

/** Map the API's team names onto stable three-letter ids. */
function teamFor(name: string): Team | null {
  const n = name.toLowerCase();
  return NBA_TEAMS.find((t) => n.endsWith(t.name.toLowerCase())) ?? null;
}

function build(full: Snapshot): World {
  // Current season only for now; older games are kept in the file for history views.
  const cut = Date.parse((full as Snapshot & { season: { start?: string } }).season.start ?? "1970-01-01") / 1000;
  const keep = full.games.map((g) => g[1] >= cut);
  const remap = new Map<number, number>();
  full.games.forEach((_, i) => keep[i] && remap.set(i, remap.size));
  const snap: Snapshot = {
    ...full,
    games: full.games.filter((_, i) => keep[i]),
    rows: full.rows.filter((r) => keep[r[0]]).map((r) => [remap.get(r[0])!, ...r.slice(1)]),
  };
  const now = Date.parse(snap.generatedAt);
  const tid = new Map<number, string>();
  const teams: Record<string, Team> = {};
  for (const t of snap.teams) {
    const known = teamFor(t.name);
    const team = known ?? { id: `t${t.id}`, abbr: t.short.slice(0, 3).toUpperCase(), city: t.name.replace(` ${t.short}`, ""), name: t.short };
    tid.set(t.id, team.id);
    teams[team.id] = team;
  }
  const T = (id: number) => tid.get(id) ?? `t${id}`;

  const k = Object.fromEntries(snap.rowKeys.map((key, i) => [key, i]));
  const rowsByGame: World["rowsByGame"] = new Map();
  const playedIn: World["playedIn"] = new Map();
  const logs: World["logs"] = {};
  const starts: Record<string, boolean[]> = {};
  const lastTeam: Record<string, string> = {};

  const teamGames: World["teamGames"] = {};
  snap.games.forEach(([, ts, home, away, hs, as], gi) => {
    const date = new Date(ts * 1000).toISOString();
    const h = T(home), a = T(away);
    (teamGames[h] ??= []).push({ gi, date, ts, opp: a, home: true, ts_: hs, os: as });
    (teamGames[a] ??= []).push({ gi, date, ts, opp: h, home: false, ts_: as, os: hs });
  });
  for (const list of Object.values(teamGames)) list.reverse();

  for (const r of snap.rows) {
    const gi = r[k.g];
    const [, ts, home, away, hs, as] = snap.games[gi];
    const isHome = r[k.home] === 1;
    const team = T(isHome ? home : away);
    const opp = T(isHome ? away : home);
    const pid = String(r[k.p]);
    const stats: StatLine = {};
    for (const key of STAT_KEYS) stats[key] = r[k[key]] ?? 0;
    const starter = r[k.start] === 1;
    if (!rowsByGame.has(gi)) rowsByGame.set(gi, []);
    rowsByGame.get(gi)!.push({ pid, team, stats, starter });
    if (stats.min <= 0) continue;
    if (!playedIn.has(gi)) playedIn.set(gi, new Set());
    playedIn.get(gi)!.add(pid);
    const ts_ = isHome ? hs : as, os = isHome ? as : hs;
    (logs[pid] ??= []).push({
      date: new Date(ts * 1000).toISOString(), opponentId: opp, home: isHome,
      result: ts_ > os ? "W" : "L", teamScore: ts_, oppScore: os, minutes: Math.round(stats.min), stats,
    });
    (starts[pid] ??= []).push(starter);
    lastTeam[pid] = team;
  }
  for (const id of Object.keys(logs)) {
    logs[id].reverse();
    starts[id].reverse();
  }

  const players: Record<string, Player> = {};
  for (const [id, name, pos, team, cm, num] of snap.players) {
    const pid = String(id);
    const s = starts[pid]?.slice(0, 10) ?? [];
    players[pid] = {
      id: pid, name, teamId: T(team) ?? lastTeam[pid], position: POSITIONS.includes(pos as Pos) ? pos : "F",
      height: height(cm), number: Number.parseInt(num, 10) || 0,
      role: s.length && s.filter(Boolean).length >= s.length / 2 ? "starter" : "bench",
    };
  }

  // Defence against position: what each team allowed to opposing G, F and C in every game.
  const allowed: World["allowed"] = {};
  for (const [team, list] of Object.entries(teamGames)) {
    allowed[team] = { G: [], F: [], C: [] };
    for (const g of list) {
      const sums: Record<Pos, StatLine> = { G: {}, F: {}, C: {} };
      for (const row of rowsByGame.get(g.gi) ?? []) {
        if (row.team === team) continue;
        const pos = (players[row.pid]?.position ?? "F") as Pos;
        for (const key of STAT_KEYS) sums[pos][key] = (sums[pos][key] ?? 0) + row.stats[key];
      }
      if (!rowsByGame.get(g.gi)?.length) continue;
      for (const pos of POSITIONS) allowed[team][pos].push(sums[pos]);
    }
  }

  const games: Game[] = snap.upcoming.map((u) => ({
    id: String(u.id), sport: "nba", startsAt: new Date(u.ts * 1000).toISOString(),
    homeId: T(u.home), awayId: T(u.away), venue: u.venue ?? VENUES[T(u.home)] ?? "",
  }));

  const w: World = {
    now, generatedAt: snap.generatedAt, season: snap.season.name, source: snap.source,
    teams, players, logs, teamGames, playedIn, rowsByGame, games, allowed,
    standings: Object.fromEntries(Object.entries(snap.standings).map(([id, s]) => [T(Number(id)), s])),
    odds: Object.fromEntries(snap.upcoming.map((u) => [String(u.id), u])),
    props: [],
  };
  w.props = buildProps(w);
  return w;
}

/* ---------------------------------------------------------------- defence */

const PER_GAME_KEYS = [...DVP_STATS.map((s) => s.key), "fta"];

function allowedAvg(w: World, team: string, pos: Pos, stat: string, window: "szn" | "l10" | "l5") {
  const list = w.allowed[team]?.[pos] ?? [];
  const n = window === "l10" ? 10 : window === "l5" ? 5 : list.length;
  return avg(list.slice(0, n).map((s) => s[stat] ?? 0));
}

const rankCache = new Map<string, Map<string, number>>();
/** Rank 1 allows the least (toughest), 30 allows the most (softest). */
function dvpRank(w: World, team: string, pos: Pos, stat: string, window: "szn" | "l10" | "l5" = "szn") {
  const key = `${pos}|${stat}|${window}`;
  let ranks = rankCache.get(key);
  if (!ranks) {
    const vals = Object.keys(w.allowed).map((t) => [t, allowedAvg(w, t, pos, stat, window)] as const);
    ranks = new Map(vals.map(([t, v]) => [t, vals.filter(([, x]) => x < v).length + 1]));
    rankCache.set(key, ranks);
  }
  return ranks.get(team) ?? 15;
}

function leagueAllowed(w: World, pos: Pos, stat: string, window: "szn" | "l10" | "l5") {
  return avg(Object.keys(w.allowed).map((t) => allowedAvg(w, t, pos, stat, window)));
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

function seasonAverages(log: GameLogEntry[]): StatLine {
  return Object.fromEntries(STAT_KEYS.map((key) => [key, avg(log.map((g) => g.stats[key]))]));
}

function eligible(marketId: string, s: StatLine, starter: boolean): boolean {
  switch (marketId) {
    case "pts": return s.pts >= 5;
    case "ast": return s.ast >= 1.5;
    case "reb": return s.reb >= 2.5;
    case "fg3m": return s.fg3m >= 0.8;
    case "pa": case "pr": case "ra": case "pra": return s.pts >= 8;
    case "dd": return (s.reb >= 7 || s.ast >= 6) && s.pts >= 10;
    case "td": return s.reb >= 6.5 && s.ast >= 6;
    case "fpp": case "fud": return s.min >= 22;
    case "stl": return s.stl >= 0.8;
    case "blk": return s.blk >= 0.7;
    case "sb": return s.stl + s.blk >= 1.4;
    case "tov": return s.tov >= 1.6;
    case "pf": return starter && s.pf >= 2;
    case "fta": return s.fta >= 2.8;
    default: return false;
  }
}

/**
 * Model line: the half point, near recent form, that splits the last 20 games most evenly between
 * overs and unders. That mirrors how a book places a line, so lopsided low-count lines are avoided.
 */
function modelLine(valsNewestFirst: number[], form: number) {
  const recent = valsNewestFirst.slice(0, 20);
  const base = Math.floor(form) + 0.5;
  const candidates = [base - 2, base - 1, base, base + 1, base + 2].filter((l) => l >= 0.5);
  const score = (l: number) => Math.abs(recent.filter((v) => v > l).length / recent.length - 0.5) + Math.abs(l - form) * 0.01;
  return candidates.sort((x, y) => score(x) - score(y))[0];
}

/** Players who should get props: on the roster, regular minutes, and in one of the last two box scores. */
function activeRoster(w: World, team: string) {
  const recent = (w.teamGames[team] ?? []).slice(0, 2).map((g) => w.playedIn.get(g.gi) ?? new Set<string>());
  return Object.values(w.players).filter((p) => {
    if (p.teamId !== team) return false;
    const log = w.logs[p.id] ?? [];
    if (log.length < 5) return false;
    if (avg(log.slice(0, 10).map((g) => g.minutes)) < 12) return false;
    return recent.length === 0 || recent.some((s) => s.has(p.id));
  });
}

function buildProps(w: World): Prop[] {
  const props: Prop[] = [];
  for (const game of w.games) {
    for (const [team, opp, home] of [[game.homeId, game.awayId, true], [game.awayId, game.homeId, false]] as const) {
      for (const pl of activeRoster(w, team)) {
        const log = w.logs[pl.id];
        const s = seasonAverages(log);
        for (const m of NBA_MARKETS) {
          if (!eligible(m.id, s, pl.role === "starter")) continue;
          const vals = log.map((g) => m.value(g.stats)); // newest first
          const yes = m.kind === "yesno";
          const l10 = avg(vals.slice(0, 10));
          const l5 = avg(vals.slice(0, 5));
          const szn = avg(vals);
          const pos = pl.position as Pos;
          const oppRank = dvpRank(w, opp, pos, m.primaryStat);

          let line = 0.5, projection: number, pOver: number, base = 0.5;
          if (yes) {
            pOver = (vals.filter((v) => v > 0).length + 1) / (vals.length + 2);
            projection = pOver;
          } else {
            line = modelLine(vals, 0.6 * l10 + 0.4 * szn);
            const lg = leagueAllowed(w, pos, m.primaryStat, "szn");
            const vsLeague = lg ? allowedAvg(w, opp, pos, m.primaryStat, "szn") / lg - 1 : 0;
            const matchup = 1 + Math.max(-0.12, Math.min(0.12, vsLeague * 0.5));
            projection = (0.5 * l10 + 0.3 * szn + 0.2 * l5) * matchup * (home ? 1.015 : 0.985);
            // Normal model around the projection, blended with how often he actually cleared this line
            // this season (smoothed). Keeps low-count markets like steals from going to extremes.
            const normal = 1 - phi((line - projection) / Math.max(0.8, sd(vals)));
            const seen = (vals.filter((v) => v > line).length + 1) / (vals.length + 2);
            pOver = 0.6 * normal + 0.4 * seen;
            base = seen;
          }
          // Lean: what the projection adds over his own season record at this line.
          const edge = yes ? 0 : pOver - base;
          const over = fair(pOver), under = fair(1 - pOver);
          const recent = log.slice(0, 20).reverse();
          const last10 = log.slice(0, 10).reverse().map((g) => {
            const v = m.value(g.stats);
            return { value: v, hit: v > line, date: g.date, opp: w.teams[g.opponentId]?.abbr ?? "" };
          });
          props.push({
            id: `${game.id}:${pl.id}:${m.id}`, sport: "nba", playerId: pl.id, gameId: game.id, marketId: m.id,
            line, book: "model", over, under,
            prices: [{ book: "model", line, over, under, openLine: line, openOver: over, openUnder: under, openedAt: w.generatedAt, updatedAt: w.generatedAt }],
            l10: last10, hits: last10.filter((x) => x.hit).length,
            rates: hitRates(vals, line),
            recent: recent.map((g) => ({ value: m.value(g.stats), date: g.date, opp: w.teams[g.opponentId]?.abbr ?? "", home: g.home })),
            grade: gradeFromRank(oppRank), oppRank,
            projection: yes ? pOver : round1(projection), pOver, edge,
            lean: edge > 0.04 ? "over" : edge < -0.04 ? "under" : "none",
          });
        }
      }
    }
  }
  return props;
}

/* ---------------------------------------------------------------- loading */

let worldP: Promise<World> | null = null;
function world(): Promise<World> {
  worldP ??= fetch(`${import.meta.env.BASE_URL}data/nba.json`, { cache: "no-cache" })
    .then((res) => {
      if (!res.ok) throw new Error("No data snapshot yet. Run scripts/build-data.mjs with an API key.");
      return res.json() as Promise<Snapshot>;
    })
    .then(build);
  worldP.catch(() => { worldP = null; });
  return worldP;
}

/* ---------------------------------------------------------------- public API */

export async function getSlate(): Promise<Slate> {
  const w = await world();
  return {
    sport: "nba", games: w.games, teams: w.teams,
    players: w.players,
    props: w.props, generatedAt: w.generatedAt, source: w.source, season: w.season,
  };
}

export async function getPlayerDetail(playerId: string): Promise<PlayerDetail | null> {
  const w = await world();
  const player = w.players[playerId];
  if (!player) return null;
  const game = w.games.find((g) => g.homeId === player.teamId || g.awayId === player.teamId);
  if (!game) return null;
  const oppId = game.homeId === player.teamId ? game.awayId : game.homeId;
  const log = w.logs[playerId] ?? [];
  return {
    player, team: w.teams[player.teamId], game, opponent: w.teams[oppId],
    props: w.props.filter((p) => p.playerId === playerId),
    averages: {
      szn: { games: log.length, stats: seasonAverages(log) },
      l10: { games: Math.min(10, log.length), stats: seasonAverages(log.slice(0, 10)) },
    },
    log,
  };
}

/** Recent rotation: starters from the latest game, then the bench player at each position with most minutes over five games. */
export async function getDepthChart(teamId: string): Promise<DepthSlot[]> {
  const w = await world();
  const recent = (w.teamGames[teamId] ?? []).slice(0, 5);
  const rows = recent.flatMap((g) => (w.rowsByGame.get(g.gi) ?? []).filter((r) => r.team === teamId));
  const latest = recent[0] ? (w.rowsByGame.get(recent[0].gi) ?? []).filter((r) => r.team === teamId && r.starter) : [];
  const minutes = new Map<string, number>();
  for (const r of rows) minutes.set(r.pid, (minutes.get(r.pid) ?? 0) + r.stats.min);
  const order: Record<string, number> = { G: 0, F: 1, C: 2 };
  const starters = latest
    .map((r) => r.pid)
    .sort((a, b) => order[w.players[a]?.position ?? "F"] - order[w.players[b]?.position ?? "F"]);
  const used = new Set(starters);
  return starters.map((id) => {
    const pos = w.players[id]?.position ?? "F";
    const second = [...minutes.entries()]
      .filter(([pid]) => !used.has(pid) && w.players[pid]?.position === pos && w.players[pid]?.teamId === teamId)
      .sort((a, b) => b[1] - a[1])[0]?.[0];
    if (second) used.add(second);
    return { position: pos, starter: id, second };
  });
}

export async function getAbsences(teamId: string): Promise<Absence[]> {
  const w = await world();
  const tg = w.teamGames[teamId] ?? [];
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
      if (Date.parse(g.date) < Date.parse(log[log.length - 1].date)) break; // before he joined
      missed++;
    }
    if (!missed) continue;

    // How teammates' usage changed in this season's games he missed, against games he played.
    const without = tg.filter((g) => !w.playedIn.get(g.gi)?.has(p.id)).map((g) => g.gi);
    const withSet = new Set(tg.filter((g) => w.playedIn.get(g.gi)?.has(p.id)).map((g) => g.gi));
    const impact: Absence["usageImpact"] = [];
    if (without.length >= 2) {
      for (const mate of Object.values(w.players)) {
        if (mate.teamId !== teamId || mate.id === p.id) continue;
        const ml = w.logs[mate.id] ?? [];
        const a = ml.filter((g) => withSet.has(gameIndex(w, teamId, g.date)));
        const b = ml.filter((g) => without.includes(gameIndex(w, teamId, g.date)));
        if (a.length < 3 || b.length < 2 || avg(ml.map((g) => g.minutes)) < 15) continue;
        const delta = avg(b.map((g) => g.stats.usg)) - avg(a.map((g) => g.stats.usg));
        if (delta >= 1) impact.push({ playerId: mate.id, delta: round1(delta), games: b.length });
      }
    }
    out.push({
      playerId: p.id, missed, lastPlayed: log[0]?.date ?? null, minutes: round1(mpg),
      usageImpact: impact.sort((x, y) => y.delta - x.delta).slice(0, 4),
    });
  }
  return out.sort((a, b) => b.minutes - a.minutes);
}

function gameIndex(w: World, teamId: string, date: string) {
  return w.teamGames[teamId]?.find((g) => g.date === date)?.gi ?? -1;
}

export async function getTeamContext(teamId: string, gameStartsAt: string): Promise<TeamContext> {
  const w = await world();
  const tg = w.teamGames[teamId] ?? [];
  const st = w.standings[teamId];
  const wins = st ? st[0] : tg.filter((g) => g.ts_ > g.os).length;
  const losses = st ? st[1] : tg.length - wins;
  const dayStart = (t: number) => Math.floor(t / DAY) * DAY;
  // NBA tip-offs are evenings in the US, so shift back 8 hours before comparing calendar days.
  const shift = 8 * 3600000;
  const rest = tg[0] ? Math.max(0, Math.round((dayStart(Date.parse(gameStartsAt) - shift) - dayStart(Date.parse(tg[0].date) - shift)) / DAY) - 1) : 3;

  const ranks = (fn: (t: string) => number, highFirst: boolean) => {
    const vals = Object.keys(w.teamGames).map((t) => [t, fn(t)] as const);
    const mine = fn(teamId);
    return vals.filter(([, v]) => (highFirst ? v > mine : v < mine)).length + 1;
  };
  const pace = (t: string) =>
    avg((w.teamGames[t] ?? []).slice(0, 20).map((g) => {
      const rows = (w.rowsByGame.get(g.gi) ?? []);
      const poss = (side: boolean) => {
        const s = rows.filter((r) => (r.team === t) === side).reduce((acc, r) => {
          acc.fga += r.stats.fga; acc.oreb += r.stats.oreb; acc.tov += r.stats.tov; acc.fta += r.stats.fta;
          return acc;
        }, { fga: 0, oreb: 0, tov: 0, fta: 0 });
        return s.fga - s.oreb + s.tov + 0.44 * s.fta;
      };
      return (poss(true) + poss(false)) / 2;
    }));
  const allowedPts = (t: string) => {
    const s = w.standings[t];
    if (s && s[0] + s[1]) return s[3] / (s[0] + s[1]);
    return avg((w.teamGames[t] ?? []).map((g) => g.os));
  };

  return {
    teamId, record: `${wins}-${losses}`, restDays: rest, backToBack: rest === 0,
    paceRank: ranks(pace, true), defRank: ranks(allowedPts, false),
    last: tg.slice(0, 8).map((g) => ({
      date: g.date, opponentId: g.opp, home: g.home, result: g.ts_ > g.os ? "W" : "L", score: `${g.ts_}-${g.os}`,
    })),
  };
}

export async function getDvp(teamId: string, pos: string): Promise<DvpRow[]> {
  const w = await world();
  const p = pos as Pos;
  return DVP_STATS.map(({ key, label }) => {
    const mine = allowedAvg(w, teamId, p, key, "szn");
    const lg = leagueAllowed(w, p, key, "szn");
    return {
      stat: key, label, allowed: round1(mine),
      rank: { szn: dvpRank(w, teamId, p, key, "szn"), l10: dvpRank(w, teamId, p, key, "l10"), l5: dvpRank(w, teamId, p, key, "l5") },
      vsLeague: lg ? mine / lg - 1 : 0,
    };
  });
}

export async function getDvpWindow(teamId: string, pos: string, window: "szn" | "l10" | "l5") {
  const w = await world();
  const p = pos as Pos;
  return Object.fromEntries(PER_GAME_KEYS.map((key) => {
    const lg = leagueAllowed(w, p, key, window);
    return [key, lg ? allowedAvg(w, teamId, p, key, window) / lg - 1 : 0];
  }));
}

/**
 * Same-position players who faced this opponent in the last 40 days, with production close to this player's.
 * The line shown for each is that player's own average going into the game, rounded to a half point.
 */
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
      rows.push({
        t, playerId: p.id, daysAgo, minutes: g.minutes, value: m.value(g.stats),
        line, book: line === null ? null : "model", result: g.result, home: g.home,
      });
    });
  }
  return rows.sort((a, b) => b.t - a.t).slice(0, 12).map(({ t: _t, ...rest }) => rest);
}

export async function getRankings(playerId: string): Promise<RankingRow[]> {
  const w = await world();
  const pool = Object.keys(w.logs).filter((id) => w.logs[id].length >= 10 && avg(w.logs[id].map((g) => g.minutes)) >= 15);
  if (!pool.includes(playerId)) pool.push(playerId);
  const avgs = new Map(pool.map((id) => [id, seasonAverages(w.logs[id] ?? [])]));
  const mine = avgs.get(playerId)!;
  return NBA_STATS.filter((s) => s.key !== "pf").map((s) => {
    const higherBetter = s.key !== "tov";
    const vals = pool.map((id) => avgs.get(id)![s.key]);
    const rank = vals.filter((v) => (higherBetter ? v > mine[s.key] : v < mine[s.key])).length + 1;
    return { stat: s.key, label: s.long, value: round1(mine[s.key]), rank, of: pool.length };
  });
}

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
    spread: o?.spread
      ? { line: o.spread.line, prices: pick(o.spread.sel, o.spread.prices, ["HOME", "AWAY"]).map((x) => ({ book: x.book, home: x.a[0], moveHome: x.a[1], away: x.b[0], moveAway: x.b[1] })) }
      : null,
    total: o?.total
      ? { line: o.total.line, prices: pick(o.total.sel, o.total.prices, ["OVER", "UNDER"]).map((x) => ({ book: x.book, over: x.a[0], moveOver: x.a[1], under: x.b[0], moveUnder: x.b[1] })) }
      : null,
    prediction: u.pred ? { home: u.pred.home, away: u.pred.away, confidence: u.pred.confidence } : null,
  };
}
