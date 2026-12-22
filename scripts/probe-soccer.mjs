// One-off: prints the shape of Bzzoiro's football responses so the soccer pipeline can be written
// against real data. Prints API data only, never the key.
const KEY = process.env.BZZ_API_KEY;
const BASE = "https://sports.bzzoiro.com/api/v2";
const get = async (path) => {
  const t = Date.now();
  const res = await fetch(BASE + path, { headers: { Authorization: `Token ${KEY}` } });
  const text = await res.text();
  console.log(`\n### ${path} -> ${res.status} (${text.length} bytes, ${Date.now() - t}ms)`);
  try { return JSON.parse(text); } catch { console.log(text.slice(0, 300)); return null; }
};
const show = (x, n = 2500) => console.log(JSON.stringify(x).slice(0, n));
const d0 = new Date().toISOString().slice(0, 10);
const d3 = new Date(Date.now() + 4 * 864e5).toISOString().slice(0, 10);
const up = await get(`/events/?date_from=${d0}&date_to=${d3}&limit=200`);
const big = [1, 2, 3, 4, 5, 6, 7, 8, 10, 104];
for (const e of up?.results ?? []) if (big.includes(e.league_id)) console.log(e.id, e.league_id, e.event_date, e.status, e.home_team, "v", e.away_team);
console.log("total", up?.count);
const cand = (up?.results ?? []).filter((e) => big.includes(e.league_id) && e.status === "notstarted");
let done = 0;
for (const e of cand) {
  const cmp = await get(`/events/${e.id}/odds/comparison/`);
  if (!Object.keys(cmp?.markets ?? {}).length) continue;
  console.log("markets", Object.keys(cmp.markets), "main", JSON.stringify(cmp.main_lines));
  for (const [m, v] of Object.entries(cmp.markets)) { console.log("--", m); show(v, 900); }
  show(await get(`/events/${e.id}/odds/`), 1200);
  show(await get(`/events/${e.id}/prediction/`), 5000);
  show(await get(`/events/${e.id}/availability/`), 1500);
  show(await get(`/events/${e.id}/lineups/`), 2500);
  const o = await get(`/odds/?event_id=${e.id}&limit=200&is_live=false`); console.log("odds rows", o?.count);
  const mk = {}; for (const r of o?.results ?? []) { const k = `${r.market}|${r.outcome}|${r.line}`; mk[k] = (mk[k] ?? 0) + 1; } console.log(JSON.stringify(mk));
  show(o?.results?.[0], 1200);
  if (++done >= 1) break;
}
show(await get(`/predictions/?limit=2`), 4000);
// Season listing cost: one league's finished games.
const s = await get(`/events/?league_id=1&season_id=1058&status=finished&limit=200`);
console.log("finished EPL", s?.count, "first", s?.results?.[0]?.event_date, "last", s?.results?.at(-1)?.event_date);
show(await get(`/teams/13/player-stats/`), 2500);
show(await get(`/players/395/stats/`), 2500);
show(await get(`/referees/2151/`), 1500);
