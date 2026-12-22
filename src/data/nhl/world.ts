import type { GoalieRow, RawFixture, RawGame, RawNhl, RawNhlShots, SkaterRow } from "./types";

export interface NhlTeam { id: number; abbr: string; name: string; common: string; conf: string; div: string }
export interface NhlPlayer { id: number; name: string; short: string; pos: string; team: number; head?: string; num?: number; hand?: "L" | "R"; inj: [string, string, string] | null }

/** One skater's game. TOI in minutes. */
export interface Skate {
  game: number; t: number; team: number; opp: number; home: boolean; pos: number; toi: number;
  goals: number; assists: number; points: number; sog: number; hits: number; blocks: number; pim: number;
  ppg: number; ppp: number; pm: number; shifts: number; fow: number; fol: number; give: number; take: number;
}
export interface GoalieGame { game: number; t: number; team: number; opp: number; home: boolean; toi: number; saves: number; sa: number; ga: number; started: boolean; dec: string }

/** A team's season, per game. */
export interface TeamForm {
  games: number;
  gf: number; ga: number;           // regulation goals for and against
  hgf: number; hga: number; agf: number; aga: number; // by venue
  sf: number; sa: number;           // shots on goal
  pp: number; pk: number;           // power-play and penalty-kill rates
  ppo: number; ppoA: number;        // power-play chances for and against
  fo: number;                       // faceoff win rate
  hits: number; blocks: number; pim: number; give: number; take: number;
  /** Regulation goals for and against by period. */
  per: [number, number][];
  /** Weighted attack and defence, 1 = league average. */
  att: number; def: number;
}

export interface NhlWorld {
  generatedAt: string;
  season: number;
  teams: Map<number, NhlTeam>;
  players: Map<number, NhlPlayer>;
  games: RawGame[];
  game: Map<number, RawGame>;
  byTeam: Map<number, RawGame[]>;
  skates: Map<number, Skate[]>;
  goalieGames: Map<number, GoalieGame[]>;
  /** Who dressed in each game, by team. */
  dressed: Map<number, Map<number, Set<number>>>;
  squad: Map<number, Set<number>>;
  form: Map<number, TeamForm>;
  /** League: regulation goals a game by home and away side, and the share of goals in each period. */
  avg: { h: number; a: number; per: [number, number, number]; sf: number; ot: number; ppo: number; pp: number };
  standings: RawNhl["standings"];
  fixtures: RawFixture[];
  fixture: Map<number, RawFixture>;
}

export const reg = (g: RawGame): [number, number] => [g.p.reduce((s, x) => s + x[0], 0), g.p.reduce((s, x) => s + x[1], 0)];
export const teamLogo = (abbr: string, dark = true) => `https://assets.nhle.com/logos/nhl/svg/${abbr}_${dark ? "dark" : "light"}.svg`;
const shortName = (n: string) => { const p = n.split(" "); return p.length > 1 ? `${p[0][0]}. ${p.slice(1).join(" ")}` : n; };

