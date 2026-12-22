import type { App, PlayerStats, RawFixture, RawMatch, RawShots, RawSoccer, Side } from "./types";
import { decayMean, shrink } from "./math";

export interface LeagueAvg {
  n: number;
  hg: number; ag: number; // goals per match by venue
  hc: number; ac: number; // corners
  hy: number; ay: number; // yellow cards
  hs: number; as: number; // shots
  red: number; // red cards per match, both sides
  pens: number; // penalties awarded per team per match
  share1: number; // share of goals scored in the first half
}

export interface Ratings {
  n: number;
  att: number; def: number; // goals, 1 = league average
  cFor: number; cAg: number; // corners won and conceded
  yFor: number; yAg: number; // yellows received, and drawn from opponents
  sFor: number; sAg: number; // shots taken and allowed
  penW: number; penC: number; // penalties won and conceded
  redF: number;
}

export interface SoccerTeam { id: number; name: string; logo: string }
export interface SoccerPlayer { id: number; name: string; short: string; pos: string; team: number | null; inj: [string, string | null, string | null] | null; photo: string }

export interface SoccerWorld {
  generatedAt: string;
  source: string;
  leagues: RawSoccer["leagues"];
  league: Map<number, RawSoccer["leagues"][number]>;
  teams: Map<number, SoccerTeam>;
  players: Map<number, SoccerPlayer>;
  refs: RawSoccer["refs"];
  matches: RawMatch[]; // newest first
  match: Map<number, RawMatch>;
  byTeam: Map<number, RawMatch[]>; // newest first
  apps: Map<number, App[]>; // per player, newest first
  /** Player ids who played for each team this season. */
  squad: Map<number, Set<number>>;
  fixtures: RawFixture[];
  fixture: Map<number, RawFixture>;
  lg: Map<number, LeagueAvg>;
  all: LeagueAvg;
  ratings: Map<number, Ratings>;
  standings: NonNullable<RawSoccer["standings"]>;
}

const IMG = "https://sports.bzzoiro.com/img/football";
export const teamLogo = (id: number) => `${IMG}/team/${id}/`;
export const playerPhoto = (id: number) => `${IMG}/player/${id}/`;
export const leagueLogo = (id: number) => `${IMG}/league/${id}/`;

const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const side = (m: RawMatch, home: boolean): Side | null => (home ? m.sh : m.sa);

function leagueAvg(ms: RawMatch[]): LeagueAvg {
  const st = ms.filter((m) => m.sh && m.sa);
  const halves = ms.filter((m) => m.s1[0] != null && m.s1[1] != null);
  const g1 = halves.reduce((a, m) => a + (m.s1[0] ?? 0) + (m.s1[1] ?? 0), 0);
  const gAll = halves.reduce((a, m) => a + m.s[0] + m.s[1], 0);
  return {
    n: ms.length,
    hg: avg(ms.map((m) => m.s[0])), ag: avg(ms.map((m) => m.s[1])),
    hc: avg(st.map((m) => m.sh![0])), ac: avg(st.map((m) => m.sa![0])),
    hy: avg(st.map((m) => m.sh![1])), ay: avg(st.map((m) => m.sa![1])),
    hs: avg(st.map((m) => m.sh![3])), as: avg(st.map((m) => m.sa![3])),
    red: avg(st.map((m) => m.sh![2] + m.sa![2])),
    pens: avg(ms.map((m) => (m.pens[0] + m.pens[1]) / 2)),
    share1: gAll ? g1 / gAll : 0.45,
  };
}

/** League averages, falling back to all competitions where a league has few matches. */
function blendAvg(l: LeagueAvg, all: LeagueAvg): LeagueAvg {
  const k = 40;
  const w = l.n / (l.n + k);
  const mix = (a: number, b: number) => (a || b) * w + b * (1 - w);
  return {
    n: l.n,
    hg: mix(l.hg, all.hg), ag: mix(l.ag, all.ag), hc: mix(l.hc, all.hc), ac: mix(l.ac, all.ac),
    hy: mix(l.hy, all.hy), ay: mix(l.ay, all.ay), hs: mix(l.hs, all.hs), as: mix(l.as, all.as),
    red: mix(l.red, all.red), pens: mix(l.pens, all.pens), share1: mix(l.share1, all.share1),
  };
}

