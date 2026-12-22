// One-off: prints the shape of Bzzoiro's football responses so the soccer pipeline can be written
// against real data. Prints API data only, never the key.
const KEY = process.env.BZZ_API_KEY;
const BASE = "https://sports.bzzoiro.com/api/v2";
const get = async (path) => {
  const res = await fetch(BASE + path, { headers: { Authorization: `Token ${KEY}` } });
  const hdr = ["x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset", "retry-after"].map((h) => `${h}=${res.headers.get(h)}`).join(" ");
  const text = await res.text();
  console.log(`\n### ${path} -> ${res.status} ${hdr} (${text.length} bytes)`);
  try { return JSON.parse(text); } catch { console.log(text.slice(0, 300)); return null; }
};
const show = (x, n = 2500) => console.log(JSON.stringify(x).slice(0, n));

const leagues = await get("/leagues/?limit=200");
for (const l of leagues?.results ?? []) console.log(l.id, "|", l.name, "|", l.country ?? l.country_name ?? "", "|", JSON.stringify(Object.keys(l)).slice(0, 0));
show(leagues?.results?.[0], 1500);
const epl = (leagues?.results ?? []).find((l) => /Premier League/i.test(l.name) && /England/i.test(JSON.stringify(l)));
console.log("EPL", epl?.id);
const lid = epl?.id ?? leagues?.results?.[0]?.id;
show(await get(`/leagues/${lid}/season/`), 1500);
const now = new Date();
const past = await get(`/events/?league_id=${lid}&status=finished&limit=3&date_from=${new Date(now - 14 * 864e5).toISOString().slice(0, 10)}`);
show(past, 4000);
const ev = past?.results?.[0]?.id;
if (ev) {
  show(await get(`/events/${ev}/stats/`), 3000);
  const ps = await get(`/events/${ev}/player-stats/`); show(ps?.player_stats?.[0], 2500); console.log("count", ps?.count);
  show(await get(`/events/${ev}/incidents/`), 5000);
  show(await get(`/events/${ev}/lineups/`), 2500);
}
const up = await get(`/events/?league_id=${lid}&limit=3&date_from=${now.toISOString().slice(0, 10)}`);
show(up, 2500);
const uev = up?.results?.find((e) => e.status !== "finished")?.id ?? up?.results?.[0]?.id;
if (uev) {
  show(await get(`/events/${uev}/odds/`), 2500);
  const cmp = await get(`/events/${uev}/odds/comparison/`);
  console.log("markets", Object.keys(cmp?.markets ?? {}), "main", JSON.stringify(cmp?.main_lines));
  show(cmp?.markets, 3000);
  show(await get(`/events/${uev}/prediction/`), 3000);
  show(await get(`/events/${uev}/availability/`), 2500);
  show(await get(`/events/${uev}/lineups/`), 1500);
}
show(await get(`/players/?limit=1&team_id=${past?.results?.[0]?.home_team_id ?? ""}`), 1500);
show(await get(`/teams/?limit=1&league_id=${lid}`), 1500);
