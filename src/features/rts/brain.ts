import type { SportId } from "@/data/types";
import { getAdapter } from "@/data/adapters";
import { phi } from "@/stats/engine";
import { nhlWorld } from "@/data/nhl/world";
import { soccerWorld } from "@/data/soccer/world";
import { dartsWorld } from "@/data/darts/world";
import { fairOf, getPool, sportName, type Leg, type Pool } from "./pool";
import { conceptLabel, legMatchesStats, norm, parse, type Parsed } from "./nlu";

/* ------------------------------------------------------------ grading */

export type Tone = "pos" | "neg" | "mid";
export interface Assessment {
  score: number;
  grade: string;
  verdict: string;
  tone: Tone;
  reasons: { tone: Tone; text: string }[];
  l5?: [number, number];
  l10?: [number, number];
  l20?: [number, number];
  streak: number;
}

export const isHit = (l: Leg, v: number) => (l.line == null ? v > 0 : l.side === "under" ? v < l.line : v > l.line);
export function hitsIn(l: Leg, n: number): [number, number] {
  const xs = l.recent.slice(-n);
  return [xs.filter((v) => isHit(l, v)).length, xs.length];
}
/** Consecutive results on this side, newest first. */
export function streakOf(l: Leg) {
  let s = 0;
  for (let i = l.recent.length - 1; i >= 0 && isHit(l, l.recent[i]); i--) s++;
  return s;
}
const shrink = ([h, n]: [number, number]) => (h + 1) / (n + 2);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const f1 = (x: number) => (Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(1));
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const surname = (n: string) => n.split(" ").slice(-1)[0];

export const GRADES: [number, string][] = [[84, "A+"], [77, "A"], [71, "B+"], [65, "B"], [59, "C+"], [52, "C"], [44, "D"], [0, "F"]];
export const gradeOf = (score: number) => GRADES.find(([min]) => score >= min)![1];

const cache = new WeakMap<Leg, Assessment>();
export function assess(l: Leg): Assessment {
  const hit = cache.get(l);
  if (hit) return hit;
  const parts: [number, number][] = [[l.p, 0.45]];
  const reasons: Assessment["reasons"] = [];
  const who = l.kind === "prop" ? surname(l.who) : "It";
  const l5 = l.recent.length ? hitsIn(l, 5) : undefined;
  const l10 = l.recent.length ? hitsIn(l, 10) : undefined;
  const l20 = l.recent.length ? hitsIn(l, 20) : undefined;
  const streak = streakOf(l);

  reasons.push({ tone: l.p >= 0.62 ? "pos" : l.p <= 0.45 ? "neg" : "mid", text: `Model makes it ${pct(l.p)}, fair odds ${l.fair.toFixed(2)}` });
  if (l10 && l10[1] >= 3) {
    parts.push([shrink(l10), 0.22]);
    const r = l10[0] / l10[1];
    reasons.push({ tone: r >= 0.7 ? "pos" : r <= 0.4 ? "neg" : "mid", text: `${l10[0]} of the last ${l10[1]} landed` });
    if (streak >= 4) reasons.push({ tone: "pos", text: `${streak} in a row` });
    if (l10[1] < 5) reasons.push({ tone: "neg", text: `Small sample: only ${l10[1]} games` });
  }
  if (l.szn && l.szn[1] >= 5) parts.push([shrink(l.szn), 0.1]);
  if (l.proj != null && l.line != null && l.kind === "prop") {
    const gap = l.side === "under" ? l.line - l.proj : l.proj - l.line;
    const rel = gap / Math.max(0.5, Math.abs(l.line));
    reasons.push({ tone: rel > 0.08 ? "pos" : rel < -0.03 ? "neg" : "mid", text: `Projected ${f1(l.proj)} against the ${l.line} line` });
  }
  if (l.h2h && l.h2h.n >= 2) {
    parts.push([shrink([l.h2h.hits, l.h2h.n]), 0.06]);
    const r = l.h2h.hits / l.h2h.n;
    reasons.push({ tone: r >= 0.66 ? "pos" : r <= 0.34 ? "neg" : "mid", text: `${l.h2h.hits} of ${l.h2h.n} against ${l.opp}` });
  }
  if (l.oppRank && l.oppRank.n > 1) {
    const soft = (l.oppRank.rank - 1) / (l.oppRank.n - 1);
    const good = l.side === "under" ? 1 - soft : soft;
    parts.push([good, 0.1]);
    const fromSoft = l.oppRank.n + 1 - l.oppRank.rank;
    reasons.push({ tone: good >= 0.66 ? "pos" : good <= 0.34 ? "neg" : "mid", text: soft >= 0.5 ? `${l.opp} are the ${ord(fromSoft)} easiest to score on for this` : `${l.opp} are the ${ord(l.oppRank.rank)} toughest on this` });
  }
  if (l.hist && l.hist.n >= 5) {
    parts.push([l.hist.p, 0.15]);
    reasons.push({ tone: l.hist.p >= 0.6 ? "pos" : l.hist.p <= 0.4 ? "neg" : "mid", text: `Landed ${pct(l.hist.p)} of the time in ${l.hist.n} similar games this season` });
  }
  if (l.ev != null && l.price) {
    parts.push([Math.max(0, Math.min(1, 0.5 + l.ev * 2.5)), 0.07]);
    reasons.push({ tone: l.ev > 0.03 ? "pos" : l.ev < -0.05 ? "neg" : "mid", text: `Best price ${l.price.toFixed(2)}${l.book ? ` (${l.book})` : ""}: ${l.ev >= 0 ? "+" : ""}${Math.round(l.ev * 100)}% on the model` });
  }
  const W = parts.reduce((a, [, w]) => a + w, 0);
  const raw = parts.reduce((a, [x, w]) => a + x * w, 0) / W;
  const score = Math.round(Math.max(0, Math.min(1, raw)) * 100);
  const grade = gradeOf(score);
  const verdict = score >= 80 ? "Strong" : score >= 70 ? "Solid" : score >= 61 ? "Lean" : score >= 52 ? "Coin flip" : score >= 44 ? "Sus" : "Avoid";
  void who;
  const out: Assessment = { score, grade, verdict, tone: score >= 65 ? "pos" : score < 52 ? "neg" : "mid", reasons, l5, l10, l20, streak };
  cache.set(l, out);
  return out;
}

