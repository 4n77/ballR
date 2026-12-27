import { pickable, type SportId } from "@/data/types";
import { getAdapter } from "@/data/adapters";
import { SPORTS } from "@/data/sports";
import { hasStarted } from "@/lib/schedule";
import { nhlWorld, type NhlWorld } from "@/data/nhl/world";
import { NHL_STATS, history as nhlHistory, nhlModel, nhlProps } from "@/data/nhl/model";
import { dvpTable as nhlDvp, posKey } from "@/data/nhl/analysis";
import { soccerWorld, type SoccerWorld } from "@/data/soccer/world";
import { PLAYER_STATS, shortBook } from "@/data/soccer/markets";
import { modelFor, propsFor } from "@/features/soccer/common";
import { dartsWorld } from "@/data/darts/world";
import { D_STATS, dartsModel, dartsProps } from "@/data/darts/model";

/**
 * Every bet the assistant can talk about, from every live sport, in one shape.
 * Player props carry their recent results so hit rates and charts work the same everywhere;
 * game markets (results, totals) carry the model's chance and the best book price.
 */
export interface Leg {
  id: string;
  sport: SportId;
  game: string;
  gameLabel: string;
  startMs: number;
  kind: "prop" | "game";
  /** Player for props, the market title for game bets. */
  who: string;
  whoId: string;
  team: string;
  opp: string;
  teamName: string;
  oppName: string;
  /** Competition name where a sport has several (soccer leagues, darts events). */
  comp?: string;
  pos?: string;
  stat: string;
  statLabel: string;
  side: "over" | "under" | "yes" | "pick";
  line: number | null;
  /** "Over 24.5 Points", "Arsenal to win". */
  label: string;
  /** Model chance it lands, 0 to 1. */
  p: number;
  fair: number;
  price?: number;
  book?: string;
  /** Model chance times the book price, minus one. */
  ev?: number;
  proj?: number;
  /** Spread of results (adapter props) or the chance of each count (NHL, soccer), to price any other line. */
  sd?: number;
  pmf?: number[];
  /** Newest last. */
  recent: number[];
  recentOpp: string[];
  /** Season hit count at this line where known. */
  szn?: [number, number];
  /** Hit rate against tonight's opponent. */
  h2h?: { n: number; hits: number };
  /** 1 = toughest defence for this stat. */
  oppRank?: { rank: number; n: number };
  /** History of the outcome for game markets: how often it landed this season. */
  hist?: { p: number; n: number };
  href: string;
}

export interface Pool {
  legs: Leg[];
  builtAt: number;
  /** Sports that loaded, and the ones that failed with why. */
  ok: SportId[];
  failed: { sport: SportId; why: string }[];
  /** Every player name we know, for fuzzy lookup, even ones with no bet today. */
  names: { name: string; sport: SportId; id: string; team: string; href: string }[];
  /** Team names and abbreviations by sport. */
  teams: { name: string; abbr: string; sport: SportId; id: string }[];
  comps: { name: string; sport: SportId }[];
}

const HOURS_AHEAD = 7 * 24 * 3600e3;
const sportName = (s: SportId) => SPORTS.find((x) => x.id === s)?.short ?? s;
const hitOf = (side: Leg["side"], v: number, line: number | null) => (line == null ? v > 0 : side === "under" ? v < line : v > line);

/** Fair decimal odds; capped so a near-certain leg doesn't read as 1.00. */
const fairOf = (p: number) => (p > 0.001 ? Math.max(1.01, 1 / p) : 999);

/** Game-market labels name the sides: "{1}", "Home" and "Away" become names, and a bare "Over 2.5" gets its market. */
function sideLabel(title: string, label: string, home: string, away: string) {
  const l = label.replace(/\{(1|H)\}/g, home).replace(/\{(2|A)\}/g, away).replace(/\bHome\b/g, home).replace(/\bAway\b/g, away);
  if (l.includes(home) || l.includes(away)) return /winner|win|result|moneyline|1x2/i.test(title) && !/ or |draw|-|\+/i.test(l) ? `${l} to win` : `${title}: ${l}`;
  return `${title}: ${l}`;
}

function upcoming(startMs: number, now: number) {
  return !hasStarted(startMs, now) && startMs < now + HOURS_AHEAD;
}

/* ------------------------------------------------------------ basketball and NFL (shared adapter) */

