import type { RawFixture } from "./types";
import type { SoccerWorld } from "./world";

/**
 * Expected lineups. A confirmed XI from the feed wins. Otherwise each player's chance to start is
 * his recent start rate, weighted towards past games that mattered about as much as this one:
 * a top-of-the-table clash brings out the strongest side, a home game against the bottom club with
 * a bigger match three days later invites rotation. Every weight is an average of his own games.
 */

export type LinePos = "G" | "D" | "M" | "F";
export interface Importance {
  /** 0 to 1: how much the game matters, comparable across a team's games. */
  score: number;
  reasons: { text: string; up: boolean }[];
}
export interface Expected {
  id: number;
  pos: LinePos;
  /** Chance he starts. */
  pStart: number;
  /** Chance he comes off the bench if he doesn't start. */
  pSub: number;
  /** Expected minutes: as a starter, as a sub, and overall. */
  minStart: number;
  minSub: number;
  exp: number;
  /** Share of his starts that ended before the 80th minute, and the usual minute he comes off. */
  pOff: number;
  offAt: number | null;
  /** Last five team games, newest first: S started, B came off the bench, - did not play. */
  last5: ("S" | "B" | "-")[];
  starts: number; apps: number;
  doubt?: boolean;
  /** In the feed's predicted or confirmed XI. */
  feed?: boolean;
}
export interface TeamLineup {
  team: number;
  status: "confirmed" | "predicted" | "projected";
  formation: string;
  xi: Expected[];
  bench: Expected[];
  doubts: Expected[];
  out: { id: number; why: string }[];
  importance: Importance;
  /** Starters from the last game expected to drop out. */
  changes: number;
  lastXi: number[];
}

const OUT = /out|injur|suspend|ill\b|surgery/i;
const DAY = 86400;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function tableOf(w: SoccerWorld, league: number) {
  const rows = w.standings[league] ?? [];
  return { n: rows.length, rank: (team: number) => rows.find((r) => r[0] === team)?.[1] ?? null };
}

/** Importance of a game for one team, from what's known before kick-off. */
function importanceOf(w: SoccerWorld, team: number, opp: number, league: number, t: number, close: number | null): Importance {
  const tb = tableOf(w, league);
  const reasons: Importance["reasons"] = [];
  let s = 0.5;
  const ro = tb.rank(opp), rs = tb.rank(team);
  if (ro != null && tb.n > 1) {
    const strength = 1 - (ro - 1) / (tb.n - 1);
    s += (strength - 0.5) * 0.5;
    if (strength >= 0.75) reasons.push({ text: `Opponent ${ordinal(ro)} of ${tb.n}`, up: true });
    else if (strength <= 0.3) reasons.push({ text: `Opponent ${ordinal(ro)} of ${tb.n}`, up: false });
    if (rs != null) {
      const gap = Math.abs(rs - ro) / (tb.n - 1);
      s += (0.5 - gap) * 0.2;
      if (gap <= 0.15 && Math.min(rs, ro) <= Math.ceil(tb.n * 0.3)) reasons.push({ text: "Clash near the top", up: true });
    }
  }
  if (close != null) {
    s += (close - 0.6) * 0.5;
    if (close >= 0.8) reasons.push({ text: "Odds say it's close", up: true });
    else if (close <= 0.45) reasons.push({ text: "Big favourite in the odds", up: false });
  }
  // Rest either side: a game straight after another, or just before a bigger one, invites rotation.
  const games = (w.byTeam.get(team) ?? []).map((m) => ({ t: m.t, l: m.l, opp: m.h === team ? m.a : m.h }))
    .concat(w.fixtures.filter((f) => f.h === team || f.a === team).map((f) => ({ t: f.t, l: f.l, opp: f.h === team ? f.a : f.h })));
  const prev = games.filter((g) => g.t < t - 3600).sort((a, b) => b.t - a.t)[0];
  const next = games.filter((g) => g.t > t + 3600).sort((a, b) => a.t - b.t)[0];
  if (prev && (t - prev.t) / DAY < 3.5) { s -= 0.08; reasons.push({ text: `Played ${Math.round((t - prev.t) / DAY)} days ago`, up: false }); }
  if (next && (next.t - t) / DAY < 3.5) {
    const nt = tableOf(w, next.l), nr = nt.rank(next.opp);
    const bigger = nr != null && nt.n > 1 && 1 - (nr - 1) / (nt.n - 1) > (ro != null && tb.n > 1 ? 1 - (ro - 1) / (tb.n - 1) : 0.5) + 0.2;
    if (bigger || next.l !== league) {
      s -= 0.1;
      reasons.push({ text: `${w.league.get(next.l)?.name ?? "Next game"} ${Math.round((next.t - t) / DAY)} days later v ${w.teams.get(next.opp)?.name ?? "?"}`, up: false });
    }
  }
  return { score: clamp(s), reasons };
}
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** How close a fixture looks from the no-vig 1X2: 1 for a coin flip, lower as one side is favoured. */
function closeness(f: RawFixture): number | null {
  const o = f.odds["1x2"];
  const ph = o?.HOME?.[2], pa = o?.AWAY?.[2];
  if (ph && pa) { const h = 1 / ph, a = 1 / pa; return clamp(1 - Math.abs(h - a) / (h + a)); }
  if (f.pred) { const [h, , a] = f.pred.p; return h + a ? clamp(1 - Math.abs(h - a) / (h + a)) : null; }
  return null;
}

