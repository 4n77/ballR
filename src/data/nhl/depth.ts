import type { NhlWorld } from "./world";

/**
 * Projected lines for a team's next game. The feed has no official line combinations, so this
 * rebuilds them from who dressed in the team's last game and how much each player has played
 * lately: centres by ice time, wingers by ice time on their own side first, defence in pairs.
 */
export interface Slot {
  id: number;
  /** Average minutes over his last five games for this team. */
  toi: number;
  /** Average minutes this season for this team. */
  seasonToi: number;
  gp: number; goals: number; points: number;
  /** Faceoff win rate for centres, when he takes them. */
  fo: number | null;
  /** Playing off his natural side or position. */
  off?: boolean;
  dtd?: boolean;
}
export interface GoalieSlot { id: number; starts5: number; gp: number; sv: number | null; gaa: number | null; dtd?: boolean }
export interface Depth {
  /** LW, C, RW for lines 1 to 4. */
  lines: [Slot | null, Slot | null, Slot | null][];
  /** LD, RD for pairs 1 to 3. */
  pairs: [Slot | null, Slot | null][];
  goalies: GoalieSlot[];
  extras: Slot[];
  out: { id: number; status: string }[];
  /** When the game the lines come from was played (unix seconds). */
  from: number | null;
}

const OUT = /out|injured reserve|ir\b|suspend/i;
const cache = new WeakMap<NhlWorld, Map<number, Depth>>();