/* ------------------------------------------------------------ a leg at any line */

function cdfNormal(x: number, mu: number, sd: number) { return phi((x - mu) / Math.max(0.3, sd)); }
/** The same bet at another line or side, priced from the leg's own spread or count distribution. */
export function atLine(base: Leg, line: number, side: "over" | "under"): Leg {
  let pOver: number;
  if (base.pmf) {
    pOver = base.pmf.reduce((a, q, k) => a + (k > line ? q : 0), 0);
  } else if (base.sd != null && base.proj != null) {
    // Whole-number stats: a line of 24 means 24.5 for over and 23.5 for under, push excluded.
    const isInt = Number.isInteger(line);
    pOver = 1 - cdfNormal(line + (isInt ? 0.5 : 0), base.proj, base.sd);
    if (isInt) {
      const under = cdfNormal(line - 0.5, base.proj, base.sd);
      pOver = pOver / Math.max(0.01, pOver + under);
    }
  } else {
    const xs = base.recent;
    pOver = xs.length ? (xs.filter((v) => v > line).length + 0.5) / (xs.length + 1) : 0.5;
  }
  const p = Math.max(0.01, Math.min(0.99, side === "under" ? 1 - pOver : pOver));
  const short = base.label.replace(/^(Over|Under) [\d.]+ /, "");
  return {
    ...base, id: `${base.id}@${side}${line}`, side, line, p, fair: fairOf(p),
    price: base.line === line && base.side === side ? base.price : undefined, ev: base.line === line && base.side === side ? base.ev : undefined,
    label: `${side === "over" ? "Over" : "Under"} ${line} ${short}`,
    szn: undefined,
    h2h: base.h2h && base.line === line && base.side === side ? base.h2h : undefined,
  };
}

/* ------------------------------------------------------------ replies */

export interface HistRow { date: string; opp: string; value: number; hit: boolean | null; home?: boolean }
export type Block =
  | { t: "text"; text: string }
  | { t: "slip"; title: string; legs: Leg[]; note?: string; sgm: boolean }
  | { t: "legs"; title: string; legs: Leg[]; sub?: string; perfect?: boolean }
  | { t: "bet"; leg: Leg; note?: string }
  | { t: "history"; title: string; sub: string; rows: HistRow[]; line: number | null; side: Leg["side"]; leg?: Leg }
  | { t: "h2h"; title: string; sub: string; rows: { date: string; a: string; b: string; sa: number; sb: number }[]; wins: [number, number, number]; names: [string, string] }
  | { t: "games"; rows: { sport: SportId; label: string; start: number; n: number; comp?: string }[] };
export interface Reply { blocks: Block[]; chips: string[] }

/** What the last answer was about, so "add a leg" or "make it safer" work. */
export interface Context { last?: Parsed; shown?: string[]; legs?: Leg[] }

const sportsOf = (legs: Leg[]) => [...new Set(legs.map((l) => sportName(l.sport)))].join(" + ");
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
export const when = (ms: number) => dayFmt.format(new Date(ms)).replace(/\s?([AP]M)/i, (m) => m.trim().toLowerCase());

function windowOf(legs: Leg[], q: Parsed, now: number): Leg[] {
  if (q.when === "week") return legs;
  if (q.when === "today") return legs.filter((l) => l.startMs < now + 24 * 3600e3);
  if (q.when === "tomorrow") return legs.filter((l) => l.startMs >= now + 18 * 3600e3 && l.startMs < now + 48 * 3600e3);
  // Default: the next 36 hours, or each sport's next day of games when it has none that soon.
  const out: Leg[] = [];
  const bySport = new Map<SportId, Leg[]>();
  for (const l of legs) bySport.set(l.sport, [...(bySport.get(l.sport) ?? []), l]);
  for (const list of bySport.values()) {
    const soon = list.filter((l) => l.startMs < now + 36 * 3600e3);
    if (soon.length) out.push(...soon);
    else {
      const first = Math.min(...list.map((l) => l.startMs));
      out.push(...list.filter((l) => l.startMs < first + 24 * 3600e3));
    }
  }
  return out;
}

