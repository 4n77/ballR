import { bySeason, side, verdict, type Impact, type ImpactGame, type MateShift } from "@/stats/impact";
import type { SoccerWorld } from "./world";

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const r1 = (x: number) => Math.round(x * 10) / 10;
const cache = new WeakMap<SoccerWorld, Map<string, Impact | null>>();

/** The club's results with and without a player since he joined, from matches with lineup data, and who scores more without him. */
export function soccerImpact(w: SoccerWorld, team: number, pid: number): Impact | null {
  let c = cache.get(w);
  if (!c) { c = new Map(); cache.set(w, c); }
  const k = `${team}|${pid}`;
  if (!c.has(k)) c.set(k, build(w, team, pid));
  return c.get(k)!;
}

function build(w: SoccerWorld, team: number, pid: number): Impact | null {
  const mine = (w.apps.get(pid) ?? []).filter((a) => a.team === team);
  if (!mine.length) return null;
  const joined = Math.min(...mine.map((a) => a.t));
  // Matches we have lineups for: anyone in the squad has an appearance in it.
  const covered = new Set<number>();
  for (const m of w.squad.get(team) ?? []) for (const a of w.apps.get(m) ?? []) if (a.team === team) covered.add(a.match);
  const matches = (w.byTeam.get(team) ?? []).filter((m) => covered.has(m.id) && m.t >= joined);
  const toG = (m: (typeof matches)[number]): ImpactGame => {
    const [f, a] = m.h === team ? m.s : [m.s[1], m.s[0]];
    return { id: String(m.id), season: "current", date: new Date(m.t * 1000).toISOString(), for: f, against: a, win: f > a, draw: f === a };
  };
  const byMatch = new Map(mine.map((a) => [a.match, a]));
  const withG = matches.filter((m) => (byMatch.get(m.id)?.min ?? 0) >= 45).map(toG);
  const without = matches.filter((m) => !byMatch.has(m.id)).map(toG);

  const pl = w.players.get(pid);
  const starts = mine.filter((a) => a.started).length;
  const share = matches.length ? starts / matches.length : 0;
  const mins = avg(mine.map((a) => a.min));
  const total = mine.reduce((s, a) => s + a.min, 0) || 1;
  const per90 = (k: "goals" | "assists") => (mine.reduce((s, a) => s + a.stats[k], 0) / total) * 90;
  const xgi = (mine.reduce((s, a) => s + a.stats.xg + a.stats.xa, 0) / total) * 90;
  const tier = pl?.pos === "G" ? (share >= 0.6 ? "key" : "minor") : share >= 0.7 || (share >= 0.45 && xgi >= 0.45) ? "key" : share >= 0.3 ? "rotation" : "minor";
  const role: Impact["role"] = {
    min: r1(mins),
    line: [{ label: "starts", value: starts }, { label: "G/90", value: r1(per90("goals")) }, { label: "A/90", value: r1(per90("assists")) }, { label: "xGI/90", value: r1(xgi) }],
    tier, note: "",
  };

  const inIds = new Set(withG.map((g) => Number(g.id))), outIds = new Set(without.map((g) => Number(g.id)));
  const mates: MateShift[] = [];
  for (const m of w.squad.get(team) ?? []) {
    if (m === pid) continue;
    const ms = (w.apps.get(m) ?? []).filter((a) => a.team === team);
    const on = ms.filter((a) => inIds.has(a.match)), off = ms.filter((a) => outIds.has(a.match));
    if (on.length < 4 || off.length < 2) continue;
    const v = (xs: typeof ms) => avg(xs.map((a) => a.stats.xg + a.stats.xa));
    mates.push({ id: String(m), stat: "xGI", with: v(on), without: v(off), delta: v(off) - v(on), games: off.length });
  }
  const sw = side(withG), so = side(without);
  return {
    role, with: sw, without: so, bySeason: bySeason(withG, without),
    mates: mates.filter((m) => m.delta > 0.03).sort((x, y) => y.delta - x.delta).slice(0, 4),
    verdict: verdict(sw, so, "goals"),
  };
}
