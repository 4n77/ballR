import type { SoccerWorld } from "./world";
import type { RawMatch } from "./types";

/** A goal from one side's point of view: minute (added time as hundredths) and whether that side scored it. */
export interface G { t: number; me: boolean }

/** What a scenario measures once it is triggered: the result, the next goal, or how many more goals. */
export type Kind = "res" | "next" | "more";
export const OUTCOMES: Record<Kind, [string, string, string]> = {
  res: ["Win", "Draw", "Loss"],
  next: ["Score next", "No more goals", "Concede next"],
  more: ["2+ more", "1 more", "No more"],
};

export interface Scenario {
  id: string;
  /** Title with {T} for the team. */
  title: string;
  kind: Kind;
  /** Goals counted at the moment the scenario starts, or -1 if it never happened. `now` is the minute reached. */
  at: (goals: G[], now: number) => number;
}

const before = (goals: G[], t: number) => goals.filter((g) => g.t < t);
const diff = (goals: G[]) => goals.reduce((s, g) => s + (g.me ? 1 : -1), 0);
/** The first point the score stood at f-a (to this side), as goals counted. */
const reached = (f: number, a: number) => (goals: G[]) => {
  let x = 0, y = 0;
  if (x === f && y === a) return 0;
  for (let i = 0; i < goals.length; i++) {
    if (goals[i].me) x++; else y++;
    if (x === f && y === a) return i + 1;
  }
  return -1;
};
const HT = 46;
const atMinute = (t: number, test: (d: number) => boolean) => (goals: G[], now: number) => {
  if (now < t) return -1;
  const b = before(goals, t);
  return test(diff(b)) ? b.length : -1;
};

export const SCENARIOS: Scenario[] = [
  { id: "first", title: "{T} score first", kind: "res", at: (g) => (g[0]?.me ? 1 : -1) },
  { id: "cfirst", title: "{T} concede first", kind: "res", at: (g) => (g[0] && !g[0].me ? 1 : -1) },
  { id: "down1", title: "{T} go 1-0 down: next goal", kind: "next", at: (g) => (g[0] && !g[0].me ? 1 : -1) },
  { id: "up2", title: "{T} go 2-0 up", kind: "res", at: reached(2, 0) },
  { id: "down2", title: "{T} go 2-0 down: next goal", kind: "next", at: reached(0, 2) },
  { id: "down2r", title: "{T} go 2-0 down: result", kind: "res", at: reached(0, 2) },
  { id: "htlead", title: "{T} lead at half-time", kind: "res", at: atMinute(HT, (d) => d > 0) },
  { id: "htlevel", title: "it's level at half-time", kind: "res", at: atMinute(HT, (d) => d === 0) },
  { id: "httrail", title: "{T} trail at half-time", kind: "res", at: atMinute(HT, (d) => d < 0) },
  { id: "ht00", title: "it's 0-0 at half-time: more goals", kind: "more", at: (g, now) => (now >= HT && before(g, HT).length === 0 ? 0 : -1) },
  { id: "lead75", title: "{T} ahead at 75 minutes", kind: "res", at: atMinute(75, (d) => d > 0) },
  { id: "level75", title: "it's level at 75 minutes", kind: "res", at: atMinute(75, (d) => d === 0) },
];

/** Which of the three outcomes a finished match gave, once the scenario started at goal count i. */
function outcome(kind: Kind, goals: G[], i: number): 0 | 1 | 2 {
  if (kind === "res") { const d = diff(goals); return d > 0 ? 0 : d === 0 ? 1 : 2; }
  if (kind === "next") { const n = goals[i]; return !n ? 1 : n.me ? 0 : 2; }
  const more = goals.length - i;
  return more >= 2 ? 0 : more === 1 ? 1 : 2;
}

export interface Tally { n: number; c: [number, number, number] }
const empty = (): Tally => ({ n: 0, c: [0, 0, 0] });
function add(t: Tally, s: Scenario, goals: G[]) {
  const i = s.at(goals, 999);
  if (i < 0) return;
  t.n++;
  t.c[outcome(s.kind, goals, i)]++;
}

/** One match's goals from one side's view, or null if the goal times are incomplete. */
export function view(m: RawMatch, team: number): G[] | null {
  if (m.goals.length !== m.s[0] + m.s[1]) return null;
  const home = m.h === team;
  return m.goals.map((g) => ({ t: g[0], me: (g[1] === 1) === home })).sort((a, b) => a.t - b.t);
}

/** A team's season: every match it played, from its side. */
export function teamTallies(w: SoccerWorld, team: number) {
  const out = SCENARIOS.map(empty);
  for (const m of w.byTeam.get(team) ?? []) {
    const g = view(m, team);
    if (g) SCENARIOS.forEach((s, k) => add(out[k], s, g));
  }
  return out;
}

/** The league: every match in it this season, from the home or away side to match this fixture. */
const leagueCache = new WeakMap<SoccerWorld, Map<string, Tally[]>>();
export function leagueTallies(w: SoccerWorld, league: number, home: boolean) {
  let c = leagueCache.get(w);
  if (!c) { c = new Map(); leagueCache.set(w, c); }
  const key = `${league}|${home}`;
  if (c.has(key)) return c.get(key)!;
  const out = SCENARIOS.map(empty);
  for (const m of w.matches) {
    if (m.l !== league) continue;
    const g = view(m, home ? m.h : m.a);
    if (g) SCENARIOS.forEach((s, k) => add(out[k], s, g));
  }
  c.set(key, out);
  return out;
}

/** Small seeded generator so the model's numbers don't jump on every render. */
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
 * The model: play the match 20,000 times with the pre-match expected goals, each goal's minute drawn
 * from when goals were actually scored this season, and count how each scenario turned out.
 * It ignores how teams change once ahead or behind; the history columns show that.
 */
export function modelTallies(w: SoccerWorld, lh: number, la: number, seed: number) {
  const mins = w.matches.flatMap((m) => m.goals.map((g) => g[0]));
  const r = rng(seed);
  const home = SCENARIOS.map(empty), away = SCENARIOS.map(empty);
  if (!mins.length) return { home, away };
  for (let k = 0; k < 20000; k++) {
    const goals: { t: number; h: boolean }[] = [];
    for (let i = poisson(lh, r); i > 0; i--) goals.push({ t: mins[Math.floor(r() * mins.length)], h: true });
    for (let i = poisson(la, r); i > 0; i--) goals.push({ t: mins[Math.floor(r() * mins.length)], h: false });
    goals.sort((a, b) => a.t - b.t);
    const gh = goals.map((g) => ({ t: g.t, me: g.h })), ga = goals.map((g) => ({ t: g.t, me: !g.h }));
    SCENARIOS.forEach((s, i) => { add(home[i], s, gh); add(away[i], s, ga); });
  }
  return { home, away };
}
