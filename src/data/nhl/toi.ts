import { reg, type NhlWorld } from "./world";
import { regulationGrid } from "./model";

/**
 * Expected ice time in a given game. A player's minutes are his own average, moved by how the game
 * is likely to go: top players get more in close games and overtime, depth players more in blowouts.
 * Both parts are averages from this season's games; nothing is assumed.
 */
export type Script = "ot" | "one" | "two" | "blow";
export const SCRIPTS: { key: Script; label: string; short: string }[] = [
  { key: "ot", label: "Tied after 60 (overtime)", short: "OT" },
  { key: "one", label: "Decided by 1 in regulation", short: "1 goal" },
  { key: "two", label: "Decided by 2", short: "2 goals" },
  { key: "blow", label: "Decided by 3 or more", short: "3+" },
];
export type Role = "F1" | "F2" | "F3" | "F4" | "D1" | "D2" | "D3";
export const ROLES: { key: Role; label: string }[] = [
  { key: "F1", label: "Top-line forwards" }, { key: "F2", label: "Second line" }, { key: "F3", label: "Third line" }, { key: "F4", label: "Fourth line" },
  { key: "D1", label: "Top pair" }, { key: "D2", label: "Second pair" }, { key: "D3", label: "Third pair" },
];

export interface Calibration {
  /** Share of a player's own average he plays, by role and how the game went. 1 = his usual. */
  factor: Record<Role, Record<Script, number>>;
  n: Record<Role, Record<Script, number>>;
  /** How often each script happened this season. */
  rate: Record<Script, number>;
  /** Extra minutes a starting goalie plays in an overtime game. */
  otMins: number;
}

const scriptOf = (h: number, a: number): Script => { const d = Math.abs(h - a); return d === 0 ? "ot" : d === 1 ? "one" : d === 2 ? "two" : "blow"; };

const cache = new WeakMap<NhlWorld, Calibration>();
export function calibrate(w: NhlWorld): Calibration {
  const hit = cache.get(w);
  if (hit) return hit;
  // Each player's season average with each team.
  const avg = new Map<string, { toi: number; n: number }>();
  const byGame = new Map<number, Map<number, { pid: number; toi: number; d: boolean }[]>>();
  for (const [pid, list] of w.skates) {
    const pos = w.players.get(pid)?.pos;
    for (const s of list) {
      const k = `${pid}:${s.team}`;
      const a = avg.get(k) ?? { toi: 0, n: 0 };
      a.toi += s.toi; a.n++;
      avg.set(k, a);
      if (!byGame.has(s.game)) byGame.set(s.game, new Map());
      const m = byGame.get(s.game)!;
      if (!m.has(s.team)) m.set(s.team, []);
      m.get(s.team)!.push({ pid, toi: s.toi, d: pos === "D" });
    }
  }
  const sum = {} as Record<Role, Record<Script, number>>, n = {} as Record<Role, Record<Script, number>>;
  for (const r of ROLES) { sum[r.key] = { ot: 0, one: 0, two: 0, blow: 0 }; n[r.key] = { ot: 0, one: 0, two: 0, blow: 0 }; }
  const rateN: Record<Script, number> = { ot: 0, one: 0, two: 0, blow: 0 };
  for (const g of w.games) {
    if (g.po) continue;
    const [rh, ra] = reg(g);
    const sc = scriptOf(rh, ra);
    rateN[sc]++;
    for (const [team, rows] of byGame.get(g.id) ?? []) {
      const usual = (pid: number) => { const a = avg.get(`${pid}:${team}`); return a && a.n >= 5 ? a.toi / a.n : 0; };
      // Rank by usual minutes, not this game's, so the role is what he normally is.
      for (const [list, size, pre, max] of [[rows.filter((r) => !r.d), 3, "F", 4], [rows.filter((r) => r.d), 2, "D", 3]] as const) {
        const ranked = list.map((r) => ({ ...r, u: usual(r.pid) })).filter((r) => r.u > 5).sort((a, b) => b.u - a.u);
        ranked.forEach((r, i) => {
          const role = `${pre}${Math.min(max, Math.floor(i / size) + 1)}` as Role;
          sum[role][sc] += r.toi / r.u;
          n[role][sc]++;
        });
      }
    }
  }
  const games = Object.values(rateN).reduce((a, b) => a + b, 0) || 1;
  const factor = {} as Record<Role, Record<Script, number>>;
  // Pull thin cells towards 1 with 30 player-games' weight.
  for (const r of ROLES) factor[r.key] = Object.fromEntries(SCRIPTS.map((s) => [s.key, (sum[r.key][s.key] + 30) / (n[r.key][s.key] + 30)])) as Record<Script, number>;
  let otExtra = 0, otN = 0;
  for (const list of w.goalieGames.values()) for (const x of list) {
    const g = w.game.get(x.game);
    if (g?.ot && x.started && x.toi > 59) { otExtra += x.toi - 60; otN++; }
  }
  const res: Calibration = {
    factor, n,
    rate: Object.fromEntries(SCRIPTS.map((s) => [s.key, rateN[s.key] / games])) as Record<Script, number>,
    otMins: otN ? otExtra / otN : 3,
  };
  cache.set(w, res);
  return res;
}

/** Chance of each script from the model's regulation score grid for this game. */
export function scriptChances(lh: number, la: number): Record<Script, number> {
  const out: Record<Script, number> = { ot: 0, one: 0, two: 0, blow: 0 };
  regulationGrid(lh, la).forEach((r, i) => r.forEach((p, j) => { out[scriptOf(i, j)] += p; }));
  return out;
}

export interface ExpToi { exp: number; base: number; by: Record<Script, number> }
/** Expected minutes for a skater in a role, from his own average and this game's script chances. */
export function expectedToi(cal: Calibration, role: Role, base: number, p: Record<Script, number>): ExpToi {
  const f = cal.factor[role];
  // Divide out the season's script mix, so an average game gives back his average.
  const norm = SCRIPTS.reduce((a, s) => a + cal.rate[s.key] * f[s.key], 0) || 1;
  const by = Object.fromEntries(SCRIPTS.map((s) => [s.key, (base * f[s.key]) / norm])) as Record<Script, number>;
  return { exp: SCRIPTS.reduce((a, s) => a + p[s.key] * by[s.key], 0), base, by };
}

export const mmss = (m: number) => { const s = Math.round(m * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
