/** Darts: what data/darts.json holds, indexed for the pages. */

/** One player's match stats: average, checkout %, 180s, 140+, 100+, highest checkout. */
/** [average, checkout % (often missing), 180s, 140+, 100+, highest checkout] */
export type StatRow = [number, number | null, number, number, number, number];

export interface RawPlayer {
  n: string; s: string; cc: string; c: string;
  elo: number | null; em: number | null; ep: number | null;
  /** Season averages from the feed: 3-dart average, checkout %, 180s a match, legs won %. */
  avg: number | null; co: number | null; t180: number | null; lw: number | null;
  /** Order of Merit place and prize money (GBP). */
  rk: number | null; pz: number | null;
}

export interface RawFixture {
  id: number; t: number; tr: number | null; rd: string; p: [number, number];
  /** Best of sets (1 or null = a legs match) and best of legs (per set in a sets match). */
  bs: number | null; bl: number | null; ft: number | null;
  st: "scheduled" | "live" | "finished" | "walkover" | "postponed" | "cancelled";
  sc: [number, number] | null; lg: [number, number] | null; cur: number | null; win: number | null;
  /** The feed's ELO-based win chances, 0-100, and its confidence band. */
  pred: [number, number, string] | null;
  /** Match winner by book: name, price for player 1, price for player 2, movements. */
  books: [string, number, number, string | null, string | null][];
  src: string;
  /** Any other market the books offered. */
  mk: { k: string; f: string; l: number | null; per: string; sel: string[]; b: [string, Record<string, number>][] }[];
  stats: [StatRow | null, StatRow | null] | null;
  h2h: { n: number; w: [number, number]; avg: [number | null, number | null]; r: [number, number, string, string, 1 | 2, number, number][] } | null;
}

/** A finished match: id, time, tournament, round, p1, p2, score 1, score 2, best of sets, best of legs, winner, price 1, price 2, stats 1, stats 2, first to throw. */
export type RawMatch = [number, number, number | null, string, number, number, number, number, number | null, number | null, number | null, number | null, number | null, StatRow | null, StatRow | null, number | null];

export interface RawDarts {
  generatedAt: string;
  tours: Record<string, [string, string]>;
  players: Record<string, RawPlayer>;
  fixtures: RawFixture[];
  matches: RawMatch[];
}

export interface DartsPlayer extends RawPlayer { id: number; short: string; flag: string }

/** One player's side of a finished match, from his point of view. */
export interface PlayerMatch {
  id: number; t: number; tour: string; cat: string; round: string;
  opp: number; won: boolean;
  /** Sets (or legs in a legs match) for and against. */
  for: number; against: number;
  sets: boolean; bs: number | null; bl: number | null;
  /** Legs he played, counted in a legs match, estimated in a sets match. */
  legs: number; legsExact: boolean;
  price: number | null;
  stats: StatRow | null;
  oppStats: StatRow | null;
}

export interface DartsWorld {
  generatedAt: string;
  players: Map<number, DartsPlayer>;
  fixtures: RawFixture[];
  fixture: Map<number, RawFixture>;
  tours: Map<number, [string, string]>;
  /** Each player's matches, newest first. */
  byPlayer: Map<number, PlayerMatch[]>;
  /** Across every match with stats: legs a 180 is hit in, and so on, for priors and the board shading. */
  league: { avg: number; avgSd: number; per180: number; per140: number; per100: number; co: number; hc: number; p170: number };
  /** How much a point of average is worth in leg-win chance, fitted from legs matches with stats. */
  legSlope: number;
}