export function depthChart(w: NhlWorld, team: number): Depth {
  let byTeam = cache.get(w);
  if (!byTeam) cache.set(w, (byTeam = new Map()));
  const hit = byTeam.get(team);
  if (hit) return hit;

  const games = w.byTeam.get(team) ?? [];
  const recent = games.slice(0, 5);
  const out: Depth["out"] = [];
  const healthy = (id: number) => {
    const p = w.players.get(id);
    return !!p && p.team === team && !(p.inj && OUT.test(p.inj[0]));
  };
  for (const id of w.squad.get(team) ?? []) {
    const p = w.players.get(id);
    if (p?.inj) out.push({ id, status: p.inj[0] });
  }

  const slot = (id: number): Slot => {
    const gs = (w.skates.get(id) ?? []).filter((s) => s.team === team);
    const last5 = gs.slice(0, 5);
    const fo = gs.reduce((a, s) => a + s.fow + s.fol, 0);
    const p = w.players.get(id);
    return {
      id, toi: last5.length ? last5.reduce((a, s) => a + s.toi, 0) / last5.length : 0,
      seasonToi: gs.length ? gs.reduce((a, s) => a + s.toi, 0) / gs.length : 0,
      gp: gs.length, goals: gs.reduce((a, s) => a + s.goals, 0), points: gs.reduce((a, s) => a + s.points, 0),
      fo: fo >= 20 ? gs.reduce((a, s) => a + s.fow, 0) / fo : null,
      dtd: !!p?.inj,
    };
  };

  // Who dressed last game and is still fit, topped up from the last five games if someone is now out.
  const pool = new Map<number, Slot>();
  for (const g of recent) {
    const ids = w.dressed.get(g.id)?.get(team);
    if (!ids) continue;
    const need = { F: 12, D: 6 };
    for (const s of pool.values()) need[w.players.get(s.id)?.pos === "D" ? "D" : "F"]--;
    for (const id of ids) {
      if (pool.has(id) || !healthy(id)) continue;
      const pos = w.players.get(id)?.pos;
      if (!pos || pos === "G") continue;
      const k = pos === "D" ? "D" : "F";
      if (g !== recent[0] && need[k] <= 0) continue;
      pool.set(id, slot(id));
      need[k]--;
    }
    const f = [...pool.values()].filter((s) => w.players.get(s.id)?.pos !== "D").length;
    const d = pool.size - f;
    if (f >= 12 && d >= 6) break;
  }

  const byToi = (a: Slot, b: Slot) => b.toi - a.toi;
  const all = [...pool.values()].sort(byToi);
  const posOf = (s: Slot) => w.players.get(s.id)?.pos ?? "";
  const C = all.filter((s) => posOf(s) === "C");
  const L = all.filter((s) => posOf(s) === "L");
  const R = all.filter((s) => posOf(s) === "R");
  const D = all.filter((s) => posOf(s) === "D");

  // Four centres; a winger who takes the most draws fills in if a team dresses fewer.
  const centres = C.splice(0, 4);
  while (centres.length < 4 && L.length + R.length > 8) {
    const wings = [...L, ...R].sort((a, b) => (b.fo ?? 0) - (a.fo ?? 0));
    const pick = wings[0];
    (L.includes(pick) ? L : R).splice((L.includes(pick) ? L : R).indexOf(pick), 1);
    centres.push({ ...pick, off: true });
  }
  centres.sort(byToi);
  // Wingers in ice-time order, two to a line, so the top line gets the two busiest wingers.
  // Within a line each goes to his own side where he can; one on his off wing is marked.
  const wings = [...L, ...R, ...C].sort(byToi);
  const used = new Set<number>();
  const lines: Depth["lines"] = [0, 1, 2, 3].map((i) => {
    const two = wings.filter((x) => !used.has(x.id)).slice(0, 2);
    for (const x of two) used.add(x.id);
    const side = (x?: Slot) => posOf(x ?? ({ id: -1 } as Slot));
    let [a, b] = two;
    if (side(a) === "R" || side(b) === "L") [a, b] = [b, a];
    const lw = a ? { ...a, off: side(a) !== "L" } : null;
    const rw = b ? { ...b, off: side(b) !== "R" } : null;
    return [lw, centres[i] ?? null, rw];
  });
  const left = wings.filter((x) => !used.has(x.id));

  // Defence pairs by ice time; within a pair, a left shot on the left where the hands allow.
  const pairs: Depth["pairs"] = [];
  const dl = D.slice(0, 6);
  for (let i = 0; i < 3; i++) {
    const a = dl[i * 2] ?? null, b = dl[i * 2 + 1] ?? null;
    const hand = (s: Slot | null) => (s ? w.players.get(s.id)?.hand : undefined);
    pairs.push(hand(a) === "R" && hand(b) !== "R" ? [b, a] : [a, b]);
  }
  for (const [l, r] of pairs) {
    if (l && w.players.get(l.id)?.hand === "R") l.off = true;
    if (r && w.players.get(r.id)?.hand === "L") r.off = true;
  }
  const extras = [...left, ...D.slice(6)].sort(byToi);

  // Goalies: the one with most starts in the last five, then the rest by recent use.
  const gl = new Map<number, GoalieSlot>();
  for (const [pid, list] of w.goalieGames) {
    const mine = list.filter((x) => x.team === team);
    if (!mine.length || !healthy(pid)) continue;
    const starts5 = recent.filter((g) => mine.some((x) => x.game === g.id && x.started)).length;
    const sa = mine.reduce((a, x) => a + x.sa, 0), mins = mine.reduce((a, x) => a + x.toi, 0), ga = mine.reduce((a, x) => a + x.ga, 0);
    gl.set(pid, { id: pid, starts5, gp: mine.length, sv: sa ? (sa - ga) / sa : null, gaa: mins ? (ga / mins) * 60 : null, dtd: !!w.players.get(pid)?.inj });
  }
  for (const id of w.squad.get(team) ?? []) {
    if (w.players.get(id)?.pos === "G" && healthy(id) && !gl.has(id)) gl.set(id, { id, starts5: 0, gp: 0, sv: null, gaa: null });
  }
  const lastSeen = (id: number) => w.goalieGames.get(id)?.find((x) => x.team === team)?.t ?? 0;
  const goalies = [...gl.values()].sort((a, b) => b.starts5 - a.starts5 || lastSeen(b.id) - lastSeen(a.id)).slice(0, 3);

  const res: Depth = { lines, pairs, goalies, extras, out: out.filter((o) => w.players.get(o.id)?.team === team), from: recent[0]?.t ?? null };
  byTeam.set(team, res);
  return res;
}