async function adapterLegs(sport: SportId, pool: Pool, now: number) {
  const a = getAdapter(sport);
  const slate = await a.getSlate();
  const nTeams = Object.keys(slate.teams).length || 30;
  for (const t of Object.values(slate.teams)) pool.teams.push({ name: t.name, abbr: t.abbr, sport, id: t.id });
  for (const p of Object.values(slate.players)) {
    pool.names.push({ name: p.name, sport, id: p.id, team: slate.teams[p.teamId]?.abbr ?? "", href: `/${sport}/player/${p.slug}` });
  }
  const games = new Map(slate.games.map((g) => [g.id, g]));
  for (const pr of slate.props) {
    const g = games.get(pr.gameId);
    if (!g) continue;
    const start = Date.parse(g.startsAt);
    if (!upcoming(start, now)) continue;
    const pl = slate.players[pr.playerId];
    const m = a.markets.find((x) => x.id === pr.marketId);
    // Lines below a market's floor (under 0.5 assists for a bench player) aren't real bets.
    if (!pl || !m || (m.kind !== "yesno" && !pickable(m, pr.line)) || pr.recent.length < 5) continue;
    const teamId = pl.teamId;
    const oppId = g.homeId === teamId ? g.awayId : g.homeId;
    const team = slate.teams[teamId], opp = slate.teams[oppId];
    const sides: Leg["side"][] = m.kind === "yesno" ? ["yes"] : ["over", "under"];
    for (const side of sides) {
      const p = side === "under" ? 1 - pr.pOver : pr.pOver;
      if (!(p > 0.02 && p < 0.995)) continue;
      const line = m.kind === "yesno" ? null : pr.line;
      const recent = pr.recent.map((r) => r.value);
      // Only real bookmakers' prices: the site's own model line isn't a price anyone offers.
      const bookPrice = pr.prices.find((b) => b.line === pr.line && !/model|fair/i.test(b.book));
      const price = bookPrice ? (side === "under" ? bookPrice.under : bookPrice.over) : undefined;
      const sznRate = side === "under" ? 1 - pr.rates.szn : pr.rates.szn;
      pool.legs.push({
        id: `${sport}:${pr.id}:${side}`, sport, game: g.id, gameLabel: `${slate.teams[g.awayId]?.abbr ?? "?"} @ ${slate.teams[g.homeId]?.abbr ?? "?"}`, startMs: start,
        kind: "prop", who: pl.name, whoId: pl.id, team: team?.abbr ?? "", opp: opp?.abbr ?? "", teamName: team?.name ?? "", oppName: opp?.name ?? "",
        pos: pl.position, stat: m.id, statLabel: m.label, side, line,
        label: m.kind === "yesno" ? m.label : `${side === "over" ? "Over" : "Under"} ${pr.line} ${m.short}`,
        p, fair: fairOf(p), price: price && price > 1 ? price : undefined, book: price ? bookPrice?.book : undefined,
        ev: price && price > 1 ? p * price - 1 : undefined,
        proj: pr.projection, sd: pr.sd, recent, recentOpp: pr.recent.map((r) => r.opp),
        szn: pr.games ? [Math.round(sznRate * pr.games), pr.games] : undefined,
        h2h: pr.h2h.n ? { n: pr.h2h.n, hits: Math.round((side === "under" ? 1 - pr.h2h.rate : pr.h2h.rate) * pr.h2h.n) } : undefined,
        oppRank: pr.oppRank ? { rank: pr.oppRank, n: nTeams } : undefined,
        href: `/${sport}/player/${pl.slug}?market=${m.id}${line != null ? `&line=${line}` : ""}`,
      });
    }
  }
}

/* ------------------------------------------------------------ NHL */

