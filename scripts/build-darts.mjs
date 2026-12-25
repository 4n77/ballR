// Builds public/data/darts.json.
//
// Fixtures, live scores, per-match stats (average, checkout %, 180s, 140+, 100+, highest checkout),
// players with ELO, rankings, predictions, head to head and every bookmaker price come from the
// Bzzoiro Darts API, server-side with BZZ_API_KEY. The browser only loads the finished JSON.
//
//   BZZ_API_KEY=... node scripts/build-darts.mjs
//
// A finished match never changes, so its detail is cached in .cache/darts/ between runs. History is
// kept for everyone playing in the next week (and the last two days), up to their last 80 matches.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const KEY = process.env.BZZ_API_KEY;
const BZZ = "https://sports.bzzoiro.com/darts/api/v2";
const CACHE = ".cache/darts";
const DAY = 24 * 3600_000;
const PER_PLAYER = 80;
const BUDGET = Date.now() + 25 * 60_000;

let calls = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getUrl(url, headers, tries = 4) {
  for (let i = 0; ; i++) {
    calls++;
    let res;
    try { res = await fetch(url, { headers }); } catch (e) {
      if (i < tries) { await sleep(1500 * 2 ** i); continue; }
      throw e;
    }
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    if (i < tries && (res.status === 429 || res.status >= 500)) { await sleep(Number(res.headers.get("retry-after")) * 1000 || 1500 * 2 ** i); continue; }
    throw new Error(`${res.status} ${url.replace(/\?.*/, "")}`);
  }
}
const bzz = (path, params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  return getUrl(`${BZZ}${path}${qs.size ? `?${qs}` : ""}`, { Authorization: `Token ${KEY}` });
};
async function bzzAll(path, params = {}, max = Infinity) {
  const out = [];
  for (let offset = 0; out.length < max; offset += 200) {
    const page = await bzz(path, { ...params, limit: 200, offset });
    if (!page?.results) return out;
    out.push(...page.results);
    if (!page.next || !page.results.length) return out;
  }
  return out;
}
async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = await fn(items[idx], idx); } catch (e) { console.warn(String(e).slice(0, 140)); out[idx] = null; }
    }
  }));
  return out;
}
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const t = (iso) => Math.round(Date.parse(iso) / 1000);

/** One player's stats in a match: average, checkout %, 180s, 140+, 100+, highest checkout. */
const statRow = (s) => (s && s.average != null ? [r1(s.average), r1(s.checkout_pct), s["180s"] ?? 0, s["140_plus"] ?? 0, s["100_plus"] ?? 0, s.highest_checkout ?? 0] : null);