export function buildWorld(raw: RawSoccer): SoccerWorld {
  const matches = raw.matches.slice().sort((a, b) => b.t - a.t);
  const match = new Map(matches.map((m) => [m.id, m]));
  const all = leagueAvg(matches);
  const lg = new Map<number, LeagueAvg>();
  for (const l of raw.leagues) lg.set(l.id, blendAvg(leagueAvg(matches.filter((m) => m.l === l.id)), all));
  const L = (id: number) => lg.get(id) ?? all;

  const byTeam = new Map<number, RawMatch[]>();
  for (const m of matches) for (const t of [m.h, m.a]) {
    if (!byTeam.has(t)) byTeam.set(t, []);
    byTeam.get(t)!.push(m);
  }

  // Ratings: each match scored against that competition's average for the venue, recent games
  // weighted more, and pulled towards average when a team has played few games.
  const ratings = new Map<number, Ratings>();
  for (const [t, ms] of byTeam) {
    const rows = ms.map((m) => {
      const home = m.h === t;
      const a = L(m.l);
      const mine = side(m, home);
      const theirs = side(m, !home);
      const gf = home ? m.s[0] : m.s[1];
      const ga = home ? m.s[1] : m.s[0];
      const xgf = mine?.[6] || gf;
      const xga = theirs?.[6] || ga;
      const lf = home ? a.hg : a.ag;
      const la = home ? a.ag : a.hg;
      return {
        att: (0.5 * gf + 0.5 * xgf) / (lf || 1.3),
        def: (0.5 * ga + 0.5 * xga) / (la || 1.3),
        cFor: mine ? mine[0] / ((home ? a.hc : a.ac) || 5) : null,
        cAg: theirs ? theirs[0] / ((home ? a.ac : a.hc) || 5) : null,
        yFor: mine ? mine[1] / ((home ? a.hy : a.ay) || 2) : null,
        yAg: theirs ? theirs[1] / ((home ? a.ay : a.hy) || 2) : null,
        sFor: mine ? mine[3] / ((home ? a.hs : a.as) || 12) : null,
        sAg: theirs ? theirs[3] / ((home ? a.as : a.hs) || 12) : null,
        penW: (home ? m.pens[0] : m.pens[1]) / (a.pens || 0.15),
        penC: (home ? m.pens[1] : m.pens[0]) / (a.pens || 0.15),
        red: mine ? mine[2] : 0,
      };
    });
    const r = (key: keyof (typeof rows)[number], k = 6) => {
      const v = rows.map((x) => x[key]).filter((x): x is number => typeof x === "number");
      const d = decayMean(v, 12);
      return shrink(d.mean, d.weight, k);
    };
    ratings.set(t, {
      n: ms.length,
      att: r("att"), def: r("def"), cFor: r("cFor"), cAg: r("cAg"), yFor: r("yFor"), yAg: r("yAg"),
      sFor: r("sFor"), sAg: r("sAg"), penW: r("penW", 25), penC: r("penC", 25), redF: 1,
    });
  }

  const teams = new Map<number, SoccerTeam>(Object.entries(raw.teams).map(([id, t]) => [Number(id), { id: Number(id), name: t.n, logo: teamLogo(Number(id)) }]));
  const players = new Map<number, SoccerPlayer>(Object.entries(raw.players).map(([id, p]) => [Number(id), {
    id: Number(id), name: p.n, short: p.s, pos: p.pos, team: p.t, inj: p.inj, photo: playerPhoto(Number(id)),
  }]));

  const apps = new Map<number, App[]>();
  const squad = new Map<number, Set<number>>();
  for (const r of raw.apps) {
    const [mid, pid, team, min, started, goals, assists, shots, sot, yellow, red, fouls, tackles, passes, xg, xa, fouled, saves, obsot] = r;
    const m = match.get(mid);
    if (!m) continue;
    const stats: PlayerStats = { goals, assists, ga: goals + assists, shots, sot, obsot: obsot ?? NaN, yellow, red, fouls, tackles, passes, fouled, saves, xg, xa };
    if (!apps.has(pid)) apps.set(pid, []);
    apps.get(pid)!.push({ match: mid, t: m.t, team, opp: team === m.h ? m.a : m.h, home: team === m.h, min, started: started === 1, stats });
    if (!squad.has(team)) squad.set(team, new Set());
    squad.get(team)!.add(pid);
  }
  for (const list of apps.values()) list.sort((a, b) => b.t - a.t);

  const fixtures = raw.fixtures.slice().sort((a, b) => a.t - b.t);
  return {
    generatedAt: raw.generatedAt, source: raw.source, leagues: raw.leagues,
    league: new Map(raw.leagues.map((l) => [l.id, l])),
    teams, players, refs: raw.refs, matches, match, byTeam, apps, squad,
    fixtures, fixture: new Map(fixtures.map((f) => [f.id, f])),
    lg, all, ratings, standings: raw.standings ?? {},
  };
}

let worldP: Promise<SoccerWorld> | null = null;
export function soccerWorld(): Promise<SoccerWorld> {
  worldP ??= fetch(`${import.meta.env.BASE_URL}data/soccer.json`, { cache: "no-cache" })
    .then((res) => {
      if (!res.ok) throw new Error("No soccer data yet. It refreshes every two hours.");
      return res.json() as Promise<RawSoccer>;
    })
    .then(buildWorld);
  worldP.catch(() => { worldP = null; });
  return worldP;
}

const shotsP = new Map<number, Promise<RawShots | null>>();
/** Shot maps for one league, a separate file loaded only where one is drawn. */
export function soccerShots(league: number): Promise<RawShots | null> {
  let p = shotsP.get(league);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}data/soccer-shots/${league}.json`, { cache: "no-cache" })
      .then((res) => (res.ok ? (res.json() as Promise<RawShots>) : null))
      .catch(() => null);
    shotsP.set(league, p);
  }
  return p;
}

/** Whether a league has player stats (props, player pages, DvP). */
export const isFull = (w: SoccerWorld, league: number) => (w.league.get(league)?.full ?? 1) === 1;