async function nhlLegs(pool: Pool, now: number) {
  const w: NhlWorld = await nhlWorld();
  for (const t of w.teams.values()) pool.teams.push({ name: t.name, abbr: t.abbr, sport: "nhl", id: String(t.id) });
  for (const p of w.players.values()) pool.names.push({ name: p.name, sport: "nhl", id: String(p.id), team: w.teams.get(p.team)?.abbr ?? "", href: `/nhl/player/${p.id}` });
  const ranks = new Map<string, Map<number, number>>();
  const rankOf = (pos: string, stat: string, team: number) => {
    const k = `${pos}|${stat}`;
    if (!ranks.has(k)) {
      const rows = nhlDvp(w, posKey(pos), null, true).filter((r) => r.stats[stat]);
      ranks.set(k, new Map(rows.map((r) => [r.team, r.stats[stat].rank])));
    }
    return ranks.get(k)!.get(team);
  };
  const ab = (id: number) => w.teams.get(id)?.abbr ?? "?";
  for (const f of w.fixtures) {
    const start = f.t * 1000;
    if (!upcoming(start, now)) continue;
    const m = nhlModel(w, f);
    const gameLabel = `${ab(f.a)} @ ${ab(f.h)}`;
    for (const pr of start < now + 48 * 3600e3 ? nhlProps(w, f, m) : []) {
      const def = NHL_STATS.find((d) => d.key === pr.stat);
      const pl = w.players.get(pr.player);
      if (!def || !pl || pr.stat === "toi") continue;
      const opp = pr.team === f.h ? f.a : f.h;
      const recent = pr.recent.slice().reverse();
      const vsOpp = def.goalie
        ? (w.goalieGames.get(pr.player) ?? []).filter((x) => x.opp === opp && x.started).map((x) => (pr.stat === "saves" ? x.saves : x.ga))
        : (w.skates.get(pr.player) ?? []).filter((x) => x.opp === opp).map((x) => x[pr.stat as "goals"] as number);
      const pos = posKey(pl.pos);
      const rk = def.goalie ? undefined : rankOf(pl.pos, pr.stat, opp);
      // Main lines only: the ones a book would hang, where the over is between 25% and 80%.
      for (const ln of pr.lines.filter((x) => def.yes || (x.p >= 0.25 && x.p <= 0.8))) {
        for (const side of (def.yes ? ["yes"] : ["over", "under"]) as Leg["side"][]) {
          const p = side === "under" ? 1 - ln.p : ln.p;
          if (!(p > 0.04 && p < 0.99)) continue;
          const line = def.yes ? null : ln.line;
          pool.legs.push({
            id: `nhl:${f.id}:${pr.player}:${pr.stat}:${ln.line}:${side}`, sport: "nhl", game: String(f.id), gameLabel, startMs: start,
            kind: "prop", who: pl.name, whoId: String(pl.id), team: ab(pr.team), opp: ab(opp), teamName: w.teams.get(pr.team)?.name ?? "", oppName: w.teams.get(opp)?.name ?? "",
            pos, stat: pr.stat, statLabel: def.label, side, line,
            label: def.yes ? def.label : `${side === "over" ? "Over" : "Under"} ${ln.line} ${def.short}`,
            p, fair: fairOf(p), proj: pr.mean, pmf: pr.pmf, recent, recentOpp: [],
            h2h: vsOpp.length ? { n: vsOpp.length, hits: vsOpp.filter((v) => hitOf(side, v, line)).length } : undefined,
            oppRank: rk ? { rank: rk, n: w.teams.size } : undefined,
            href: `/nhl/player/${pl.id}?stat=${pr.stat}&line=${ln.line}`,
          });
        }
      }
    }
    for (const mk of m.markets) {
      if (!["Result", "Goals"].includes(mk.group)) continue;
      for (const o of mk.outcomes) {
        if (!o.book || !(o.p > 0.05 && o.p < 0.97)) continue;
        const h = nhlHistory(w, f, o);
        pool.legs.push({
          id: `nhl:${f.id}:${mk.id}:${o.key}`, sport: "nhl", game: String(f.id), gameLabel, startMs: start, kind: "game",
          who: mk.title, whoId: mk.id, team: ab(f.h), opp: ab(f.a), teamName: w.teams.get(f.h)?.name ?? "", oppName: w.teams.get(f.a)?.name ?? "",
          stat: mk.id, statLabel: mk.title, side: "pick", line: o.line ?? null, label: sideLabel(mk.title, o.label, ab(f.h), ab(f.a)),
          p: o.p, fair: fairOf(o.p), price: o.book.best, book: shortBook(o.book.by), ev: o.p * o.book.median - 1,
          recent: [], recentOpp: [], hist: h ?? undefined, href: `/nhl/match/${f.id}`,
        });
      }
    }
  }
}

/* ------------------------------------------------------------ soccer */