function filtered(pool: Pool, q: Parsed, opts: { ignorePlayers?: boolean; ignoreWhen?: boolean } = {}): Leg[] {
  const now = Date.now();
  let legs = pool.legs;
  if (q.sports.length) legs = legs.filter((l) => q.sports.includes(l.sport));
  if (q.comps.length) legs = legs.filter((l) => l.comp && q.comps.includes(l.comp));
  if (q.teams.length) {
    const keys = new Set(q.teams.flatMap((t) => [`${t.sport}|${t.abbr}`, `${t.sport}|${t.name}`]));
    legs = legs.filter((l) => keys.has(`${l.sport}|${l.team}`) || keys.has(`${l.sport}|${l.opp}`) || keys.has(`${l.sport}|${l.teamName}`) || keys.has(`${l.sport}|${l.oppName}`));
  }
  if (q.players.length && !opts.ignorePlayers) {
    const ids = new Set(q.players.map((p) => `${p.sport}|${p.id}`));
    legs = legs.filter((l) => l.kind === "prop" && ids.has(`${l.sport}|${l.whoId}`));
  }
  if (q.stats.length) legs = legs.filter((l) => legMatchesStats(l, q.stats));
  if (q.props === true) legs = legs.filter((l) => l.kind === "prop");
  if (q.props === false) legs = legs.filter((l) => l.kind === "game");
  if (q.side) legs = legs.filter((l) => l.side === q.side || l.kind === "game" || l.side === "yes");
  return opts.ignoreWhen || q.players.length || q.teams.length ? legs : windowOf(legs, q, now);
}

/** How a leg ranks for "best": likely, backed by results, and worth having on a slip. */
function rankKey(l: Leg, mode: Parsed["mode"]) {
  const a = assess(l);
  if (mode === "value") return (l.ev ?? -1) * 100 + a.score / 10;
  if (mode === "safe") return a.score + l.p * 20;
  if (mode === "longshot") return a.score * Math.min(4, l.price ?? l.fair);
  // Balanced: near-certain legs at 1.05 aren't much of a bet, so they rank lower.
  const odds = l.price ?? l.fair;
  return a.score - (odds < 1.25 ? (1.25 - odds) * 60 : 0) - (l.p < 0.5 ? (0.5 - l.p) * 60 : 0);
}

/** One leg per player and market, the stronger side and line. `perStat` caps how many share a market, for variety. */
function bestPerPlayer(legs: Leg[], mode: Parsed["mode"], perPlayer = 1, perStat = Infinity) {
  const keyed = legs.map((l) => [rankKey(l, mode), l] as const).sort((a, b) => b[0] - a[0]);
  const seen = new Map<string, number>();
  const seenStat = new Set<string>();
  const statCount = new Map<string, number>();
  const out: Leg[] = [];
  for (const [, l] of keyed) {
    const who = `${l.sport}|${l.kind === "prop" ? l.whoId : `${l.game}|${l.stat}`}`;
    const ws = `${who}|${l.stat}`;
    const sk = `${l.sport}|${l.statLabel}|${l.side}`;
    if (seenStat.has(ws) || (seen.get(who) ?? 0) >= perPlayer || (statCount.get(sk) ?? 0) >= perStat) continue;
    seenStat.add(ws);
    seen.set(who, (seen.get(who) ?? 0) + 1);
    statCount.set(sk, (statCount.get(sk) ?? 0) + 1);
    out.push(l);
  }
  return out;
}

/** Takes from each sport in turn, so a request across sports gets a real mix. */
function interleave(legs: Leg[], sports: SportId[]) {
  const by = new Map(sports.map((s) => [s, legs.filter((l) => l.sport === s)]));
  const out: Leg[] = [];
  for (let i = 0; out.length < legs.length; i++) {
    let added = false;
    for (const s of sports) { const x = by.get(s)?.[i]; if (x) { out.push(x); added = true; } }
    if (!added) break;
  }
  return out;
}

/* ------------------------------------------------------------ multis */

export function combo(legs: Leg[]) {
  const p = legs.reduce((a, l) => a * l.p, 1);
  const fair = legs.reduce((a, l) => a * l.fair, 1);
  const priced = legs.every((l) => l.price);
  const book = priced ? legs.reduce((a, l) => a * l.price!, 1) : null;
  return { p, fair, book, ev: book ? p * book - 1 : null };
}

