/*
 * Seeded sample data for the NBA adapter.
 * Team names are real; every player is fictional and every number is generated.
 * Nothing here should be read as a real stat line or a real price.
 */
import { rng, hash } from "@/lib/rng";
import type {
  BookPrice, DepthSlot, DvpRow, Game, GameLogEntry, Grade, Injury, LineSnapshot, PlayType,
  Player, PlayerDetail, Prop, RankingRow, ShotZone, SimilarRow, Slate, StatLine, Team, TeamContext,
} from "../../types";
import { NBA_MARKETS, NBA_MARKET_MAP, NBA_STATS, DVP_STATS } from "./markets";
import { NBA_TEAMS, VENUES, BOOKS } from "./teams";
import { hitRates } from "../../derive";

const POSITIONS = ["PG", "SG", "SF", "PF", "C"] as const;
type Pos = (typeof POSITIONS)[number];

const FIRST = [
  "Darius", "Corin", "Malik", "Theo", "Jordan", "Isaiah", "Andre", "Kellan", "Reggie", "Tobias", "Nikola",
  "Emeka", "Silas", "Quentin", "Rafael", "Desmond", "Owen", "Lamar", "Callum", "Bastien", "Xavier", "Idris",
  "Jalen", "Matteo", "Kofi", "Brennan", "Dorian", "Ezra", "Hassan", "Luka", "Marlon", "Tyrese", "Wendell",
  "Cyrus", "Grady", "Anfernee", "Rohan", "Sekou", "Viktor", "Ambrose", "Deacon", "Femi", "Jovan", "Kenji",
  "Lennox", "Mateus", "Odell", "Pascal", "Rasheed", "Stellan", "Trey", "Ulysses", "Vance", "Zeke",
];
const LAST = [
  "Whitlock", "Okonkwo", "Pruitt", "Castellano", "Varga", "Ashby", "Delacroix", "Mbeki", "Halvorsen", "Quarles",
  "Brightwater", "Ferreira", "Lindqvist", "Oyelaran", "Tatum-Reed", "Holloway", "Nkemelu", "Strand", "Abernathy",
  "Marchetti", "Kowalczyk", "Rutledge", "Seck", "Vasquez-Hall", "Ellery", "Garroway", "Dumont", "Achterberg",
  "Penrose", "Ibekwe", "Calloway", "Sorensen", "Beaumont", "Kalu", "Radovic", "Thibodeaux", "Wainwright",
  "Mensah", "Larkspur", "Petrakis", "Ozturk", "Fairbanks", "Hargrove", "Jovanovic", "Kingsley", "Lusk",
  "Montague", "Nwachukwu", "Ostrowski", "Prescott", "Rasmussen", "Sheffield", "Traore", "Underwood", "Voss",
  "Whitfield", "Yeboah", "Zielinski", "Adeyemi", "Bassett", "Cardenas", "Drummond-Kay", "Eriksen", "Fofana",
];

interface Profile {
  min: number; pts: number; reb: number; ast: number; fg3m: number; stl: number; blk: number;
  tov: number; pf: number; fta: number; ftPct: number;
}

const BASE: Record<Pos, Profile> = {
  PG: { min: 32, pts: 17, reb: 4.1, ast: 6.8, fg3m: 2.3, stl: 1.2, blk: 0.3, tov: 2.6, pf: 2.1, fta: 3.9, ftPct: 0.84 },
  SG: { min: 31, pts: 16.5, reb: 4.1, ast: 3.6, fg3m: 2.5, stl: 1.0, blk: 0.4, tov: 1.8, pf: 2.2, fta: 3.4, ftPct: 0.83 },
  SF: { min: 31, pts: 15, reb: 5.6, ast: 3.0, fg3m: 2.0, stl: 1.0, blk: 0.6, tov: 1.6, pf: 2.3, fta: 3.1, ftPct: 0.79 },
  PF: { min: 30, pts: 15, reb: 7.4, ast: 2.8, fg3m: 1.4, stl: 0.8, blk: 0.9, tov: 1.7, pf: 2.6, fta: 3.8, ftPct: 0.76 },
  C: { min: 28, pts: 13, reb: 10, ast: 2.4, fg3m: 0.5, stl: 0.7, blk: 1.5, tov: 1.8, pf: 2.9, fta: 4.2, ftPct: 0.7 },
};