async function soccerLegs(pool: Pool, now: number) {
  const w: SoccerWorld = await soccerWorld();
  for (const t of w.teams.values()) pool.teams.push({ name: t.name, abbr: t.name, sport: "soccer", id: String(t.id) });
  for (const l of w.leagues) pool.comps.push({ name: l.name, sport: "soccer" });
  for (const p of w.players.values()) if (p.team != null) pool.names.push({ name: p.name, sport: "soccer", id: String(p.id), team: w.teams.get(p.team)?.name ?? "", href: `/soccer/player/${p.id}` });
  const nm = (id: number) => w.teams.get(id)?.name ?? "?";
  // Soccer has many fixtures: player props for the next two days, match markets for the week.
  for (const f of w.fixtures) {
    const start = f.t * 1000;
    if (!upcoming(start, now) || f.live) continue;
    const comp = w.league.get(f.l)?.name;
    const gameLabel = `${nm(f.h)} v ${nm(f.a)}`;
    const model = modelFor(w, f);
    for (const mk of model.markets) {
      if (!["Result", "Goals", "Corners", "Cards"].includes(mk.group)) continue;
      for (const o of mk.outcomes) {
        if (!o.book || !(o.p > 0.05 && o.p < 0.97)) continue;
        pool.legs.push({
          id: `soccer:${f.id}:${mk.id}:${o.key}`, sport: "soccer", game: String(f.id), gameLabel, startMs: start, kind: "game", comp,
          who: mk.title, whoId: mk.id, team: nm(f.h), opp: nm(f.a), teamName: nm(f.h), oppName: nm(f.a),
          stat: mk.id, statLabel: mk.title, side: "pick", line: o.line ?? null, label: sideLabel(mk.title, o.label, nm(f.h), nm(f.a)),
          p: o.p, fair: fairOf(o.p), price: o.book.best, book: shortBook(o.book.by), ev: o.p * o.book.median - 1,
          recent: [], recentOpp: [], href: `/soccer/match/${f.id}`,
        });
      }
    }
    if (start > now + 48 * 3600e3) continue;
    for (const pr of propsFor(w, f)) {
      const def = PLAYER_STATS.find((s) => s.key === pr.stat);
      const pl = w.players.get(pr.player);
      if (!def || !pl || pr.expMin < 30) continue;
      const opp = pr.team === f.h ? f.a : f.h;
      const recent = pr.recent.map((r) => r.value).reverse();
      const recentOpp = pr.recent.map((r) => nm(r.opp)).reverse();
      const vsOpp = (w.apps.get(pr.player) ?? []).filter((x) => x.opp === opp).map((x) => (pr.stat === "ga" ? x.stats.goals + x.stats.assists : x.stats[pr.stat]));
      for (const ln of pr.lines.filter((x) => x.p >= 0.2 && x.p <= 0.85)) {
        const yes = ln.line === 0.5 && ["goals", "assists", "ga", "yellow"].includes(pr.stat);
        for (const side of (yes ? ["yes"] : ["over", "under"]) as Leg["side"][]) {
          const p = side === "under" ? 1 - ln.p : ln.p;
          if (!(p > 0.05 && p < 0.99)) continue;
          pool.legs.push({
            id: `soccer:${f.id}:${pr.player}:${pr.stat}:${ln.line}:${side}`, sport: "soccer", game: String(f.id), gameLabel, startMs: start, kind: "prop", comp,
            who: pl.name, whoId: String(pl.id), team: nm(pr.team), opp: nm(opp), teamName: nm(pr.team), oppName: nm(opp), pos: pl.pos,
            stat: pr.stat, statLabel: def.label, side, line: ln.line,
            label: yes ? `${def.label === "Yellow card" ? "Carded" : `To ${def.label === "Goals" ? "score" : def.label === "Assists" ? "assist" : "score or assist"}`}` : `${side === "over" ? "Over" : "Under"} ${ln.line} ${def.short}`,
            p, fair: fairOf(p), proj: pr.mean, pmf: pr.pmf, recent, recentOpp,
            h2h: vsOpp.length ? { n: vsOpp.length, hits: vsOpp.filter((v) => hitOf(side === "yes" ? "over" : side, v, ln.line)).length } : undefined,
            href: `/soccer/player/${pl.id}?stat=${pr.stat}&line=${ln.line}&f=${f.id}`,
          });
        }
      }
    }
  }
}

/* ------------------------------------------------------------ darts */