function buildMulti(pool: Pool, q: Parsed, avoid: Set<string>): { legs: Leg[]; why?: string } {
  let cands = filtered(pool, q, { ignorePlayers: true });
  const pinned: Leg[] = [];
  // Named players go on the slip: their own best leg, or the one asked for.
  for (const pl of q.players) {
    const mine = pool.legs.filter((l) => l.kind === "prop" && l.sport === pl.sport && l.whoId === pl.id && (!q.stats.length || legMatchesStats(l, q.stats)));
    if (!mine.length) continue;
    let pick = bestPerPlayer(mine, q.mode)[0];
    if (q.line != null && pick) pick = atLine(pick, q.line, q.side ?? (pick.side === "under" ? "under" : "over"));
    if (pick) pinned.push(pick);
  }
  // With a target price, legs can be longer than usual to get there.
  const perLeg = q.odds ? Math.pow(q.odds, 1 / (q.legs ?? 3)) : null;
  const lo = perLeg ? Math.min(0.55, 0.8 / perLeg) : 0.55;
  const range: [number, number] = q.mode === "safe" ? [0.68, 0.9] : q.mode === "longshot" ? [0.28, 0.75] : [lo, 0.9];
  // A leg at 1.05 adds nothing to a slip but risk.
  cands = cands.filter((l) => l.p >= range[0] && l.p <= range[1] && (l.price ?? l.fair) >= 1.12 && !avoid.has(l.id) && (q.mode !== "value" || (l.ev ?? -1) > 0));
  if (q.sgm) {
    const games = new Map<string, Leg[]>();
    for (const l of cands) games.set(l.game, [...(games.get(l.game) ?? []), l]);
    const pinnedGame = pinned[0]?.game;
    const ranked = [...games.entries()].filter(([g]) => !pinnedGame || g === pinnedGame)
      .map(([g, ls]) => [g, bestPerPlayer(ls, q.mode).slice(0, 6).reduce((a, l) => a + assess(l).score, 0)] as const).sort((a, b) => b[1] - a[1]);
    const g = ranked[0]?.[0];
    cands = g ? cands.filter((l) => l.game === g) : [];
  }
  let n = q.legs ?? (q.odds ? Math.max(2, Math.min(10, Math.round(Math.log(q.odds) / Math.log(q.mode === "safe" ? 1.4 : 1.7)))) : 3);
  let ranked = bestPerPlayer(cands, q.mode, 1, 3);
  const mixed = q.sports.length > 1 ? q.sports : null;

  const pick = (count: number) => {
    let list = ranked;
    if (q.odds) {
      // Aim each leg near the price that gets the slip to the target, then fill.
      const per = Math.pow(q.odds / Math.max(1, combo(pinned).book ?? combo(pinned).fair), 1 / Math.max(1, count - pinned.length));
      list = ranked.map((l) => [assess(l).score - Math.abs(Math.log(l.price ?? l.fair) - Math.log(per)) * 110, l] as const).sort((a, b) => b[0] - a[0]).map(([, l]) => l);
    }
    if (mixed) list = interleave(list, mixed);
    const chosen: Leg[] = [...pinned];
    const perGame = new Map<string, number>();
    for (const l of chosen) perGame.set(l.game, (perGame.get(l.game) ?? 0) + 1);
    const players = new Set(chosen.map((l) => `${l.sport}|${l.whoId}`));
    for (const l of list) {
      if (chosen.length >= count) break;
      if (players.has(`${l.sport}|${l.whoId}`) && l.kind === "prop") continue;
      if (!q.sgm && (perGame.get(l.game) ?? 0) >= 2) continue;
      if (l.kind === "game" && chosen.some((c) => c.kind === "game" && c.game === l.game)) continue;
      chosen.push(l);
      players.add(`${l.sport}|${l.whoId}`);
      perGame.set(l.game, (perGame.get(l.game) ?? 0) + 1);
    }
    return chosen;
  };
  let chosen = pick(n);
  // Short of the target price: add legs (up to 12) until it gets there.
  if (q.odds && !q.legs) {
    while (n < 12) {
      const c = combo(chosen);
      if ((c.book ?? c.fair) >= q.odds * 0.85) break;
      n++;
      const next = pick(n);
      if (next.length <= chosen.length) break;
      chosen = next;
    }
  }
  ranked = [];
  if (!chosen.length) return { legs: [], why: "No legs fit that. Try another sport or fewer legs." };
  return { legs: chosen.sort((a, b) => a.startMs - b.startMs) };
}

/* ------------------------------------------------------------ history */

async function historyRows(leg: Leg, oppKey: { id?: string; abbr: string; name: string }): Promise<HistRow[]> {
  if (["nba", "euroleague", "wnba", "nfl"].includes(leg.sport)) {
    const a = getAdapter(leg.sport);
    const d = await a.getPlayerDetail(leg.whoId);
    const m = a.markets.find((x) => x.id === leg.stat);
    if (!d || !m) return [];
    const slate = await a.getSlate();
    const oppId = oppKey.id ?? Object.values(slate.teams).find((t) => t.abbr === oppKey.abbr)?.id;
    return d.games.filter((g) => g.opp === oppId && !g.postseason).map((g) => {
      const v = m.value(g.stats);
      return { date: g.date, opp: slate.teams[g.opp]?.abbr ?? g.opp, value: v, hit: isHit(leg, v), home: g.home };
    });
  }
  if (leg.sport === "nhl") {
    const w = await nhlWorld();
    const opp = [...w.teams.values()].find((t) => t.abbr === oppKey.abbr || t.name === oppKey.name);
    if (!opp) return [];
    const goalie = ["saves", "ga", "so"].includes(leg.stat);
    const xs = goalie
      ? (w.goalieGames.get(Number(leg.whoId)) ?? []).filter((x) => x.opp === opp.id && x.started).map((x) => ({ t: x.t, home: x.home, v: leg.stat === "saves" ? x.saves : leg.stat === "ga" ? x.ga : x.ga === 0 && x.toi >= 58 ? 1 : 0 }))
      : (w.skates.get(Number(leg.whoId)) ?? []).filter((x) => x.opp === opp.id).map((x) => ({ t: x.t, home: x.home, v: x[leg.stat as "goals"] as number }));
    return xs.map((x) => ({ date: new Date(x.t * 1000).toISOString(), opp: opp.abbr, value: x.v, hit: isHit(leg, x.v), home: x.home }));
  }
  if (leg.sport === "soccer") {
    const w = await soccerWorld();
    const opp = [...w.teams.values()].find((t) => t.name === oppKey.name);
    if (!opp) return [];
    return (w.apps.get(Number(leg.whoId)) ?? []).filter((x) => x.opp === opp.id).map((x) => {
      const v = leg.stat === "ga" ? x.stats.goals + x.stats.assists : (x.stats as unknown as Record<string, number>)[leg.stat] ?? 0;
      return { date: new Date(x.t * 1000).toISOString(), opp: opp.name, value: v, hit: isHit(leg, v), home: x.home };
    });
  }
  return [];
}

