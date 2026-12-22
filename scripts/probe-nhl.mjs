// One-off probe: what the data sources return. Prints shapes only (never the key).
const KEY = process.env.BZZ_API_KEY;
const H = { Authorization: `Token ${KEY}` };
const UA = { "User-Agent": "Mozilla/5.0 ballR-probe" };
const cut = (x, n = 1800) => { const s = JSON.stringify(x) ?? "undefined"; return s.length > n ? s.slice(0, n) + "…" : s; };
async function j(url, headers = UA) {
  try { const r = await fetch(url, { headers }); const t = await r.text(); let b; try { b = JSON.parse(t); } catch { b = t.slice(0, 300); } return { s: r.status, b }; }
  catch (e) { return { s: "ERR " + e.message, b: null }; }
}
const log = (k, x, n) => console.log(`\n### ${k}\n${cut(x, n)}`);

// Football leagues
const fl = []; if (0) for (let o = 0; ; o += 200) { const r = await j(`https://sports.bzzoiro.com/api/v2/leagues/?limit=200&offset=${o}`, H); if (r.s !== 200) { log("football leagues status", r.s); break; } fl.push(...r.b.results); if (!r.b.next) break; }
console.log("\n### FOOTBALL LEAGUES", fl.length); for (const l of fl) console.log([l.id, l.name, l.country, l.active ?? l.is_active, l.type ?? "", l.tier ?? ""].join(" | "));
log("football league sample", fl[0]);
log("coverage", (await j("https://sports.bzzoiro.com/api/v2/coverage/")).b, 3000);

// Hockey
const HB = "https://sports.bzzoiro.com/hockey/api/v2";
const hl = await j(`${HB}/leagues/?limit=200&include_inactive=true`, H); log("hockey leagues " + hl.s, hl.b, 3000);
const nhl = hl.b?.results?.find((l) => /^NHL$/i.test(l.name));
if (nhl) {
  const d0 = new Date().toISOString().slice(0, 10), d1 = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  const ms = await j(`${HB}/matches/?league=${nhl.id}&date_from=${d0}&date_to=${d1}&limit=50`, H);
  console.log("\n### upcoming count", ms.b?.count); log("hockey matches upcoming " + ms.s, ms.b, 2500);
  const fin = await j(`${HB}/matches/?league=${nhl.id}&status=finished&limit=3`, H); log("hockey finished " + fin.s, fin.b, 2500);
  let id = ms.b?.results?.[0]?.id;
  for (const m of ms.b?.results ?? []) { const d = await j(`${HB}/matches/${m.id}/`, H); if (d.b?.odds_home) { id = m.id; break; } }
  if (id) {
    log("hockey match detail", (await j(`${HB}/matches/${id}/`, H)).b, 2500);
    const od = await j(`${HB}/matches/${id}/odds/`, H);
    log("hockey odds top", { ...od.b, bookmakers: od.b?.bookmakers?.slice(0, 2), markets: undefined }, 1500);
    console.log("\n### hockey odds markets");
    for (const m of od.b?.markets ?? []) console.log([m.market_kind, m.market_family, m.market_line, m.market_period, (m.selections || []).join("/"), m.bookmakers?.length].join(" | "));
    log("hockey odds market sample", od.b?.markets?.[0], 1500);
    log("hockey h2h", (await j(`${HB}/matches/${id}/h2h/`, H)).b, 2000);
  }
  if (fin.b?.results?.[0]) log("hockey finished detail", (await j(`${HB}/matches/${fin.b.results[0].id}/`, H)).b, 2000);
  log("hockey standings", (await j(`${HB}/standings/?league=${nhl.id}`, H)).b, 1500);
  const fo = await j(`${HB}/matches/${fin.b.results[0].id}/odds/`, H); console.log("\n### finished odds", fo.b?.source, fo.b?.bookmakers_count, (fo.b?.markets ?? []).length);
  const all = await j(`${HB}/matches/?league=${nhl.id}&status=finished&date_from=2026-10-01&limit=200`, H); console.log("\n### finished this season", all.b?.count);
  log("hockey predictions", (await j(`${HB}/predictions/?limit=2`, H)).b, 1500);
  log("hockey teams", (await j(`${HB}/teams/?search=rangers`, H)).b, 800);
}

// NHL public API
const N = "https://api-web.nhle.com/v1";
const sch = await j(`${N}/schedule/now`); log("nhl schedule " + sch.s, sch.b?.gameWeek?.[0]?.games?.[0], 2500);
const st = await j(`${N}/standings/now`); log("nhl standings " + st.s, st.b?.standings?.[0], 2000);
const cs = await j(`${N}/club-schedule-season/TOR/now`); const done = cs.b?.games?.filter((g) => g.gameState === "OFF" || g.gameState === "FINAL") ?? [];
console.log("\n### TOR games", cs.s, cs.b?.games?.length, "finished", done.length);
const gid = done.at(-1)?.id;
if (gid) {
  const bx = await j(`${N}/gamecenter/${gid}/boxscore`); log("boxscore keys " + bx.s, Object.keys(bx.b ?? {}));
  log("boxscore playerByGameStats.homeTeam forwards[0]", bx.b?.playerByGameStats?.homeTeam?.forwards?.[0]);
  log("boxscore defense[0]", bx.b?.playerByGameStats?.homeTeam?.defense?.[0]);
  log("boxscore goalies[0]", bx.b?.playerByGameStats?.homeTeam?.goalies?.[0]);
  log("boxscore homeTeam", bx.b?.homeTeam);
  const pbp = await j(`${N}/gamecenter/${gid}/play-by-play`); const plays = pbp.b?.plays ?? [];
  console.log("\n### pbp", pbp.s, plays.length, [...new Set(plays.map((p) => p.typeDescKey))].join(","));
  log("pbp shot", plays.find((p) => p.typeDescKey === "shot-on-goal"));
  log("pbp goal", plays.find((p) => p.typeDescKey === "goal"));
  log("pbp penalty", plays.find((p) => p.typeDescKey === "penalty"));
  log("pbp top keys", Object.keys(pbp.b ?? {}));
  log("pbp rosterSpots[0]", pbp.b?.rosterSpots?.[0]);
  const ls = await j(`${N}/gamecenter/${gid}/landing`); log("landing summary keys", Object.keys(ls.b?.summary ?? {}));
  log("landing scoring", ls.b?.summary?.scoring?.[0], 1500);
  const rs = await j(`${N}/gamecenter/${gid}/right-rail`); log("right-rail keys", Object.keys(rs.b ?? {})); log("teamGameStats", rs.b?.teamGameStats, 1500);
}
log("roster", (await j(`${N}/roster/TOR/current`)).b?.forwards?.[0]);
log("game-log", (await j(`${N}/player/8478483/game-log/now`)).b?.gameLog?.[0]);
log("nhl odds partners", (await j(`${N}/partner-game/AU/now`)).s);

// ESPN injuries
const inj = await j("https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/injuries"); log("espn injuries " + inj.s, inj.b?.injuries?.[0], 2000);
