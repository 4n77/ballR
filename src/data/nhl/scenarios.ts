import type { NhlWorld } from "./world";
import type { RawGame } from "./types";

/** A goal from one side's view: minutes into the game (overtime after 60) and whether that side scored. */
export interface G { t: number; me: boolean }

export type Kind = "res" | "next" | "more" | "win";
export const OUTCOMES: Record<Kind, [string, string, string]> = {
  res: ["Win in 60", "Overtime", "Loss in 60"],
  win: ["Win in 60", "Win in OT", "Loss"],
  next: ["Score next", "No more goals", "Concede next"],
  more: ["3+ more", "1-2 more", "No more"],
};

export interface Scenario { id: string; title: string; kind: Kind; at: (goals: G[]) => number }

const before = (goals: G[], t: number) => goals.filter((g) => g.t < t);
const diff = (goals: G[]) => goals.reduce((s, g) => s + (g.me ? 1 : -1), 0);
const reached = (f: number, a: number) => (goals: G[]) => {
  let x = 0, y = 0;
  for (let i = 0; i < goals.length; i++) {
    if (goals[i].me) x++; else y++;
    if (x === f && y === a) return i + 1;
  }
  return -1;
};
const after = (t: number, test: (d: number) => boolean) => (goals: G[]) => { const b = before(goals, t); return test(diff(b)) ? b.length : -1; };

export const SCENARIOS: Scenario[] = [
  { id: "first", title: "{T} score first", kind: "res", at: (g) => (g[0]?.me ? 1 : -1) },
  { id: "cfirst", title: "{T} concede first", kind: "res", at: (g) => (g[0] && !g[0].me ? 1 : -1) },
  { id: "down1", title: "{T} go 1-0 down: next goal", kind: "next", at: (g) => (g[0] && !g[0].me ? 1 : -1) },
  { id: "up2", title: "{T} go 2-0 up", kind: "res", at: reached(2, 0) },
  { id: "down2", title: "{T} go 2-0 down: next goal", kind: "next", at: reached(0, 2) },
  { id: "down2r", title: "{T} go 2-0 down: result", kind: "res", at: reached(0, 2) },
  { id: "p1lead", title: "{T} lead after the 1st", kind: "res", at: after(20, (d) => d > 0) },
  { id: "p1trail", title: "{T} trail after the 1st", kind: "res", at: after(20, (d) => d < 0) },
  { id: "p1zero", title: "it's 0-0 after the 1st: more goals", kind: "more", at: (g) => (before(g, 20).length === 0 ? 0 : -1) },
  { id: "p2lead", title: "{T} lead after two", kind: "res", at: after(40, (d) => d > 0) },
  { id: "p2level", title: "it's level after two", kind: "win", at: after(40, (d) => d === 0) },
  { id: "p2trail1", title: "{T} trail by one after two", kind: "res", at: after(40, (d) => d === -1) },
];

/** 60-minute goals decide "res"; overtime counts for "win" and "next". */
function outcome(kind: Kind, goals: G[], i: number, won: boolean): 0 | 1 | 2 {
  const reg = goals.filter((g) => g.t < 60);
  if (kind === "res") { const d = diff(reg); return d > 0 ? 0 : d === 0 ? 1 : 2; }
  if (kind === "win") { const d = diff(reg); return d > 0 ? 0 : d < 0 ? 2 : won ? 1 : 2; }
  if (kind === "next") { const n = goals[i]; return !n ? 1 : n.me ? 0 : 2; }
  const more = reg.length - i;
  return more >= 3 ? 0 : more >= 1 ? 1 : 2;
}

export interface Tally { n: number; c: [number, number, number] }
const empty = (): Tally => ({ n: 0, c: [0, 0, 0] });
function add(t: Tally, s: Scenario, goals: G[], won: boolean) {
  const i = s.at(goals);
  if (i < 0) return;
  t.n++;
  t.c[outcome(s.kind, goals, i, won)]++;
}

export function view(g: RawGame, team: number): { goals: G[]; won: boolean } {
  const home = g.h === team;
  return {
    goals: g.goals.filter((x) => x[0] <= 4).map((x) => ({ t: (x[0] - 1) * 20 + x[1] / 60, me: (x[2] === 1) === home })).sort((a, b) => a.t - b.t),
    won: home ? g.s[0] > g.s[1] : g.s[1] > g.s[0],
  };
}

export function teamTallies(w: NhlWorld, team: number) {
  const out = SCENARIOS.map(empty);
  for (const g of w.byTeam.get(team) ?? []) {
    if (g.po) continue;
    const v = view(g, team);
    SCENARIOS.forEach((s, k) => add(out[k], s, v.goals, v.won));
  }
  return out;
}

const leagueCache = new WeakMap<NhlWorld, Map<boolean, Tally[]>>();
export function leagueTallies(w: NhlWorld, home: boolean) {
  let c = leagueCache.get(w);
  if (!c) { c = new Map(); leagueCache.set(w, c); }
  if (c.has(home)) return c.get(home)!;
  const out = SCENARIOS.map(empty);
  for (const g of w.games) {
    if (g.po) continue;
    const v = view(g, home ? g.h : g.a);
    SCENARIOS.forEach((s, k) => add(out[k], s, v.goals, v.won));
  }
  c.set(home, out);
  return out;
}

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function poisson(l: number, r: () => number) {
  const L = Math.exp(-l);
  let k = 0, p = 1;
  do { k++; p *= r(); } while (p > L);
  return k - 1;
}

/**
 * The game played 20,000 times at the pre-match expected goals, each goal timed like a real
 * regulation goal this season. A level game goes to overtime, won at the model's overtime chance.
 */
export function modelTallies(w: NhlWorld, lh: number, la: number, otHome: number, seed: number) {
  const mins = w.games.flatMap((g) => g.goals.filter((x) => x[0] <= 3 && x[6] !== 3).map((x) => (x[0] - 1) * 20 + x[1] / 60));
  const r = rng(seed);
  const home = SCENARIOS.map(empty), away = SCENARIOS.map(empty);
  if (!mins.length) return { home, away };
  for (let k = 0; k < 20000; k++) {
    const goals: { t: number; h: boolean }[] = [];
    for (let i = poisson(lh, r); i > 0; i--) goals.push({ t: mins[Math.floor(r() * mins.length)], h: true });
    for (let i = poisson(la, r); i > 0; i--) goals.push({ t: mins[Math.floor(r() * mins.length)], h: false });
    goals.sort((a, b) => a.t - b.t);
    const d = goals.reduce((s, g) => s + (g.h ? 1 : -1), 0);
    let homeWon = d > 0;
    if (d === 0) {
      homeWon = r() < otHome;
      // Three in four overtimes end with a goal; the rest go to a shootout, with no goal logged.
      if (r() < 0.75) goals.push({ t: 60 + r() * 5, h: homeWon });
    }
    const gh = goals.map((g) => ({ t: g.t, me: g.h })), ga = goals.map((g) => ({ t: g.t, me: !g.h }));
    SCENARIOS.forEach((s, i) => { add(home[i], s, gh, homeWon); add(away[i], s, ga, !homeWon); });
  }
  return { home, away };
}