/** Flag emoji from a country code. The feed uses EN, SC, WA and NI for the home nations. */
const SUB: Record<string, string> = { EN: "gbeng", SC: "gbsct", WA: "gbwls" };
export function flagOf(cc: string) {
  const c = (cc || "").toUpperCase();
  if (SUB[c]) return String.fromCodePoint(0x1f3f4, ...[...SUB[c]].map((ch) => 0xe0000 + ch.charCodeAt(0)), 0xe007f);
  const iso = c === "NI" ? "GB" : c === "UK" ? "GB" : c;
  if (!/^[A-Z]{2}$/.test(iso)) return "🎯";
  return String.fromCodePoint(...[...iso].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

const shortName = (n: string) => { const p = n.trim().split(/\s+/); return p.length > 1 ? `${p[0][0]}. ${p.slice(1).join(" ")}` : n; };

/** Expected legs in a race to `n` legs when each leg goes one way with chance q. */
export function raceLegs(n: number, q = 0.55) {
  let e = 0;
  for (let k = 0; k < n; k++) {
    // Winner takes n, loser k: C(n-1+k, k) q^n (1-q)^k, both ways round.
    let c = 1;
    for (let i = 1; i <= k; i++) c = (c * (n - 1 + i)) / i;
    e += (n + k) * c * (q ** n * (1 - q) ** k + (1 - q) ** n * q ** k);
  }
  return e;
}

function build(raw: RawDarts): DartsWorld {
  const players = new Map<number, DartsPlayer>(Object.entries(raw.players).map(([id, p]) => [Number(id), { ...p, id: Number(id), short: p.s || shortName(p.n), flag: flagOf(p.cc) }]));
  const tours = new Map<number, [string, string]>(Object.entries(raw.tours).map(([id, x]) => [Number(id), x]));
  const byPlayer = new Map<number, PlayerMatch[]>();
  const push = (id: number, m: PlayerMatch) => { const l = byPlayer.get(id); if (l) l.push(m); else byPlayer.set(id, [m]); };
  let legsWithStats = 0, n180 = 0, n140 = 0, n100 = 0, coSum = 0, coN = 0, hcSum = 0, hcN = 0, n170 = 0, avgs: number[] = [];
  const fit: [number, number, number][] = []; // average gap, legs share, legs
  for (const m of raw.matches) {
    const [id, t, tr, round, p1, p2, s1, s2, bs, bl, win, o1, o2, st1, st2] = m;
    const sets = (bs ?? 1) > 1;
    // In a sets match the feed gives sets only, so legs are estimated from the set count and the race length.
    const legsExact = !sets;
    const legs = sets ? Math.round((s1 + s2) * raceLegs(Math.ceil((bl ?? 5) / 2))) : s1 + s2;
    const tour = tr != null ? tours.get(tr) : undefined;
    const base = { id, t, tour: tour?.[0] ?? "", cat: tour?.[1] ?? "", round, sets, bs, bl, legs, legsExact };
    push(p1, { ...base, opp: p2, won: win === p1, for: s1, against: s2, price: o1, stats: st1, oppStats: st2 });
    push(p2, { ...base, opp: p1, won: win === p2, for: s2, against: s1, price: o2, stats: st2, oppStats: st1 });
    if (st1 && st2 && legs > 0) {
      legsWithStats += legs; n180 += st1[2] + st2[2]; n140 += st1[3] + st2[3]; n100 += st1[4] + st2[4];
      for (const c of [st1[1], st2[1]]) if (c != null) { coSum += c; coN++; }
      hcSum += st1[5] + st2[5]; hcN += 2; avgs.push(st1[0], st2[0]);
      if (st1[5] === 170) n170++;
      if (st2[5] === 170) n170++;
      if (legsExact && s1 + s2 >= 5) fit.push([st1[0] - st2[0], s1 / (s1 + s2), s1 + s2]);
    }
  }
  for (const l of byPlayer.values()) l.sort((a, b) => b.t - a.t);
  // De-duplicate: a match lands once per player list, but the overall list is unique already.
  const mean = avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : 90;
  const sd = avgs.length ? Math.sqrt(avgs.reduce((a, b) => a + (b - mean) ** 2, 0) / avgs.length) : 6;
  // Least squares through 0.5: legs share - 0.5 = slope x average gap, weighted by legs played.
  let num = 0, den = 0;
  for (const [gap, share, w] of fit) { num += w * gap * (share - 0.5); den += w * gap * gap; }
  const legSlope = den > 0 ? Math.min(0.03, Math.max(0.008, num / den)) : 0.018;
  const fixtures = raw.fixtures.slice().sort((a, b) => a.t - b.t);
  return {
    generatedAt: raw.generatedAt, players, tours, fixtures, fixture: new Map(fixtures.map((f) => [f.id, f])), byPlayer,
    league: {
      avg: mean, avgSd: sd,
      per180: legsWithStats ? n180 / legsWithStats / 2 : 0.25, per140: legsWithStats ? n140 / legsWithStats / 2 : 0.3, per100: legsWithStats ? n100 / legsWithStats / 2 : 0.6,
      co: coN ? coSum / coN : 38, hc: hcN ? hcSum / hcN : 100, p170: hcN ? n170 / hcN : 0.02,
    },
    legSlope,
  };
}

let worldP: Promise<DartsWorld> | null = null;
export function dartsWorld() {
  worldP ??= fetch(`${import.meta.env.BASE_URL}data/darts.json`, { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error("Darts data isn't published yet. It updates every 30 minutes."); return r.json() as Promise<RawDarts>; })
    .then(build)
    .catch((e) => { worldP = null; throw e; });
  return worldP;
}

export const isSets = (f: { bs: number | null }) => (f.bs ?? 1) > 1;
export const tourOf = (w: DartsWorld, f: RawFixture) => (f.tr != null ? w.tours.get(f.tr)?.[0] ?? "" : "");