async function teamH2H(pool: Pool, q: Parsed): Promise<Block | null> {
  const [a, b] = q.teams;
  const sport = a.sport;
  const game = pool.legs.find((l) => l.sport === sport && l.kind === "game" && ((l.team === a.abbr || l.teamName === a.name) && (!b || l.opp === b.abbr || l.oppName === b.name) || (l.opp === a.abbr || l.oppName === a.name) && (!b || l.team === b.abbr || l.teamName === b.name)));
  if (!game) return null;
  const id = Number(game.game);
  if (sport === "nhl") {
    const w = await nhlWorld();
    const f = w.fixture.get(id);
    if (!f?.h2h) return null;
    const ab = (t: number) => w.teams.get(t)?.abbr ?? "?";
    return { t: "h2h", title: `${ab(f.h)} v ${ab(f.a)}`, sub: `Last ${f.h2h.n} meetings`, names: [ab(f.h), ab(f.a)], wins: [f.h2h.w[0], 0, f.h2h.w[1]],
      rows: f.h2h.recent.map(([t, hs, as]) => ({ date: new Date(t * 1000).toISOString(), a: ab(f.h), b: ab(f.a), sa: hs, sb: as })) };
  }
  if (sport === "soccer") {
    const w = await soccerWorld();
    const f = w.fixture.get(id);
    if (!f?.h2h) return null;
    const nm = (t: number) => w.teams.get(t)?.name ?? "?";
    return { t: "h2h", title: `${nm(f.h)} v ${nm(f.a)}`, sub: `Last ${f.h2h.n} meetings`, names: [nm(f.h), nm(f.a)], wins: f.h2h.w,
      rows: f.h2h.recent.map(([t, , , hs, as]) => ({ date: new Date(t * 1000).toISOString(), a: nm(f.h), b: nm(f.a), sa: hs, sb: as })) };
  }
  if (sport === "darts") {
    const w = await dartsWorld();
    const f = w.fixture.get(id);
    if (!f?.h2h) return null;
    const nm = (i: 0 | 1) => w.players.get(f.p[i])?.short ?? "?";
    return { t: "h2h", title: `${nm(0)} v ${nm(1)}`, sub: `Last ${f.h2h.n} meetings`, names: [nm(0), nm(1)], wins: [f.h2h.w[0], 0, f.h2h.w[1]],
      rows: f.h2h.r.map(([t, , , , , s1, s2]) => ({ date: new Date(t * 1000).toISOString(), a: nm(0), b: nm(1), sa: s1, sb: s2 })) };
  }
  return null;
}

/* ------------------------------------------------------------ answer */

const EXAMPLES = [
  "Build me a 4 leg multi",
  "100% legs tonight",
  "Best NHL bets",
  "Same game multi for the next soccer game",
  "Is Jokic over 25.5 pts sus?",
  "Best bets across NBA and NFL at $10",
];

function followUp(text: string, ctx: Context, fresh: Parsed): Parsed | null {
  const t = norm(text);
  const last = ctx.last;
  if (!last || last.intent !== "multi") return null;
  // A message that names something new is a new request, not a tweak.
  if (fresh.sports.length || fresh.players.length || fresh.teams.length || fresh.comps.length || fresh.legs != null || fresh.odds != null) return null;
  const q: Parsed = { ...last, raw: text };
  if (/\b(safer|safe|less risk|lower risk|tighter)\b/.test(t)) return { ...q, mode: "safe", odds: q.odds ? Math.max(1.5, q.odds / 2) : null };
  if (/\b(bigger|longer|riskier|more odds|higher odds|juice|spice)\b/.test(t)) return { ...q, mode: q.mode === "safe" ? null : "longshot", odds: q.odds ? q.odds * 2 : null, legs: (q.legs ?? ctx.legs?.length ?? 3) + (q.odds ? 0 : 1) };
  if (/\b(add|one more|another leg|extra leg|plus one)\b/.test(t)) return { ...q, legs: (ctx.legs?.length ?? q.legs ?? 3) + 1, odds: null };
  if (/\b(remove|drop|less legs|fewer legs|one less|minus one)\b/.test(t)) return { ...q, legs: Math.max(2, (ctx.legs?.length ?? q.legs ?? 3) - 1), odds: null };
  if (/\b(another|different|again|reroll|re roll|shuffle|new one|something else|other)\b/.test(t)) return { ...q };
  if (/\b(same game|sgm)\b/.test(t)) return { ...q, sgm: true };
  return null;
}