const cache = new WeakMap<SoccerWorld, Map<string, TeamLineup>>();
const shapeOf = (xi: Expected[]) => (["D", "M", "F"] as const).map((p) => xi.filter((x) => x.pos === p).length).join("-");

export function expectedLineup(w: SoccerWorld, f: RawFixture, team: number): TeamLineup {
  let c = cache.get(w);
  if (!c) cache.set(w, (c = new Map()));
  const key = `${f.id}:${team}`;
  const hit = c.get(key);
  if (hit) return hit;

  const home = f.h === team, opp = home ? f.a : f.h;
  const importance = importanceOf(w, team, opp, f.l, f.t, closeness(f));
  // The same importance for each past game, with closeness from the result's margin as a stand-in for the odds.
  const past = (w.byTeam.get(team) ?? []).filter((m) => m.t < f.t).slice(0, 30);
  const pastImp = new Map(past.map((m) => [m.id, importanceOf(w, team, m.h === team ? m.a : m.h, m.l, m.t, null).score]));

  const playedFor = (pid: number) => (w.apps.get(pid) ?? []).filter((a) => a.team === team);
  const feedXi = new Set(f.lineup ? (home ? f.lineup.h : f.lineup.a) : []);
  const confirmed = f.lineup?.st === "confirmed" && feedXi.size >= 11;
  const outIds = new Set(f.lineup?.out ?? []);

  const out: TeamLineup["out"] = [];
  const rows: Expected[] = [];
  const pool = new Set([...(w.squad.get(team) ?? []), ...feedXi]);
  for (const pid of pool) {
    const p = w.players.get(pid);
    if (!p || (p.team != null && p.team !== team)) continue;
    const apps = playedFor(pid);
    const injured = (p.inj && OUT.test(p.inj[0] + " " + (p.inj[1] ?? ""))) || outIds.has(pid);
    if (injured) { out.push({ id: pid, why: p.inj ? p.inj[0] : "Ruled out" }); continue; }
    if (!apps.length && !feedXi.has(pid)) continue;
    const first = apps.length ? apps[apps.length - 1].t : f.t;
    const games = past.filter((m) => m.t >= first);
    const byMatch = new Map(apps.map((a) => [a.match, a]));
    // Recent games count more (half-life six games), and games of similar importance more again.
    let ws = 0, wst = 0, wn = 0, wsub = 0;
    games.forEach((m, i) => {
      const rec = Math.pow(0.5, i / 6);
      const sim = Math.exp(-((((pastImp.get(m.id) ?? 0.5) - importance.score) / 0.25) ** 2));
      const wt = rec * (0.4 + 0.6 * sim);
      const a = byMatch.get(m.id);
      ws += wt;
      if (a?.started) wst += wt;
      else { wn += wt; if (a && a.min > 0) wsub += wt; }
    });
    let pStart = ws ? (wst + 0.3) / (ws + 1) : 0.3;
    const pSub = wn ? (wsub + 0.3) / (wn + 1) : 0.3;
    // Not in the last three squads at all: likely injured or out of the picture.
    const last3 = past.slice(0, 3);
    if (games.length >= 3 && last3.every((m) => !byMatch.has(m.id))) pStart *= 0.35;
    if (f.lineup?.st === "predicted" && feedXi.size >= 11) pStart = 0.7 * pStart + 0.3 * (feedXi.has(pid) ? 1 : 0);
    if (confirmed) pStart = feedXi.has(pid) ? 1 : 0;

    const st = apps.filter((a) => a.started).slice(0, 15), sb = apps.filter((a) => !a.started && a.min > 0).slice(0, 15);
    const mean = (x: number[]) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0);
    const offs = st.filter((a) => a.min < 80);
    const minStart = st.length ? mean(st.map((a) => a.min)) : 75;
    const minSub = sb.length ? mean(sb.map((a) => a.min)) : 15;
    const pos = (["G", "D", "M", "F"].includes(p.pos) ? p.pos : "M") as LinePos;
    rows.push({
      id: pid, pos, pStart, pSub: confirmed ? (feedXi.has(pid) ? 0 : pSub) : pSub,
      minStart, minSub, exp: pStart * minStart + (1 - pStart) * pSub * minSub,
      pOff: st.length ? offs.length / st.length : 0, offAt: offs.length ? Math.round(mean(offs.map((a) => a.min))) : null,
      last5: past.slice(0, 5).map((m) => { const a = byMatch.get(m.id); return a ? (a.started ? "S" : a.min > 0 ? "B" : "-") : "-"; }),
      starts: apps.filter((a) => a.started).length, apps: apps.length,
      doubt: !!p.inj, feed: feedXi.has(pid),
    });
  }

  // Who started each recent game, for the changes from the last XI.
  const startersOf = new Map<number, number[]>();
  for (const pid of w.squad.get(team) ?? []) for (const a of w.apps.get(pid) ?? []) if (a.team === team && a.started) {
    if (!startersOf.has(a.match)) startersOf.set(a.match, []);
    startersOf.get(a.match)!.push(pid);
  }
  const feedShape = f.lineup?.fm?.[home ? 0 : 1] ?? null;

  const by = (pos: LinePos) => rows.filter((r) => r.pos === pos).sort((a, b) => b.pStart - a.pStart);
  let xi: Expected[];
  if (confirmed) xi = rows.filter((r) => feedXi.has(r.id));
  else {
    // The ten likeliest outfield starters, with at least three defenders and a forward, plus a keeper.
    const outfield = rows.filter((r) => r.pos !== "G").sort((a, b) => b.pStart - a.pStart);
    const pick = outfield.slice(0, 10);
    for (const [pos, min] of [["D", 3], ["F", 1]] as const) {
      while (pick.filter((r) => r.pos === pos).length < min) {
        const add = outfield.find((r) => r.pos === pos && !pick.includes(r));
        const drop = [...pick].reverse().find((r) => r.pos !== pos && !(r.pos === "D" && pick.filter((x) => x.pos === "D").length <= 3));
        if (!add || !drop) break;
        pick.splice(pick.indexOf(drop), 1, add);
      }
    }
    xi = [...by("G").slice(0, 1), ...pick];
  }
  const order = { G: 0, D: 1, M: 2, F: 3 };
  xi.sort((a, b) => order[a.pos] - order[b.pos] || b.pStart - a.pStart);
  const others = rows.filter((r) => !xi.includes(r));
  const bench = others.filter((r) => r.pSub >= 0.15 && r.apps > 0).sort((a, b) => b.pSub * b.minSub - a.pSub * a.minSub).slice(0, 7);
  const doubts = others.filter((r) => r.pStart >= 0.3 && !confirmed).sort((a, b) => b.pStart - a.pStart).slice(0, 5);

  const lastXi = past[0] ? startersOf.get(past[0].id) ?? [] : [];
  const changes = lastXi.filter((id) => !xi.some((x) => x.id === id)).length;

  const res: TeamLineup = {
    team, status: confirmed ? "confirmed" : f.lineup?.st === "predicted" ? "predicted" : "projected",
    formation: feedShape && confirmed ? feedShape : shapeOf(xi), xi, bench, doubts, out, importance, changes, lastXi,
  };
  c.set(key, res);
  return res;
}
