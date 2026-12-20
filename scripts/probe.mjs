// One-off: fetch a small sample of each Bzzoiro endpoint so the data mapping can be checked.
// Writes data-samples/*.json. Runs in GitHub Actions with the BZZ_API_KEY secret.
import { mkdir, writeFile } from "node:fs/promises";

const KEY = process.env.BZZ_API_KEY;
const BASE = "https://sports.bzzoiro.com/basketball/api/v2";
await mkdir("data-samples", { recursive: true });

async function get(path) {
  const res = await fetch(BASE + path, { headers: KEY ? { Authorization: `Token ${KEY}` } : {} });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text.slice(0, 500); }
  return { status: res.status, body };
}
const trim = (v) => {
  if (Array.isArray(v)) return v.slice(0, 3).map(trim);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trim(x)]));
  return v;
};
const save = (name, data) => writeFile(`data-samples/${name}.json`, JSON.stringify(trim(data), null, 2));

const out = { hasKey: Boolean(KEY) };
const leagues = await get("/leagues/?limit=200");
await writeFile("data-samples/leagues.json", JSON.stringify(leagues, null, 2));
const nba = leagues.body?.results?.find((l) => /^nba$/i.test(l.name?.trim()));
out.nba = nba ?? null;
if (nba) {
  const ev = await get(`/events/?league=${nba.id}&limit=5`);
  await save("events", ev);
  const fin = await get(`/events/?league=${nba.id}&status=finished&limit=3`);
  await save("events-finished", fin);
  const e = fin.body?.results?.[0];
  if (e) {
    await save("event-detail", await get(`/events/${e.id}/`));
    await save("box-score", await get(`/events/${e.id}/box-score/`));
    await save("team-stats", await get(`/events/${e.id}/team-stats/`));
    await save("odds-finished", await get(`/events/${e.id}/odds/`));
  }
  const up = ev.body?.results?.[0];
  if (up) {
    await save("odds", await get(`/events/${up.id}/odds/`));
    await save("pregame", await get(`/events/${up.id}/pregame/`));
    const team = up.home_team?.id;
    const pl = await get(`/players/?team=${team}&limit=20`);
    await save("players", pl);
    const p = pl.body?.results?.[0];
    if (p) {
      await save("player-detail", await get(`/players/${p.id}/`));
      await save("player-games", await get(`/players/${p.id}/games/?limit=3`));
    }
    await save("team", await get(`/teams/${team}/`));
  }
  await save("standings", await get(`/standings/?league=${nba.id}`));
  await save("predictions", await get(`/predictions/?league=${nba.id}&limit=2`));
}
await writeFile("data-samples/_summary.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out));
