import { bySeason, side, verdict, type Impact, type ImpactGame, type MateShift } from "@/stats/impact";
import type { NhlWorld } from "./world";

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const r1 = (x: number) => Math.round(x * 10) / 10;
/** The NHL season starts in early October; anything before September 1 belongs to the season before. */
const seasonStart = (now: number) => { const d = new Date(now * 1000); const y = d.getUTCMonth() >= 8 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return Date.UTC(y, 8, 1) / 1000; };

const cache = new WeakMap<NhlWorld, Map<string, Impact | null>>();

/** Team results with and without a skater or goalie since he joined them, his role, and who scores more when he's out. */
export function nhlImpact(w: NhlWorld, team: number, pid: number): Impact | null {
  let c = cache.get(w);
  if (!c) { c = new Map(); cache.set(w, c); }
  const k = `${team}|${pid}`;
  if (c.has(k)) return c.get(k)!;
  const res = build(w, team, pid);
  c.set(k, res);
  return res;
}

function build(w: NhlWorld, team: number, pid: number): Impact | null {
  const pl = w.players.get(pid);
  const goalie = pl?.pos === "G";
  const sk = (w.skates.get(pid) ?? []).filter((s) => s.team === team);
  const gg = (w.goalieGames.get(pid) ?? []).filter((s) => s.team === team);
  const mine = goalie ? gg : sk;
  if (!mine.length) return null;
  const joined = Math.min(...mine.map((s) => s.t));
  const start = seasonStart(Date.now() / 1000);
  const tg = (w.byTeam.get(team) ?? []).filter((g) => !g.po && g.t >= joined);
  const toImpact = (g: (typeof tg)[number]): ImpactGame => {
    const home = g.h === team;
    const [f, a] = home ? g.s : [g.s[1], g.s[0]];
    return { id: String(g.id), season: g.t >= start ? "current" : "last", date: new Date(g.t * 1000).toISOString(), for: f, against: a, win: f > a };
  };
  // A goalie counts as "with" when he started; a skater when he played 5+ minutes.
  const inGame = new Set((goalie ? gg.filter((x) => x.started) : sk.filter((x) => x.toi >= 5)).map((x) => x.game));
  const dressedIn = new Set(mine.map((x) => x.game));
  const withG = tg.filter((g) => inGame.has(g.id)).map(toImpact);
  const without = tg.filter((g) => !dressedIn.has(g.id)).map(toImpact);

  let role: Impact["role"];
  if (goalie) {
    const starts = gg.filter((x) => x.started && x.t >= start).length;
    const teamGames = tg.filter((g) => g.t >= start).length || 1;
    const share = starts / teamGames;
    const sv = gg.reduce((s, x) => s + x.saves, 0) / Math.max(1, gg.reduce((s, x) => s + x.sa, 0));
    const gaa = avg(gg.filter((x) => x.started).map((x) => x.ga));
    const tier = share >= 0.5 ? "key" : share >= 0.25 ? "rotation" : "minor";
    role = { min: r1(avg(gg.map((x) => x.toi))), line: [{ label: "starts", value: starts }, { label: "SV%", value: r1(sv * 100) }, { label: "GA/start", value: r1(gaa) }], tier, note: tier === "key" ? "Starting goalie" : tier === "rotation" ? "Shares the net" : "Backup" };
  } else {
    const curSk = sk.filter((x) => x.t >= start);
    const base = curSk.length >= 5 ? curSk : sk;
    const toi = avg(base.map((x) => x.toi)), pts = avg(base.map((x) => x.points)), g = avg(base.map((x) => x.goals)), a = avg(base.map((x) => x.assists)), sog = avg(base.map((x) => x.sog));
    const d = pl?.pos === "D";
    const tier = pts >= 0.85 || (toi >= 19 && pts >= 0.6) || (d && toi >= 22.5) ? "key" : toi >= 15 || pts >= 0.4 ? "rotation" : "minor";
    role = { min: r1(toi), line: [{ label: "G", value: r1(g) }, { label: "A", value: r1(a) }, { label: "PTS", value: r1(pts) }, { label: "SOG", value: r1(sog) }], tier, note: "" };
  }

  // Teammates' points per game with him and without him.
  const inIds = new Set(withG.map((g) => Number(g.id))), outIds = new Set(without.map((g) => Number(g.id)));
  const mates: MateShift[] = [];
  for (const m of w.squad.get(team) ?? []) {
    if (m === pid || w.players.get(m)?.pos === "G") continue;
    const ms = (w.skates.get(m) ?? []).filter((s) => s.team === team);
    const on = ms.filter((s) => inIds.has(s.game)), off = ms.filter((s) => outIds.has(s.game));
    if (on.length < 5 || off.length < 3 || avg(ms.map((s) => s.toi)) < 12) continue;
    const a = avg(on.map((s) => s.points)), b = avg(off.map((s) => s.points));
    mates.push({ id: String(m), stat: "PTS", with: a, without: b, delta: b - a, games: off.length });
  }
  const sw = side(withG), so = side(without);
  return {
    role, with: sw, without: so, bySeason: bySeason(withG, without),
    mates: mates.filter((m) => m.delta > 0.05).sort((x, y) => y.delta - x.delta).slice(0, 4),
    verdict: verdict(sw, so, "goals"),
  };
}