function build(raw: RawNhl): NhlWorld {
  const teams = new Map<number, NhlTeam>(Object.entries(raw.teams).map(([id, t]) => [Number(id), { id: Number(id), abbr: t.a, name: t.n, common: t.c, conf: t.conf, div: t.div }]));
  const players = new Map<number, NhlPlayer>(Object.entries(raw.players).map(([id, p]) => [Number(id), { id: Number(id), name: p.n, short: shortName(p.n), pos: p.pos, team: p.t, head: p.h, num: p.num, hand: p.sh === "L" || p.sh === "R" ? p.sh : undefined, inj: p.inj }]));
  const games = raw.games.slice().sort((a, b) => b.t - a.t);
  const game = new Map(games.map((g) => [g.id, g]));
  const byTeam = new Map<number, RawGame[]>();
  for (const g of games) for (const t of [g.h, g.a]) { if (!byTeam.has(t)) byTeam.set(t, []); byTeam.get(t)!.push(g); }

  const skates = new Map<number, Skate[]>();
  const dressed = new Map<number, Map<number, Set<number>>>();
  for (const r of raw.apps as SkaterRow[]) {
    const g = game.get(r[0]);
    if (!g) continue;
    const home = r[2] === g.h;
    const s: Skate = {
      game: r[0], t: g.t, team: r[2], opp: home ? g.a : g.h, home, pos: r[3], toi: r[4] / 60,
      goals: r[5], assists: r[6], points: r[7], sog: r[8], hits: r[9], blocks: r[10], pim: r[11], ppg: r[12], ppp: r[13], pm: r[14], shifts: r[15], fow: r[16], fol: r[17], give: r[18], take: r[19],
    };
    if (!skates.has(r[1])) skates.set(r[1], []);
    skates.get(r[1])!.push(s);
    if (!dressed.has(r[0])) dressed.set(r[0], new Map());
    const m = dressed.get(r[0])!;
    if (!m.has(r[2])) m.set(r[2], new Set());
    m.get(r[2])!.add(r[1]);
  }
  const goalieGames = new Map<number, GoalieGame[]>();
  for (const r of raw.goalies as GoalieRow[]) {
    const g = game.get(r[0]);
    if (!g) continue;
    const home = r[2] === g.h;
    if (!goalieGames.has(r[1])) goalieGames.set(r[1], []);
    goalieGames.get(r[1])!.push({ game: r[0], t: g.t, team: r[2], opp: home ? g.a : g.h, home, toi: r[3] / 60, saves: r[4], sa: r[5], ga: r[6], started: r[7] === 1, dec: r[8] });
    dressed.get(r[0])?.get(r[2])?.add(r[1]);
  }
  for (const l of [...skates.values(), ...goalieGames.values()]) l.sort((a, b) => b.t - a.t);
  const squad = new Map<number, Set<number>>();
  for (const p of players.values()) { if (!squad.has(p.team)) squad.set(p.team, new Set()); squad.get(p.team)!.add(p.id); }

  // League averages.
  const regular = games.filter((g) => !g.po);
  const n = regular.length || 1;
  const sum = (f: (g: RawGame) => number) => regular.reduce((s, g) => s + f(g), 0);
  const perTot = [0, 1, 2].map((i) => sum((g) => (g.p[i]?.[0] ?? 0) + (g.p[i]?.[1] ?? 0)));
  const regTot = perTot.reduce((a, b) => a + b, 0) || 1;
  const avg = {
    h: sum((g) => reg(g)[0]) / n, a: sum((g) => reg(g)[1]) / n,
    per: perTot.map((x) => x / regTot) as [number, number, number],
    sf: sum((g) => g.st[0][0] + g.st[1][0]) / (2 * n),
    ot: regular.filter((g) => g.ot).length / n,
    ppo: sum((g) => g.st[0][5] + g.st[1][5]) / (2 * n),
    pp: sum((g) => g.st[0][4] + g.st[1][4]) / Math.max(1, sum((g) => g.st[0][5] + g.st[1][5])),
  };

  // Team form: plain season averages, plus decay-weighted attack and defence for the model.
  const form = new Map<number, TeamForm>();
  const now = games[0]?.t ?? Date.now() / 1000;
  for (const [team, list] of byTeam) {
    const gs = list.filter((g) => !g.po);
    if (!gs.length) continue;
    const k = gs.length;
    const side = (g: RawGame) => (g.h === team ? 0 : 1);
    const mean = (f: (g: RawGame, s: 0 | 1) => number) => gs.reduce((s, g) => s + f(g, side(g) as 0 | 1), 0) / k;
    const venue = (home: boolean, f: (g: RawGame, s: 0 | 1) => number) => { const v = gs.filter((g) => (g.h === team) === home); return v.length ? v.reduce((s, g) => s + f(g, side(g) as 0 | 1), 0) / v.length : 0; };
    const rf = (g: RawGame, s: 0 | 1) => reg(g)[s];
    const ra = (g: RawGame, s: 0 | 1) => reg(g)[1 - s];
    const ppg = gs.reduce((s, g) => s + g.st[side(g)][4], 0), ppo = gs.reduce((s, g) => s + g.st[side(g)][5], 0);
    const pkg = gs.reduce((s, g) => s + g.st[1 - side(g)][4], 0), pko = gs.reduce((s, g) => s + g.st[1 - side(g)][5], 0);
    const fw = gs.reduce((s, g) => s + g.st[side(g)][6], 0), ft = gs.reduce((s, g) => s + g.st[side(g)][7], 0);
    // Weighted: half-life of 20 days, shrunk to average with six games' weight.
    let wf = 0, wa = 0, wt = 0;
    for (const g of gs) {
      const s = side(g) as 0 | 1;
      const wgt = Math.pow(0.5, (now - g.t) / 86400 / 20);
      const exp = s === 0 ? [avg.h, avg.a] : [avg.a, avg.h];
      wf += wgt * (rf(g, s) / (exp[0] || 1));
      wa += wgt * (ra(g, s) / (exp[1] || 1));
      wt += wgt;
    }
    const shrink = (x: number) => (x + 6) / (wt + 6);
    form.set(team, {
      games: k, gf: mean(rf), ga: mean(ra),
      hgf: venue(true, rf), hga: venue(true, ra), agf: venue(false, rf), aga: venue(false, ra),
      sf: mean((g, s) => g.st[s][0]), sa: mean((g, s) => g.st[1 - s][0]),
      pp: ppo ? ppg / ppo : 0, pk: pko ? 1 - pkg / pko : 0, ppo: ppo / k, ppoA: pko / k,
      fo: ft ? fw / ft : 0.5,
      hits: mean((g, s) => g.st[s][1]), blocks: mean((g, s) => g.st[s][2]), pim: mean((g, s) => g.st[s][3]),
      give: mean((g, s) => g.st[s][8]), take: mean((g, s) => g.st[s][9]),
      per: [0, 1, 2].map((i) => [mean((g, s) => g.p[i]?.[s] ?? 0), mean((g, s) => g.p[i]?.[1 - s] ?? 0)]) as [number, number][],
      att: shrink(wf), def: shrink(wa),
    });
  }

  return {
    generatedAt: raw.generatedAt, season: raw.season, teams, players, games, game, byTeam, skates, goalieGames, dressed, squad, form, avg,
    standings: raw.standings, fixtures: raw.fixtures, fixture: new Map(raw.fixtures.map((f) => [f.id, f])),
  };
}

let worldP: Promise<NhlWorld> | null = null;
export function nhlWorld(): Promise<NhlWorld> {
  worldP ??= fetch(`${import.meta.env.BASE_URL}data/nhl.json`, { cache: "no-cache" })
    .then((res) => {
      if (!res.ok) throw new Error(res.status === 404 ? "NHL data isn't published yet." : `HTTP ${res.status}`);
      return res.json() as Promise<RawNhl>;
    })
    .then(build);
  worldP.catch(() => { worldP = null; });
  return worldP;
}

let shotsP: Promise<RawNhlShots | null> | null = null;
export function nhlShots(): Promise<RawNhlShots | null> {
  shotsP ??= fetch(`${import.meta.env.BASE_URL}data/nhl-shots.json`, { cache: "no-cache" })
    .then((res) => (res.ok ? (res.json() as Promise<RawNhlShots>) : null))
    .catch(() => null);
  return shotsP;
}