const HEIGHTS: Record<Pos, [number, number]> = { PG: [73, 78], SG: [75, 79], SF: [77, 81], PF: [79, 83], C: [82, 86] };
const fmtHeight = (inches: number) => `${Math.floor(inches / 12)}'${inches % 12}`;

const roundHalf = (n: number) => Math.max(0.5, Math.floor(n) + 0.5);
const round1 = (n: number) => Math.round(n * 10) / 10;
const DAY = 86400000;

function poisson(r: ReturnType<typeof rng>, mean: number) {
  if (mean <= 0) return 0;
  if (mean > 12) return Math.max(0, Math.round(r.normal(mean, Math.sqrt(mean) * 1.1)));
  const L = Math.exp(-mean);
  let k = 0;
  let p = 1;
  do { k++; p *= r.next(); } while (p > L);
  return k - 1;
}

/* ---------------------------------------------------------------- world */

interface World {
  now: number;
  teams: Record<string, Team>;
  players: Record<string, Player>;
  profiles: Record<string, Profile>;
  rosters: Record<string, string[]>; // team id -> player ids (starters PG..C then bench PG..C)
  schedules: Record<string, { date: number; opp: string; home: boolean; ts: number; os: number }[]>;
  logs: Record<string, GameLogEntry[]>; // newest first
  strength: Record<string, number>;
  games: Game[];
  injuries: Record<string, Injury[]>;
  props: Prop[];
}

let world: World | null = null;