export async function answer(text: string, ctx: Context): Promise<{ reply: Reply; ctx: Context }> {
  const pool = await getPool();
  const fresh = parse(text, pool);
  const fu = followUp(text, ctx, fresh);
  const q = fu ?? fresh;
  const chips: string[] = [];
  const blocks: Block[] = [];
  const say = (t: string) => blocks.push({ t: "text", text: t });
  const done = (c: Context = {}) => ({ reply: { blocks, chips }, ctx: { ...c, last: q } });

  // "Build a multi from these": the legs just shown become the slip.
  const t0 = norm(text);
  if (ctx.legs && ctx.legs.length > 1 && /\b(these|those|them|that list)\b/.test(t0) && /multi|slip|parlay|combine|build|acca|sgm|combo/.test(t0)) {
    const n = Math.min(q.legs ?? 4, ctx.legs.length);
    const picked: Leg[] = [];
    for (const l of ctx.legs) {
      if (picked.length >= n) break;
      if (picked.some((x) => x.kind === "prop" && x.sport === l.sport && x.whoId === l.whoId)) continue;
      picked.push(l);
    }
    const legs = picked.sort((a, b) => a.startMs - b.startMs);
    say(`Those ${legs.length} as one slip.`);
    blocks.push({ t: "slip", title: `${legs.length}-leg multi · ${sportsOf(legs)}`, legs, sgm: new Set(legs.map((l) => l.game)).size === 1 });
    chips.push("Make it safer", "Add a leg", "Different legs");
    return { reply: { blocks, chips }, ctx: { legs, last: { ...q, intent: "multi" as const, legs: legs.length } } };
  }

  if (q.uncovered.length && !q.sports.length) {
    const nice: Record<string, string> = { racing: "Racing", afl: "AFL", mlb: "MLB", tennis: "Tennis", cricket: "Cricket" };
    const names = q.uncovered.map((u) => nice[u] ?? u).join(" and ");
    say(`${names} ${q.uncovered.length > 1 ? "aren't" : "isn't"} something I can price yet.${q.uncovered.includes("racing") ? " The Racing tab has the full form guide." : ""} I cover NBA, EuroLeague, NFL, NHL, soccer and darts.`);
    chips.push("Best bets today", "Build me a 3 leg multi");
    return done();
  }
  if (!pool.legs.length) {
    say(`I can't see any bets right now.${pool.failed.length ? ` Couldn't load ${pool.failed.map((f) => sportName(f.sport)).join(", ")}.` : ""} Try again in a minute.`);
    return done();
  }

  switch (q.intent) {
    case "hello":
    case "help": {
      const n = pool.legs.length;
      const sp = [...new Set(pool.legs.map((l) => sportName(l.sport)))];
      say(`${q.intent === "hello" ? "G'day. " : ""}I'm RTS. I've got **${n.toLocaleString()}** bets across ${sp.join(", ")} graded and ready. Ask me in plain words, typos are fine. I can build multis (across sports or same game), find legs that have hit every time lately, grade a bet you're eyeing, show hit rates and charts, and dig up matchup history.`);
      chips.push(...EXAMPLES);
      return done();
    }
    case "thanks":
      say("Any time. Bet responsibly.");
      chips.push("Build me another multi", "Best bets today");
      return done();

    case "multi": {
      const avoid = fu && /another|different|again|reroll|shuffle|new one|something else|other/.test(norm(text)) ? new Set(ctx.legs?.map((l) => l.id) ?? []) : new Set<string>();
      const { legs, why } = buildMulti(pool, q, avoid);
      if (!legs.length) { say(why ?? "Couldn't build that one."); chips.push("Build me a 3 leg multi", "Best bets today"); return done(); }
      const c = combo(legs);
      const sgm = q.sgm || new Set(legs.map((l) => l.game)).size === 1;
      const title = `${legs.length}-leg ${sgm ? "same game multi" : "multi"} · ${sportsOf(legs)}`;
      const odds = c.book ?? c.fair;
      const target = q.odds ? ` You asked for about ${q.odds.toFixed(2)}; this pays ${odds.toFixed(2)}${c.book ? "" : " at fair odds"}.` : "";
      say(`Here's a ${legs.length}-leg ${sgm ? "SGM" : "multi"}${q.mode === "safe" ? " built for safety" : q.mode === "value" ? " built on value" : q.mode === "longshot" ? " with some juice" : ""}. Each leg is the strongest I could find on model chance, recent hit rate and matchup, with no two legs on the same player.${target}`);
      blocks.push({ t: "slip", title, legs, sgm, note: sgm ? "Same-game legs are linked, so the real chance can differ from the multiplied one." : undefined });
      chips.push("Make it safer", "Bigger odds", "Add a leg", "Different legs");
      if (!sgm) chips.push("Same game multi");
      return done({ legs });
    }

    case "perfect": {
      const base = filtered(pool, q).filter((l) => l.kind === "prop" && l.recent.length >= 5);
      const minN = 8;
      let perfect = base.filter((l) => { const [h, n] = hitsIn(l, 10); return n >= minN && h === n && l.p >= 0.55; });
      let relaxed = false;
      if (perfect.length < 3) { perfect = base.filter((l) => { const [h, n] = hitsIn(l, 10); return n >= minN && h >= n - 1 && l.p >= 0.55; }); relaxed = true; }
      // The meaningful ones: not a near-certain alt line, ranked by streak then model chance.
      const list = bestPerPlayer(perfect.filter((l) => (l.price ?? l.fair) >= 1.15), "safe")
        .sort((a, b) => streakOf(b) - streakOf(a) || b.p - a.p).slice(0, 10);
      if (!list.length) { say("Nothing has hit every time lately in what you asked about."); chips.push("Best bets today"); return done(); }
      say(relaxed ? "Nothing has a perfect last 10 there, so these have hit 9 of their last 10 (or better). Ordered by current streak." : `These have landed in **every one** of their last ${minN}+ games, ordered by current streak. A perfect run isn't a guarantee: check the model chance on each.`);
      blocks.push({ t: "legs", title: relaxed ? "9/10 or better" : "100% legs", legs: list, perfect: true });
      chips.push("Build a multi from these", "Safest 3 leg multi", "Best bets today");
      return done({ legs: list });
    }

    case "grade": {
      const pl = q.players[0];
      const mine = pool.legs.filter((l) => l.kind === "prop" && l.sport === pl.sport && l.whoId === pl.id);
      if (!mine.length) { say(`${pl.name} has no bet I can see for the next game.`); return done(); }
      const match = q.stats.length ? mine.filter((l) => legMatchesStats(l, q.stats)) : mine;
      if (!match.length) {
        const have = [...new Set(mine.map((l) => l.statLabel))];
        say(`I don't have that market for ${pl.name}. I do have: ${have.join(", ")}.`);
        chips.push(...have.slice(0, 4).map((h) => `${surname(pl.name)} ${h.toLowerCase()}`));
        return done();
      }
      let leg: Leg;
      if (q.line != null) {
        const side = q.side ?? "over";
        leg = match.find((l) => l.line === q.line && l.side === side) ?? atLine(match.slice().sort((a, b) => Math.abs((a.line ?? 0) - q.line!) - Math.abs((b.line ?? 0) - q.line!))[0], q.line, side);
      } else {
        leg = bestPerPlayer(q.side ? match.filter((l) => l.side === q.side || l.side === "yes") : match, null)[0] ?? match[0];
      }
      const a = assess(leg);
      say(`**${leg.who} ${leg.label}**: ${a.verdict.toLowerCase()} (${a.grade}). ${a.score >= 65 ? "The numbers back it." : a.score >= 52 ? "It's close to a coin flip." : "I'd be wary: the numbers lean the other way."}`);
      blocks.push({ t: "bet", leg });
      const other = leg.side === "under" ? "over" : "under";
      chips.push(`${surname(leg.who)} history v ${leg.opp}`, `Multi with ${surname(leg.who)}`);
      if (leg.line != null) chips.push(`${surname(leg.who)} ${other} ${leg.line} ${conceptLabel(q.stats[0] ?? "")}`.replace(/\s+$/, ""));
      return done({ legs: [leg] });
    }

    case "history": {
      if (!q.players.length && q.teams.length) {
        const b = await teamH2H(pool, q);
        if (!b) { say("I don't have head-to-head history for that one."); return done(); }
        say("Recent meetings, newest first.");
        blocks.push(b);
        chips.push(`Best bets ${q.teams[0].abbr} game`, "Same game multi");
        return done();
      }
      const pl = q.players[0];
      const mine = pool.legs.filter((l) => l.kind === "prop" && l.sport === pl.sport && l.whoId === pl.id);
      const MAIN = ["pts", "points", "pyd", "recyd", "ryd", "goals", "shots", "sog", "saves", "180"];
      const main = MAIN.map((k) => mine.filter((l) => l.stat === k)).find((x) => x.length);
      const match = q.stats.length ? mine.filter((l) => legMatchesStats(l, q.stats)) : main ?? mine;
      // The main line, over side: the cleanest read of what he usually does against them.
      const overs = match.filter((l) => l.side !== "under");
      const base = (overs.length ? overs : match).slice().sort((a, b) => Math.abs(a.p - 0.5) - Math.abs(b.p - 0.5))[0] ?? bestPerPlayer(mine, null)[0];
      if (!base) { say(`${pl.name} has no bet I can see for the next game, so I can't line up a history.`); return done(); }
      const leg = q.line != null ? atLine(base, q.line, q.side ?? "over") : base;
      const vs = q.teams.find((t) => t.sport === leg.sport);
      const oppKey = vs ? { id: vs.id, abbr: vs.abbr, name: vs.name } : { abbr: leg.opp, name: leg.oppName };
      const rows = await historyRows(leg, oppKey);
      if (!rows.length) { say(`No games between ${pl.name} and ${vs?.name ?? leg.oppName} in the data.`); blocks.push({ t: "bet", leg }); return done({ legs: [leg] }); }
      const hits = rows.filter((r) => r.hit).length;
      const avg = rows.reduce((s, r) => s + r.value, 0) / rows.length;
      const grade = gradeOf(Math.round((0.6 * ((hits + 1) / (rows.length + 2)) + 0.4 * leg.p) * 100));
      say(`**${pl.name} v ${vs?.abbr && vs.sport !== "soccer" ? vs.abbr : vs?.name ?? leg.opp}**: ${hits} of ${rows.length} ${leg.line != null ? `${leg.side === "under" ? "under" : "over"} ${leg.line}` : "landed"}, averaging ${f1(avg)} ${leg.statLabel.toLowerCase()}. Matchup grade **${grade}**.`);
      blocks.push({ t: "history", title: `${leg.statLabel} v ${vs?.abbr ?? leg.opp}`, sub: leg.label, rows: rows.slice(0, 12), line: leg.line, side: leg.side, leg });
      chips.push(`Grade ${surname(pl.name)} ${leg.label.toLowerCase()}`, `Multi with ${surname(pl.name)}`);
      return done({ legs: [leg] });
    }

    case "player":
    case "avg": {
      const pl = q.players[0];
      const mine = pool.legs.filter((l) => l.kind === "prop" && l.sport === pl.sport && l.whoId === pl.id);
      if (!mine.length) { say(`${pl.name} (${sportName(pl.sport)}${pl.team ? `, ${pl.team}` : ""}) has no bet I can see for the next game.`); return done(); }
      const match = q.stats.length ? mine.filter((l) => legMatchesStats(l, q.stats)) : mine;
      const top = bestPerPlayer(match.length ? match : mine, null, 8);
      const lead = top[0];
      if (q.intent === "avg") {
        const xs = lead.recent;
        const av = (n: number) => { const s = xs.slice(-n); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0; };
        say(`**${pl.name}** ${lead.statLabel.toLowerCase()}: ${f1(av(5))} over his last 5, ${f1(av(10))} over 10${xs.length >= 15 ? `, ${f1(av(20))} over ${Math.min(20, xs.length)}` : ""}.${lead.proj != null ? ` Projected ${f1(lead.proj)} next game.` : ""}`);
      } else {
        say(`**${pl.name}** v ${lead.opp}, ${when(lead.startMs)}. His strongest look is **${lead.label}** (${assess(lead).grade}).`);
      }
      blocks.push({ t: "bet", leg: lead });
      if (top.length > 1 && q.intent === "player") blocks.push({ t: "legs", title: `More for ${surname(pl.name)}`, legs: top.slice(1, 6) });
      chips.push(`${surname(pl.name)} history v ${lead.opp}`, `Multi with ${surname(pl.name)}`, `Best bets ${lead.gameLabel}`);
      return done({ legs: top });
    }

    case "games": {
      const legs = filtered(pool, q);
      const games = new Map<string, { sport: SportId; label: string; start: number; n: number; comp?: string }>();
      for (const l of legs) {
        const k = `${l.sport}|${l.game}`;
        const g = games.get(k) ?? { sport: l.sport, label: l.gameLabel, start: l.startMs, n: 0, comp: l.comp };
        g.n++;
        games.set(k, g);
      }
      const rows = [...games.values()].sort((a, b) => a.start - b.start).slice(0, 30);
      if (!rows.length) { say("No games coming up in that window."); return done(); }
      say(`${rows.length}${games.size > rows.length ? "+" : ""} games coming up${q.sports.length ? ` in ${q.sports.map(sportName).join(" and ")}` : ""}.`);
      blocks.push({ t: "games", rows });
      chips.push("Best bets today", "Same game multi");
      return done();
    }

    case "best":
    default: {
      const nothing = q.intent === "unknown" && !q.sports.length && !q.teams.length && !q.stats.length && !q.comps.length && !q.mode;
      let legs = nothing ? [] : filtered(pool, q);
      if (nothing) {
        say("I didn't catch that. Ask me things like:");
        chips.push(...EXAMPLES);
        return done();
      }
      if (!legs.length) { say("Nothing matches that right now. Try a different sport, stat or day."); chips.push("Best bets today"); return done(); }
      legs = legs.filter((l) => l.p >= (q.mode === "longshot" ? 0.25 : 0.5) && (l.price ?? l.fair) >= 1.12 && (q.mode !== "value" || (l.ev ?? -1) > 0.01));
      const top = bestPerPlayer(legs, q.mode, 1, 2);
      const show = (q.sports.length > 1 ? interleave(top, q.sports) : top).slice(0, 8);
      const scope = [q.teams.map((t) => t.abbr === t.name ? t.name : t.abbr).join(" v "), q.stats.length ? q.stats.map(conceptLabel).join(", ") : "", q.sports.length ? q.sports.map(sportName).join(" + ") : sportsOf(show)].filter(Boolean).join(" · ");
      say(`${q.mode === "value" ? "Biggest edges on the model" : q.mode === "safe" ? "The safest looks" : "Top bets"}${scope ? ` · ${scope}` : ""}. Ranked on model chance, recent hit rate, matchup${q.mode === "value" ? " and price" : ""}.`);
      blocks.push({ t: "legs", title: q.mode === "value" ? "Best value" : q.mode === "safe" ? "Safest" : "Best bets", legs: show });
      if (show[0]) blocks.push({ t: "bet", leg: show[0], note: "Top pick in detail" });
      chips.push("Build a multi from these", "100% legs", q.mode === "value" ? "Safest bets" : "Best value bets");
      return done({ legs: show });
    }
  }
}