async function main() {
  if (!KEY) { console.log("No BZZ_API_KEY, nothing built"); return; }
  await mkdir(CACHE, { recursive: true });
  const cacheFile = `${CACHE}/details.json`;
  const cache = existsSync(cacheFile) ? JSON.parse(await readFile(cacheFile, "utf8")) : {};

  // Upcoming (next 7 days), live, and the last two days' results.
  const now = Date.now();
  const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);
  const [upcoming, live, recent, preds, players, ranks] = await Promise.all([
    bzzAll("/matches/", {}, 400),
    bzz("/matches/live/").then((x) => (Array.isArray(x) ? x : x?.results ?? [])),
    bzzAll("/matches/", { status: "finished", date_from: ymd(now - 2 * DAY), date_to: ymd(now + DAY) }, 400),
    bzzAll("/predictions/", {}, 600),
    bzzAll("/players/", {}, 2000),
    bzzAll("/rankings/", {}, 400),
  ]);
  const fixtures = new Map();
  for (const m of [...recent, ...upcoming, ...live]) fixtures.set(m.id, m);
  const pred = new Map(preds.map((p) => [p.match?.id, [p.prob_player1_wins, p.prob_player2_wins, p.confidence]]));
  console.log(`fixtures ${fixtures.size} (live ${live.length}), predictions ${preds.length}, players ${players.length}, rankings ${ranks.length}`);

  // Details (live legs, stats), odds and head to head for each fixture.
  const fx = [...fixtures.values()];
  const details = await pool(fx, 6, (m) => bzz(`/matches/${m.id}/`));
  const odds = await pool(fx, 6, (m) => (m.status === "finished" ? null : bzz(`/matches/${m.id}/odds/`)));
  const h2h = await pool(fx, 6, (m) => bzz(`/matches/${m.id}/h2h/`));

  // History for everyone in the fixtures.
  const pids = [...new Set(fx.flatMap((m) => [m.player1?.id, m.player2?.id]).filter(Boolean))];
  const lists = await pool(pids, 6, (id) => bzzAll("/matches/", { player: id, status: "finished" }, PER_PLAYER));
  const hist = new Map();
  lists.forEach((l) => (l ?? []).slice(0, PER_PLAYER).forEach((m) => hist.set(m.id, m)));
  const need = [...hist.keys()].filter((id) => !cache[id]);
  console.log(`history ${hist.size} matches for ${pids.length} players, ${need.length} new details`);
  await pool(need, 6, async (id) => {
    if (Date.now() > BUDGET) return;
    const d = await bzz(`/matches/${id}/`);
    if (d) cache[id] = { s1: statRow(d.stats?.player1), s2: statRow(d.stats?.player2), o: [d.odds_player1 ? r1(d.odds_player1 * 10) / 10 : null, d.odds_player2 ? r1(d.odds_player2 * 10) / 10 : null] };
  });
  await writeFile(cacheFile, JSON.stringify(cache));

  const tours = {};
  const tour = (tr) => { if (tr) tours[tr.id] = [tr.name, tr.category]; return tr?.id ?? null; };
  const matches = [...hist.values()].filter((m) => m.status === "finished").map((m) => {
    const c = cache[m.id] ?? {};
    return [m.id, t(m.match_date), tour(m.tournament), m.round_name || "", m.player1.id, m.player2.id, m.player1_sets ?? 0, m.player2_sets ?? 0,
      m.best_of_sets ?? null, m.best_of_legs ?? null, m.winner_id ?? null, c.o?.[0] ?? null, c.o?.[1] ?? null, c.s1 ?? null, c.s2 ?? null, m.first_to_throw_id ?? null];
  }).sort((a, b) => b[1] - a[1]);

  const out = {
    generatedAt: new Date().toISOString(),
    tours,
    players: {},
    fixtures: fx.map((m, i) => {
      const d = details[i] ?? m, o = odds[i], h = h2h[i];
      const books = (o?.bookmakers ?? []).filter((b) => b.odds_player1 && b.odds_player2)
        .map((b) => [b.bookmaker, b.odds_player1, b.odds_player2, b.movement_player1 ?? null, b.movement_player2 ?? null]);
      // Any market beyond the match winner, kept as offered: kind, family, line, period, and prices by book.
      const mk = (o?.markets ?? []).filter((x) => x.market_kind !== "WINNER" || x.market_period !== "FT").map((x) => ({
        k: x.market_kind, f: x.market_family, l: x.market_line, per: x.market_period, sel: x.selections,
        b: x.bookmakers.map((b) => [b.bookmaker, Object.fromEntries(Object.entries(b.prices).map(([s, v]) => [s, v.price]))]),
      }));
      return {
        id: m.id, t: t(m.match_date), tr: tour(m.tournament), rd: m.round_name || "", p: [m.player1.id, m.player2.id],
        bs: m.best_of_sets ?? null, bl: m.best_of_legs ?? null, ft: d.first_to_throw_id ?? null, st: d.status,
        sc: d.player1_sets != null ? [d.player1_sets, d.player2_sets] : null,
        lg: d.player1_legs != null ? [d.player1_legs, d.player2_legs] : null, cur: d.current_set ?? null,
        win: d.winner_id ?? null, pred: pred.get(m.id) ?? null, books, src: o?.source ?? "none", mk,
        stats: d.stats ? [statRow(d.stats.player1), statRow(d.stats.player2)] : null,
        h2h: h ? { n: h.total_matches, w: [h.player1_wins, h.player2_wins], avg: [r1(h.player1_avg), r1(h.player2_avg)],
          r: (h.recent_matches ?? []).map((x) => [x.id, t(x.date), x.tournament?.name ?? "", x.round_name || "", x.winner === "player1" ? 1 : 2, x.player1_sets, x.player2_sets]) } : null,
      };
    }).sort((a, b) => a.t - b.t),
    matches,
  };

  const rank = new Map(ranks.map((r) => [r.player.id, [r.position, r.prize_money_gbp ?? null]]));
  const seen = new Set([...pids, ...matches.flatMap((m) => [m[4], m[5]])]);
  for (const p of players) {
    if (!seen.has(p.id) && !rank.has(p.id)) continue;
    const rk = rank.get(p.id);
    out.players[p.id] = { n: p.name, s: p.short_name || "", cc: p.country_code || "", c: p.country_name || "", elo: r1(p.elo_overall), em: r1(p.elo_major), ep: r1(p.elo_protour),
      avg: r1(p.avg_average), co: r1(p.avg_checkout_pct), t180: r1(p.avg_180s), lw: r1(p.legs_won_pct), rk: rk?.[0] ?? null, pz: rk?.[1] ?? null };
  }
  // Anyone in a match but missing from the player list still needs a name.
  for (const m of [...fx, ...hist.values()]) for (const p of [m.player1, m.player2]) {
    if (p && !out.players[p.id]) out.players[p.id] = { n: p.name, s: p.short_name || "", cc: p.country_code || "", c: p.country_name || "", elo: r1(p.elo_overall), em: null, ep: null, avg: null, co: null, t180: null, lw: null, rk: rank.get(p.id)?.[0] ?? null, pz: null };
  }

  await mkdir("public/data", { recursive: true });
  await writeFile("public/data/darts.json", JSON.stringify(out));
  const withStats = matches.filter((m) => m[13]).length;
  console.log(`darts.json: ${out.fixtures.length} fixtures, ${matches.length} past matches (${withStats} with stats), ${Object.keys(out.players).length} players, ${calls} calls`);
}

main().catch((e) => { console.error(e); process.exit(1); });