function dayStartUTC(t: number) {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function buildWorld(): World {
  const now = Date.now();
  const r = rng("ballr-nba-world");
  const teams = Object.fromEntries(NBA_TEAMS.map((t) => [t.id, t]));
  const strength = Object.fromEntries(NBA_TEAMS.map((t) => [t.id, r.range(0.3, 0.7)]));

  // Players
  const usedNames = new Set<string>();
  const players: Record<string, Player> = {};
  const profiles: Record<string, Profile> = {};
  const rosters: Record<string, string[]> = {};
  for (const t of NBA_TEAMS) {
    const ids: string[] = [];
    const starOrder = r.shuffle([0, 1, 2, 3, 4]);
    for (let slot = 0; slot < 10; slot++) {
      const pos = POSITIONS[slot % 5];
      const starter = slot < 5;
      let name = "";
      do { name = `${r.pick(FIRST)} ${r.pick(LAST)}`; } while (usedNames.has(name));
      usedNames.add(name);
      const id = `${t.id}-${slot}`;
      const [hMin, hMax] = HEIGHTS[pos];
      players[id] = {
        id, name, teamId: t.id, position: pos, height: fmtHeight(r.int(hMin, hMax)),
        number: r.int(0, 45), role: starter ? "starter" : "bench",
      };
      const base = BASE[pos];
      const tier = starter ? (starOrder[0] === slot ? 1.38 : starOrder[1] === slot ? 1.16 : 0.96) : 0.58;
      const v = (k: keyof Profile, spread = 0.22) => base[k] * tier * r.range(1 - spread, 1 + spread);
      profiles[id] = {
        min: starter ? Math.min(37.5, base.min * r.range(0.95, 1.12) * (tier > 1.1 ? 1.05 : 1)) : r.range(15, 24),
        pts: v("pts"), reb: v("reb", 0.28), ast: v("ast", 0.3), fg3m: v("fg3m", 0.4), stl: v("stl", 0.3),
        blk: v("blk", 0.45), tov: v("tov", 0.25) * (tier > 1.1 ? 1.1 : 1), pf: base.pf * r.range(0.8, 1.15) * (starter ? 1 : 0.75),
        fta: v("fta", 0.4), ftPct: Math.min(0.93, base.ftPct * r.range(0.9, 1.1)),
      };
      ids.push(id);
    }
    rosters[t.id] = ids;
  }

  // Team schedules: ~28 games played so far, newest first.
  const today = dayStartUTC(now);
  const schedules: World["schedules"] = {};
  for (const t of NBA_TEAMS) {
    const tr = rng(`sched-${t.id}`);
    const list: World["schedules"][string] = [];
    let d = today - tr.int(1, 2) * DAY;
    for (let i = 0; i < 28; i++) {
      let opp = tr.pick(NBA_TEAMS).id;
      while (opp === t.id) opp = tr.pick(NBA_TEAMS).id;
      const pWin = 0.5 + (strength[t.id] - strength[opp]) * 0.9;
      const win = tr.next() < pWin;
      const a = Math.round(tr.normal(115, 9));
      const margin = tr.int(1, 18);
      list.push({ date: d, opp, home: tr.next() < 0.5, ts: win ? a : a - margin, os: win ? a - margin : a });
      d -= tr.pick([1, 2, 2, 2, 3]) * DAY;
    }
    schedules[t.id] = list;
  }

  // Player logs follow their team schedule.
  const logs: Record<string, GameLogEntry[]> = {};
  for (const p of Object.values(players)) {
    const pr = profiles[p.id];
    const lr = rng(`log-${p.id}`);
    logs[p.id] = schedules[p.teamId].map((g) => {
      const min = Math.max(6, Math.min(44, Math.round(lr.normal(pr.min, 3.6))));
      const sc = min / pr.min;
      const fta = poisson(lr, pr.fta * sc);
      let ftm = 0;
      for (let i = 0; i < fta; i++) if (lr.next() < pr.ftPct) ftm++;
      const fg3m = poisson(lr, pr.fg3m * sc);
      const ptsTarget = Math.max(0, lr.normal(pr.pts * sc, Math.sqrt(pr.pts) * 1.25));
      const twos = Math.max(0, Math.round((ptsTarget - 3 * fg3m - ftm) / 2));
      const pts = twos * 2 + fg3m * 3 + ftm;
      const reb = poisson(lr, pr.reb * sc);
      const ast = poisson(lr, pr.ast * sc);
      const q1pts = Math.round(pts * lr.range(0.12, 0.4));
      const h1pts = q1pts + Math.round((pts - q1pts) * lr.range(0.28, 0.55));
      const stats: StatLine = {
        min, pts, reb, ast, fg3m, fgm: twos + fg3m, ftm, fta,
        stl: poisson(lr, pr.stl * sc), blk: poisson(lr, pr.blk * sc), tov: poisson(lr, pr.tov * sc),
        pf: Math.min(6, poisson(lr, pr.pf * sc)),
        q1pts, h1pts, q1ast: Math.round(ast * lr.range(0.1, 0.4)), q1reb: Math.round(reb * lr.range(0.12, 0.38)),
      };
      return {
        date: new Date(g.date).toISOString(), opponentId: g.opp, home: g.home,
        result: g.ts > g.os ? "W" : "L", teamScore: g.ts, oppScore: g.os, minutes: min, stats,
      };
    });
  }

  // Slate: two nights of games, tipping in the US evening.
  const sr = rng(`slate-${today}`);
  const order = sr.shuffle(NBA_TEAMS.map((t) => t.id));
  const tips = [0, 0, 0.5, 0.5, 1, 1, 2, 2, 2.5, 3, 3.5];
  const games: Game[] = [];
  const mk = (pairs: string[], dayOffset: number) => {
    for (let i = 0; i + 1 < pairs.length; i += 2) {
      const homeId = pairs[i];
      const awayId = pairs[i + 1];
      const startsAt = new Date(today + dayOffset * DAY + tips[(i / 2) % tips.length] * 3600000).toISOString();
      games.push({ id: `g-${homeId}-${awayId}-${dayOffset}`, sport: "nba", startsAt, homeId, awayId, venue: VENUES[homeId] });
    }
  };
  mk(order.slice(0, 18), 1);
  mk(order.slice(18, 30), 2);
  games.sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  // Injuries
  const injuries: Record<string, Injury[]> = {};
  const DETAILS = ["Left ankle sprain", "Right hamstring tightness", "Illness", "Lower back soreness", "Right knee contusion", "Rest", "Left calf strain", "Concussion protocol"];
  for (const t of NBA_TEAMS) {
    const ir = rng(`inj-${t.id}`);
    const n = ir.pick([0, 1, 1, 2, 2, 3]);
    const pool = ir.shuffle(rosters[t.id].slice());
    injuries[t.id] = pool.slice(0, n).map((pid) => {
      const status = ir.pick(["OUT", "OUT", "DOUBT", "Q", "Q", "PROB"] as const);
      const pos = players[pid].position;
      const mates = rosters[t.id].filter((id) => id !== pid);
      const near = mates
        .filter((id) => Math.abs(POSITIONS.indexOf(players[id].position as Pos) - POSITIONS.indexOf(pos as Pos)) <= 1)
        .slice(0, 3);
      const weight = players[pid].role === "starter" ? 1 : 0.4;
      return {
        playerId: pid, status, detail: ir.pick(DETAILS),
        updated: new Date(now - ir.int(1, 30) * 3600000).toISOString(),
        usageImpact: near.map((id) => ({ playerId: id, delta: round1(ir.range(0.6, 4.2) * weight) })),
      };
    });
  }

  const w: World = { now, teams, players, profiles, rosters, schedules, logs, strength, games, injuries, props: [] };
  world = w;
  w.props = buildProps(w);
  return w;
}

function W(): World {
  return world ?? buildWorld();
}

/* ---------------------------------------------------------------- defence */

const dvpCache = new Map<string, number[]>();
const LEAGUE_ALLOWED: Record<string, (p: Pos) => number> = {
  pts: (p) => BASE[p].pts * 1.05, reb: (p) => BASE[p].reb, ast: (p) => BASE[p].ast, tov: (p) => BASE[p].tov * 0.9,
  pf: (p) => BASE[p].pf * 0.85, fgm: (p) => BASE[p].pts * 0.37, fg3m: (p) => BASE[p].fg3m * 0.92,
  ftm: (p) => BASE[p].fta * BASE[p].ftPct, stl: (p) => BASE[p].stl, blk: (p) => BASE[p].blk,
};

/** Allowed-per-game for all 30 teams against a position, for one stat/season/window. */
function dvpValues(pos: string, stat: string, season: string, window: "szn" | "l10" | "l5") {
  const key = `${pos}|${stat}|${season}|${window}`;
  const hit = dvpCache.get(key);
  if (hit) return hit;
  const base = (LEAGUE_ALLOWED[stat] ?? LEAGUE_ALLOWED.pts)(pos as Pos);
  const noise = window === "szn" ? 0.1 : window === "l10" ? 0.16 : 0.22;
  const vals = NBA_TEAMS.map((t) => {
    const tr = rng(`dvp-${t.id}-${pos}-${stat}-${season}`);
    const team = (0.5 - W().strength[t.id]) * 0.18 + tr.normal(0, 0.09);
    const wr = rng(`dvpw-${t.id}-${pos}-${stat}-${season}-${window}`);
    return Math.max(0.1, base * (1 + team + (window === "szn" ? 0 : wr.normal(0, noise))));
  });
  dvpCache.set(key, vals);
  return vals;
}

function rankOf(vals: number[], idx: number) {
  // rank 1 = allows the least = toughest
  return vals.filter((v) => v < vals[idx]).length + 1;
}

export function dvpRank(teamId: string, pos: string, stat: string, season = "2026", window: "szn" | "l10" | "l5" = "szn") {
  const idx = NBA_TEAMS.findIndex((t) => t.id === teamId);
  return rankOf(dvpValues(pos, stat, season, window), idx);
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

export function getDvp(teamId: string, pos: string, season: string): DvpRow[] {
  const idx = NBA_TEAMS.findIndex((t) => t.id === teamId);
  return DVP_STATS.map(({ key, label }) => {
    const szn = dvpValues(pos, key, season, "szn");
    const avg = szn.reduce((a, b) => a + b, 0) / szn.length;
    return {
      stat: key, label, allowed: round1(szn[idx]),
      rank: { szn: rankOf(szn, idx), l10: rankOf(dvpValues(pos, key, season, "l10"), idx), l5: rankOf(dvpValues(pos, key, season, "l5"), idx) },
      vsLeague: szn[idx] / avg - 1,
    };
  });
}

export function getDvpWindow(teamId: string, pos: string, season: string, window: "szn" | "l10" | "l5") {
  const idx = NBA_TEAMS.findIndex((t) => t.id === teamId);
  return Object.fromEntries(
    DVP_STATS.map(({ key }) => {
      const vals = dvpValues(pos, key, season, window);
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      return [key, vals[idx] / avg - 1];
    }),
  );
}

/* ---------------------------------------------------------------- props */

function avg(nums: number[]) {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
}
function sd(nums: number[]) {
  const m = avg(nums);
  return Math.sqrt(avg(nums.map((n) => (n - m) ** 2))) || 1;
}
function phi(z: number) {
  // standard normal CDF
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}
const price = (p: number) => Math.round(Math.min(5.5, Math.max(1.12, 1 / (Math.min(0.97, Math.max(0.03, p)) * 1.045))) * 100) / 100;

function eligible(marketId: string, s: Record<string, number>, starter: boolean): boolean {
  switch (marketId) {
    case "pts": return s.pts >= 5;
    case "ast": return s.ast >= 1.5;
    case "reb": return s.reb >= 2.5;
    case "fg3m": return s.fg3m >= 0.8;
    case "pa": case "pr": case "ra": case "pra": return s.pts >= 8;
    case "dd": return (s.reb >= 7 || s.ast >= 6) && s.pts >= 10;
    case "td": return s.reb >= 6.5 && s.ast >= 6;
    case "fpp": case "fud": return s.min >= 22;
    case "q1pts": case "q1ast": case "q1reb": case "h1pts": return starter && s.pts >= 10;
    case "stl": return s.stl >= 0.8;
    case "blk": return s.blk >= 0.7;
    case "sb": return s.stl + s.blk >= 1.4;
    case "tov": return s.tov >= 1.6;
    case "pf": return starter && s.pf >= 2;
    case "fta": return s.fta >= 2.8;
    default: return false;
  }
}

function seasonAverages(log: GameLogEntry[]) {
  const keys = Object.keys(log[0]?.stats ?? {});
  return Object.fromEntries(keys.map((k) => [k, avg(log.map((g) => g.stats[k]))]));
}

function buildProps(w: World): Prop[] {
  const props: Prop[] = [];
  for (const game of w.games) {
    for (const [teamId, oppId] of [[game.homeId, game.awayId], [game.awayId, game.homeId]]) {
      const out = new Set(w.injuries[teamId].filter((i) => i.status === "OUT").map((i) => i.playerId));
      for (const pid of w.rosters[teamId]) {
        if (out.has(pid)) continue;
        const pl = w.players[pid];
        const log = w.logs[pid];
        const s = seasonAverages(log);
        for (const m of NBA_MARKETS) {
          if (!eligible(m.id, s, pl.role === "starter")) continue;
          const pr = rng(`prop-${game.id}-${pid}-${m.id}`);
          const vals = log.map((g) => m.value(g.stats));
          const mean = avg(vals);
          const spread = sd(vals);
          const line = m.kind === "yesno" ? 0.5 : roundHalf(mean * pr.range(0.92, 1.06));
          const oppRank = dvpRank(oppId, pl.position, m.primaryStat);
          const l10vals = vals.slice(0, 10);
          const projRaw = 0.5 * avg(l10vals) + 0.5 * mean;
          const projection = projRaw * (1 + ((oppRank - 15.5) / 15.5) * 0.08);
          const pOver = m.kind === "yesno"
            ? Math.min(0.92, Math.max(0.04, (vals.filter((v) => v > 0).length + 1) / (vals.length + 3)))
            : 1 - phi((line - projection) / spread);

          const books = pr.shuffle(BOOKS.slice()).slice(0, pr.int(2, 5));
          const openedAt = w.now - pr.int(14, 40) * 3600000;
          const prices: BookPrice[] = books.map((b) => {
            const br = rng(`bp-${game.id}-${pid}-${m.id}-${b.id}`);
            const shift = m.kind === "yesno" || line < 2 ? 0 : br.pick([0, 0, 0, 0, -1, 1]);
            const bl = Math.max(0.5, line + shift);
            const pO = m.kind === "yesno" ? pOver : 1 - phi((bl - projection) / spread);
            const over = price(pO + br.normal(0, 0.025));
            const under = price(1 - pO + br.normal(0, 0.025));
            const moved = br.next() < 0.45;
            const openLine = moved && m.kind === "ou" ? Math.max(0.5, bl + br.pick([-1, -0.5, 0.5, 1].filter((x) => bl + x >= 0.5))) : bl;
            return {
              book: b.id, line: bl, over, under, openLine,
              openOver: Math.round((over + br.normal(0, 0.06)) * 100) / 100,
              openUnder: Math.round((under + br.normal(0, 0.06)) * 100) / 100,
              openedAt: new Date(openedAt + br.int(0, 90) * 60000).toISOString(),
              updatedAt: new Date(w.now - br.int(5, 600) * 60000).toISOString(),
            };
          });
          const head = prices.find((p) => p.line === line) ?? prices[0];
          const l10 = log.slice(0, 10).reverse().map((g) => {
            const v = m.value(g.stats);
            return { value: v, hit: v > line, date: g.date, opp: w.teams[g.opponentId].abbr };
          });
          // Edge = model probability minus the probability implied by the price, on the better side.
          const pHead = m.kind === "yesno" ? pOver : 1 - phi((head.line - projection) / spread);
          const eOver = pHead - 1 / head.over;
          const eUnder = 1 - pHead - 1 / head.under;
          const edge = eOver >= eUnder ? eOver : -eUnder;
          props.push({
            id: `${game.id}:${pid}:${m.id}`, sport: "nba", playerId: pid, gameId: game.id, marketId: m.id,
            line, book: head.book, over: head.over, under: head.under, prices, l10,
            hits: l10.filter((x) => x.hit).length, grade: gradeFromRank(oppRank), oppRank,
            rates: hitRates(vals, line),
            recent: log.slice(0, 20).reverse().map((g) => ({ value: m.value(g.stats), date: g.date, opp: w.teams[g.opponentId].abbr, home: g.home })),
            projection: m.kind === "yesno" ? pOver : round1(projection), edge,
            lean: edge > 0.03 ? "over" : edge < -0.03 ? "under" : "none",
          });
        }
      }
    }
  }
  return props;
}

/* ---------------------------------------------------------------- public API */

export function getSlate(): Slate {
  const w = W();
  return {
    sport: "nba", games: w.games, teams: w.teams, players: w.players, props: w.props,
    generatedAt: new Date(w.now).toISOString(), source: "sample",
  };
}

export function getPlayerDetail(playerId: string): PlayerDetail | null {
  const w = W();
  const player = w.players[playerId];
  if (!player) return null;
  const game = w.games.find((g) => g.homeId === player.teamId || g.awayId === player.teamId);
  if (!game) return null;
  const oppId = game.homeId === player.teamId ? game.awayId : game.homeId;
  const log = w.logs[playerId];
  const pr = w.profiles[playerId];
  const r = rng(`prev-${playerId}`);
  const prev: StatLine = {
    pts: pr.pts * r.range(0.82, 1.05), reb: pr.reb * r.range(0.85, 1.05), ast: pr.ast * r.range(0.85, 1.05),
    fg3m: pr.fg3m * r.range(0.8, 1.05), stl: pr.stl * r.range(0.85, 1.1), blk: pr.blk * r.range(0.8, 1.1),
    tov: pr.tov * r.range(0.9, 1.1), pf: pr.pf * r.range(0.9, 1.1), fta: pr.fta * r.range(0.8, 1.05), min: pr.min * r.range(0.88, 1.02),
  };
  return {
    player, team: w.teams[player.teamId], game, opponent: w.teams[oppId],
    props: w.props.filter((p) => p.playerId === playerId),
    averages: {
      "2026": { games: log.length, stats: seasonAverages(log) },
      "2025": { games: r.int(58, 79), stats: prev },
    },
    log,
  };
}

export function getDepthChart(teamId: string): DepthSlot[] {
  const ids = W().rosters[teamId];
  return POSITIONS.map((pos, i) => ({ position: pos, starter: ids[i], second: ids[i + 5] }));
}

export function getInjuries(teamId: string): Injury[] {
  return W().injuries[teamId] ?? [];
}

export function getTeamContext(teamId: string, gameStartsAt: string): TeamContext {
  const w = W();
  const s = w.schedules[teamId];
  const wins = s.filter((g) => g.ts > g.os).length;
  const rest = Math.max(0, Math.round((dayStartUTC(Date.parse(gameStartsAt)) - s[0].date) / DAY) - 1);
  const r = rng(`ctx-${teamId}`);
  const ranks = (key: string) => {
    const vals = NBA_TEAMS.map((t) => rng(`${key}-${t.id}`).next() + w.strength[t.id] * (key === "def" ? -0.5 : 0));
    return rankOf(vals, NBA_TEAMS.findIndex((t) => t.id === teamId));
  };
  void r;
  return {
    teamId, record: `${wins}-${s.length - wins}`, restDays: rest, backToBack: rest === 0,
    paceRank: ranks("pace"), defRank: ranks("def"),
    last: s.slice(0, 8).map((g) => ({
      date: new Date(g.date).toISOString(), opponentId: g.opp, home: g.home,
      result: g.ts > g.os ? "W" : "L", score: `${g.ts}-${g.os}`,
    })),
  };
}

const ZONES: { id: ShotZone["id"]; label: string }[] = [
  { id: "atb3", label: "Above the break 3" }, { id: "mid", label: "Mid-range" }, { id: "paint", label: "Paint (non-RA)" },
  { id: "lc3", label: "Left corner 3" }, { id: "rc3", label: "Right corner 3" }, { id: "ra", label: "Restricted area" },
];
const ZONE_TEMPLATE: Record<Pos, Record<ShotZone["id"], number>> = {
  PG: { ra: 0.26, paint: 0.1, mid: 0.12, lc3: 0.04, rc3: 0.04, atb3: 0.44 },
  SG: { ra: 0.22, paint: 0.08, mid: 0.14, lc3: 0.07, rc3: 0.07, atb3: 0.42 },
  SF: { ra: 0.3, paint: 0.1, mid: 0.12, lc3: 0.08, rc3: 0.08, atb3: 0.32 },
  PF: { ra: 0.4, paint: 0.14, mid: 0.1, lc3: 0.06, rc3: 0.06, atb3: 0.24 },
  C: { ra: 0.6, paint: 0.2, mid: 0.08, lc3: 0.02, rc3: 0.02, atb3: 0.08 },
};

export function getShotProfile(playerId: string, oppId: string, season: string): ShotZone[] {
  const w = W();
  const pos = w.players[playerId].position as Pos;
  const r = rng(`shots-${playerId}-${season}`);
  const raw = ZONES.map((z) => ZONE_TEMPLATE[pos][z.id] * r.range(0.6, 1.45));
  const total = raw.reduce((a, b) => a + b, 0);
  return ZONES.map((z, i) => {
    const vals = NBA_TEAMS.map((t) => rng(`zone-${t.id}-${z.id}-${season}`).next() - w.strength[t.id] * 0.3);
    return { id: z.id, label: z.label, share: raw[i] / total, oppRank: rankOf(vals, NBA_TEAMS.findIndex((t) => t.id === oppId)) };
  });
}

const PLAY_TYPES = ["Pick and roll handler", "Spot up", "Transition", "Isolation", "Cut", "Off screen", "Post up", "Roll man"];
const PT_TEMPLATE: Record<Pos, number[]> = {
  PG: [0.36, 0.16, 0.16, 0.12, 0.04, 0.06, 0.01, 0.01],
  SG: [0.22, 0.24, 0.17, 0.1, 0.06, 0.12, 0.02, 0.02],
  SF: [0.12, 0.3, 0.18, 0.1, 0.1, 0.08, 0.05, 0.03],
  PF: [0.06, 0.26, 0.14, 0.08, 0.14, 0.04, 0.12, 0.12],
  C: [0.01, 0.1, 0.12, 0.03, 0.22, 0.01, 0.2, 0.28],
};

export function getPlayTypes(playerId: string, oppId: string): PlayType[] {
  const w = W();
  const pos = w.players[playerId].position as Pos;
  const r = rng(`pt-${playerId}`);
  const raw = PT_TEMPLATE[pos].map((f) => f * r.range(0.7, 1.35));
  const total = raw.reduce((a, b) => a + b, 0);
  return PLAY_TYPES.map((name, i) => {
    const vals = NBA_TEAMS.map((t) => rng(`ptd-${t.id}-${name}`).next() - w.strength[t.id] * 0.25);
    return {
      name, freq: raw[i] / total, ppp: Math.round(r.range(0.82, 1.22) * 100) / 100,
      oppRank: rankOf(vals, NBA_TEAMS.findIndex((t) => t.id === oppId)),
    };
  })
    .filter((p) => p.freq >= 0.03)
    .sort((a, b) => b.freq - a.freq);
}

export function getSimilar(playerId: string, oppId: string, position: string, marketId: string): SimilarRow[] {
  const w = W();
  const m = NBA_MARKET_MAP[marketId];
  const rows: (SimilarRow & { t: number })[] = [];
  for (const p of Object.values(w.players)) {
    if (p.id === playerId || p.position !== position || p.teamId === oppId) continue;
    const log = w.logs[p.id];
    const mean = avg(log.map((g) => m.value(g.stats)));
    if (m.kind === "ou" && mean < 0.6) continue;
    for (const g of log) {
      if (g.opponentId !== oppId) continue;
      const t = Date.parse(g.date);
      const daysAgo = Math.max(1, Math.round((w.now - t) / DAY));
      if (daysAgo > 40) continue;
      const r = rng(`sim-${p.id}-${g.date}-${marketId}`);
      const hasLine = r.next() > 0.15;
      rows.push({
        t, playerId: p.id, daysAgo, minutes: g.minutes, value: m.value(g.stats),
        line: hasLine ? (m.kind === "yesno" ? 0.5 : roundHalf(mean * r.range(0.92, 1.05))) : null,
        book: hasLine ? r.pick(BOOKS).id : null, result: g.result, home: g.home,
      });
    }
  }
  return rows.sort((a, b) => b.t - a.t).slice(0, 10).map(({ t: _t, ...rest }) => rest);
}

export function getRankings(playerId: string): RankingRow[] {
  const w = W();
  const pool = Object.values(w.players).filter((p) => avg(w.logs[p.id].map((g) => g.minutes)) >= 15);
  const avgs = new Map(pool.map((p) => [p.id, seasonAverages(w.logs[p.id])]));
  const mine = seasonAverages(w.logs[playerId]);
  return NBA_STATS.filter((s) => s.key !== "pf").map((s) => {
    const higherBetter = s.key !== "tov";
    const vals = pool.map((p) => avgs.get(p.id)![s.key]);
    const rank = vals.filter((v) => (higherBetter ? v > mine[s.key] : v < mine[s.key])).length + 1;
    return { stat: s.key, label: s.long, value: round1(mine[s.key]), rank, of: pool.length };
  });
}

export function getLineHistory(prop: Prop): LineSnapshot[] {
  const snaps: LineSnapshot[] = [];
  for (const p of prop.prices) {
    const r = rng(`hist-${prop.id}-${p.book}`);
    const t0 = Date.parse(p.openedAt);
    const t1 = Date.parse(p.updatedAt);
    const steps = r.int(1, 3);
    snaps.push({ at: p.openedAt, book: p.book, line: p.openLine, over: p.openOver, under: p.openUnder });
    for (let i = 1; i <= steps; i++) {
      const f = i / (steps + 1);
      const line = i === steps ? p.line : r.next() < 0.5 ? p.openLine : p.line;
      snaps.push({
        at: new Date(t0 + (t1 - t0) * f).toISOString(), book: p.book, line,
        over: Math.round((p.openOver + (p.over - p.openOver) * f + r.normal(0, 0.02)) * 100) / 100,
        under: Math.round((p.openUnder + (p.under - p.openUnder) * f + r.normal(0, 0.02)) * 100) / 100,
      });
    }
    snaps.push({ at: p.updatedAt, book: p.book, line: p.line, over: p.over, under: p.under });
  }
  return snaps.sort((a, b) => a.at.localeCompare(b.at));
}

export function teamRoster(teamId: string) {
  return W().rosters[teamId] ?? [];
}

export { hash };