async function dartsLegs(pool: Pool, now: number) {
  const w = await dartsWorld();
  for (const p of w.players.values()) pool.names.push({ name: p.n, sport: "darts", id: String(p.id), team: "", href: `/darts/player/${p.id}` });
  for (const [name] of w.tours.values()) pool.comps.push({ name, sport: "darts" });
  for (const f of w.fixtures) {
    const start = f.t * 1000;
    if (f.st !== "scheduled" || !upcoming(start, now)) continue;
    const [a, b] = f.p.map((id) => w.players.get(id));
    if (!a || !b) continue;
    const comp = f.tr != null ? w.tours.get(f.tr)?.[0] : undefined;
    const m = dartsModel(w, f);
    const gameLabel = `${a.short} v ${b.short}`;
    for (const mk of m.markets) {
      if (mk.group !== "Result") continue;
      for (const o of mk.outcomes) {
        if (!(o.p > 0.05 && o.p < 0.97)) continue;
        pool.legs.push({
          id: `darts:${f.id}:${mk.id}:${o.key}`, sport: "darts", game: String(f.id), gameLabel, startMs: start, kind: "game", comp,
          who: mk.title, whoId: mk.id, team: a.short, opp: b.short, teamName: a.n, oppName: b.n,
          stat: mk.id, statLabel: mk.title, side: "pick", line: o.line ?? null, label: sideLabel(mk.title, o.label, a.n, b.n),
          p: o.p, fair: fairOf(o.p), price: o.book?.best, book: o.book ? shortBook(o.book.by) : undefined, ev: o.book ? o.p * o.book.median - 1 : undefined,
          recent: [], recentOpp: [], href: `/darts/match/${f.id}`,
        });
      }
    }
    for (const pr of dartsProps(w, m)) {
      const def = D_STATS.find((s) => s.id === pr.stat);
      const me = w.players.get(pr.player), them = w.players.get(pr.opp);
      if (!def || !me || !them || pr.vals.length < 3) continue;
      for (const side of ["over", "under"] as const) {
        const p = side === "under" ? 1 - pr.pOver : pr.pOver;
        if (!(p > 0.05 && p < 0.97)) continue;
        const recent = pr.vals.slice(0, 20).reverse();
        pool.legs.push({
          id: `darts:${f.id}:${pr.player}:${pr.stat}:${side}`, sport: "darts", game: String(f.id), gameLabel, startMs: start, kind: "prop", comp,
          who: me.n, whoId: String(me.id), team: me.short, opp: them.short, teamName: me.n, oppName: them.n,
          stat: pr.stat, statLabel: def.label, side, line: pr.line, label: `${side === "over" ? "Over" : "Under"} ${pr.line} ${def.short}`,
          p, fair: fairOf(p), proj: pr.projection, recent, recentOpp: [],
          href: `/darts/player/${me.id}`,
        });
      }
    }
  }
}

/* ------------------------------------------------------------ the pool */

let cache: { at: number; p: Promise<Pool> } | null = null;
const TTL = 5 * 60e3;

/** Loads every live sport at once; a sport that fails is left out and named. */
export function getPool(): Promise<Pool> {
  const now = Date.now();
  if (cache && now - cache.at < TTL) return cache.p;
  const p = (async () => {
    const pool: Pool = { legs: [], builtAt: now, ok: [], failed: [], names: [], teams: [], comps: [] };
    const live = SPORTS.filter((s) => s.status === "live").map((s) => s.id);
    const jobs: [SportId, () => Promise<void>][] = [];
    for (const s of ["nba", "euroleague", "wnba", "nfl"] as SportId[]) if (live.includes(s)) jobs.push([s, () => adapterLegs(s, pool, now)]);
    if (live.includes("nhl")) jobs.push(["nhl", () => nhlLegs(pool, now)]);
    if (live.includes("soccer")) jobs.push(["soccer", () => soccerLegs(pool, now)]);
    if (live.includes("darts")) jobs.push(["darts", () => dartsLegs(pool, now)]);
    await Promise.all(jobs.map(async ([s, run]) => {
      try { await run(); pool.ok.push(s); } catch (e) { pool.failed.push({ sport: s, why: e instanceof Error ? e.message : String(e) }); }
    }));
    return pool;
  })();
  cache = { at: now, p };
  p.catch(() => { cache = null; });
  return p;
}

export { sportName, fairOf };
