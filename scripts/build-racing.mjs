// Builds public/data/racing.json from the Bzzoiro Horse Racing API, plus weather from Open-Meteo.
//
// Runs server-side only (GitHub Actions) with BZZ_API_KEY in the environment. The browser only loads
// the finished JSON. Runner, horse, jockey and trainer details are cached in .cache/racing/.
//
//   BZZ_API_KEY=... node scripts/build-racing.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const KEY = process.env.BZZ_API_KEY;
if (!KEY) { console.error("BZZ_API_KEY is not set. Nothing fetched."); process.exit(1); }

const BASE = "https://sports.bzzoiro.com/horseracing/api/v2";
const CACHE = ".cache/racing";
const OUT = "public/data/racing.json";
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const DAYS_AHEAD = 2;
const DAYS_BACK = 7;
const BUDGET = Date.now() + 30 * MIN;

let calls = 0;
async function get(path, params = {}, tries = 4) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]));
  const url = path.startsWith("http") ? path : `${BASE}${path}${qs.size ? `?${qs}` : ""}`;
  for (let i = 0; ; i++) {
    calls++;
    let res;
    try { res = await fetch(url, { headers: { Authorization: `Token ${KEY}` } }); } catch (e) {
      if (i < tries) { await sleep(1500 * 2 ** i); continue; }
      throw e;
    }
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    if (i < tries && (res.status === 429 || res.status >= 500)) { await sleep(Number(res.headers.get("retry-after")) * 1000 || 1500 * 2 ** i); continue; }
    throw new Error(`${res.status} ${path}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function all(path, params = {}) {
  const out = [];
  let page = await get(path, { ...params, limit: 200 });
  while (page) {
    out.push(...(page.results ?? []));
    page = page.next ? await get(page.next) : null;
  }
  return out;
}
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx], idx); }
  }));
  return out;
}
async function cached(name, maxAge, fn) {
  const file = `${CACHE}/${name}.json`;
  if (existsSync(file)) {
    const { at, data } = JSON.parse(await readFile(file, "utf8"));
    if (Date.now() - at < maxAge) return data;
  }
  if (Date.now() > BUDGET) return null;
  const data = await fn().catch((e) => { console.warn(name, e.message); return null; });
  if (data != null) await writeFile(file, JSON.stringify({ at: Date.now(), data }));
  return data;
}

const ymd = (t) => new Date(t).toISOString().slice(0, 10);
/** "2m 3f 110y" in furlongs. */
function furlongs(d) {
  if (!d) return null;
  const m = /(\d+)m/.exec(d)?.[1] ?? 0, f = /(\d+)f/.exec(d)?.[1] ?? 0, y = /(\d+)y/.exec(d)?.[1] ?? 0;
  const v = Number(m) * 8 + Number(f) + Number(y) / 220;
  return v ? Math.round(v * 10) / 10 : null;
}
const surface = (s) => (s ? s[0] + s.slice(1).toLowerCase().replace("_", " ") : "");

await mkdir(CACHE, { recursive: true });
await mkdir("public/data", { recursive: true });
const now = Date.now();

/* ------------------------------------------------------------ meetings and races */

const days = Array.from({ length: DAYS_AHEAD + DAYS_BACK + 1 }, (_, i) => ymd(now + (i - DAYS_BACK) * DAY));
const meetingList = (await pool(days, 3, (d) => all("/meetings/", { date: d }))).flat();
console.log("meetings", meetingList.length, "countries", JSON.stringify(meetingList.reduce((a, m) => ({ ...a, [m.track?.country_iso]: (a[m.track?.country_iso] ?? 0) + 1 }), {})));
const meetings = (await pool(meetingList, 6, (m) => cached(`meeting-${m.id}`, m.date < ymd(now - DAY) ? 30 * DAY : 30 * MIN, () => get(`/meetings/${m.id}/`)))).filter(Boolean);
const raceIds = meetings.flatMap((m) => (m.races ?? []).map((r) => r.id));
// Races change (odds, non-runners, results) until settled, so they are re-read every run near the off.
const races = (await pool(raceIds, 8, (id) => {
  const brief = meetings.flatMap((m) => m.races ?? []).find((r) => r.id === id);
  const off = Date.parse(brief?.start_time ?? 0);
  const age = off < now - 6 * HOUR ? 30 * DAY : off - now > DAY ? 6 * HOUR : 20 * MIN;
  return cached(`race-${id}`, age, () => get(`/races/${id}/`));
})).filter(Boolean);
console.log("races", races.length);

/* ------------------------------------------------------------ runners, horses, people */

const live = races.filter((r) => Date.parse(r.start_time) > now - 6 * HOUR);
const runnerIds = live.flatMap((r) => (r.runners ?? []).map((x) => x.id));
const runnerDetail = new Map();
await pool(runnerIds, 8, async (id) => {
  const d = await cached(`runner-${id}`, 12 * HOUR, () => get(`/runners/${id}/`));
  if (d) runnerDetail.set(id, d);
});
// Odds by bookmaker for races in the next 18 hours (and best price), re-read every run.
const soon = races.filter((r) => { const t = Date.parse(r.start_time); return t > now - 10 * MIN && t < now + 18 * HOUR; });
const runnerOdds = new Map();
await pool(soon.flatMap((r) => (r.runners ?? []).filter((x) => x.ride_status !== "NONRUNNER").map((x) => x.id)), 8, async (id) => {
  const o = await cached(`odds-${id}`, 25 * MIN, () => get(`/runners/${id}/odds/`));
  if (Array.isArray(o)) runnerOdds.set(id, o);
});

const horseIds = [...new Set([...runnerDetail.values()].map((d) => d.horse?.id).filter(Boolean))];
const jockeyIds = [...new Set([...runnerDetail.values()].map((d) => d.jockey?.id).filter(Boolean))];
const trainerIds = [...new Set([...runnerDetail.values()].map((d) => d.trainer?.id).filter(Boolean))];
const horsesRaw = await pool(horseIds, 8, (id) => cached(`horse-${id}`, 12 * HOUR, () => get(`/horses/${id}/`)));
const jockeysRaw = await pool(jockeyIds, 8, (id) => cached(`jockey-${id}`, 12 * HOUR, () => get(`/jockeys/${id}/`)));
const trainersRaw = await pool(trainerIds, 8, (id) => cached(`trainer-${id}`, 12 * HOUR, () => get(`/trainers/${id}/`)));

/** A past run, compact: [date, track, furlongs, going, surface, position, field, odds, class, status, country, draw, race id]. */
function pastRun(r) {
  const race = r.race ?? {};
  const mt = race.meeting ?? {};
  return [
    (race.start_time ?? "").slice(0, 10), mt.track?.name ?? "", furlongs(race.distance), mt.going ?? "", surface(race.surface),
    r.finish_position ?? null, race.ride_count ?? null, r.current_odds_decimal ?? null, race.race_class ?? "", r.ride_status === "RUNNER" ? null : r.ride_status,
    mt.track?.country_iso ?? "", r.draw_number ?? null, race.id ?? null,
  ];
}
/** The country most of these runs were in. */
const homeOf = (runs) => {
  const n = {};
  for (const r of runs) { const c = r.race?.meeting?.track?.country_iso; if (c) n[c] = (n[c] ?? 0) + 1; }
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
};
const settled = (r) => Date.parse(r.race?.start_time ?? 0) < now - 15 * MIN;

const horses = {};
horsesRaw.forEach((h) => {
  if (!h) return;
  const runs = (h.runs ?? []).filter(settled).sort((a, b) => (b.race?.start_time ?? "").localeCompare(a.race?.start_time ?? ""));
  horses[h.id] = { n: h.name, sex: h.sex ?? "", foaled: h.foaled ?? null, form: h.form_summary ?? "", cc: homeOf(h.runs ?? []), runs: runs.slice(0, 15).map(pastRun) };
});
/** Wins, places and rides in the last 14 and 30 days, from settled runs with a result. */
function personForm(p) {
  if (!p) return null;
  const done = (p.runs ?? []).filter((r) => settled(r) && r.ride_status === "RUNNER");
  const win = (d) => {
    const xs = done.filter((r) => Date.parse(r.race.start_time) > now - d * DAY);
    const res = xs.filter((r) => r.finish_position != null || r.casualty);
    return [res.length, res.filter((r) => r.finish_position === 1).length, res.filter((r) => r.finish_position != null && r.finish_position <= 3).length];
  };
  const recent = done.filter((r) => Date.parse(r.race.start_time) > now - 30 * DAY && r.finish_position != null);
  // Last 30 days, newest last, as finishing places for a spark chart.
  const spark = recent.sort((a, b) => a.race.start_time.localeCompare(b.race.start_time)).slice(-20).map((r) => r.finish_position);
  return { n: p.name, d14: win(14), d30: win(30), cc: homeOf(p.runs ?? []), spark };
}
const jockeys = Object.fromEntries(jockeysRaw.filter(Boolean).map((j) => [j.id, personForm(j)]));
const trainers = Object.fromEntries(trainersRaw.filter(Boolean).map((t) => [t.id, personForm(t)]));

/* ------------------------------------------------------------ weather (Open-Meteo, no key) */

const coords = await pool(meetings, 4, (m) => cached(`geo-${m.track.id}`, 90 * DAY, async () => {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: m.track.name, count: "5", language: "en" })}`).then((x) => x.json());
  const cc = (m.track.country_iso ?? "").toUpperCase();
  const hit = (r.results ?? []).find((x) => x.country_code === cc) ?? null;
  return hit ? { lat: hit.latitude, lon: hit.longitude } : { lat: null, lon: null };
}));
const weather = await pool(meetings, 4, async (m, i) => {
  const c = coords[i];
  if (!c?.lat || m.date < ymd(now)) return null;
  return cached(`wx-${m.id}`, 2 * HOUR, async () => {
    const q = new URLSearchParams({ latitude: c.lat, longitude: c.lon, hourly: "temperature_2m,precipitation,precipitation_probability,wind_speed_10m,weather_code", past_days: "2", forecast_days: "4", timezone: "UTC" });
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`).then((x) => x.json());
    if (!r.hourly) return null;
    const h = r.hourly;
    const idx = (t) => h.time.findIndex((x) => Date.parse(`${x}Z`) >= t);
    const start = Date.parse(`${m.date}T00:00:00Z`);
    const i0 = idx(start - 2 * DAY), i1 = idx(start);
    const rain48 = h.precipitation.slice(Math.max(0, i0), Math.max(0, i1)).reduce((a, b) => a + (b ?? 0), 0);
    // Race-day hours 10:00 to 22:00 UTC, enough for UK, Irish and French cards and most US evening ones.
    const day = h.time.map((t, k) => [Date.parse(`${t}Z`), k]).filter(([t]) => t >= start + 10 * HOUR && t <= start + 23 * HOUR);
    return {
      rain48: Math.round(rain48 * 10) / 10,
      hours: day.map(([t, k]) => [t / 1000, Math.round(h.temperature_2m[k]), h.precipitation[k], h.precipitation_probability[k] ?? null, Math.round(h.wind_speed_10m[k]), h.weather_code[k]]),
    };
  });
});

/* ------------------------------------------------------------ shape */

const stripHtml = (s) => (s ?? "").replace(/<li>/g, "\n").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").trim();
const out = {
  v: 1,
  generatedAt: new Date(now).toISOString(),
  source: "Bzzoiro Horse Racing API, weather from Open-Meteo",
  meetings: meetings.map((m, i) => ({
    id: m.id, date: m.date, going: m.going ?? "", surface: m.surface_summary ?? "",
    track: { id: m.track.id, name: m.track.name, cc: m.track.country_iso ?? "", country: m.track.country_name ?? "", odds: m.track.odds_type ?? "" },
    races: (m.races ?? []).map((r) => r.id), wx: weather[i] ?? null,
  })),
  races: races.map((r) => ({
    id: r.id, meeting: r.meeting?.id, name: r.name, t: Date.parse(r.start_time) / 1000, dist: r.distance ?? "", f: furlongs(r.distance),
    cls: r.race_class ?? "", type: r.race_type ?? "", surface: surface(r.surface), stage: r.race_stage ?? "", age: r.age ?? "", hcap: !!r.has_handicap,
    forecast: r.betting_forecast ?? "", verdict: stripHtml(r.verdict).split("\n")[0], tips: [...(r.verdict ?? "").matchAll(/<li><b>([^<]+)<\/b><\/li>/g)].map((x) => x[1]),
    book: r.on_course_book_percentage ?? null, prize: r.prizes?.prize?.[0]?.prize ?? null,
    prizes: [...(r.prizes?.prize ?? [])].sort((a, b) => a.position - b.position).map((p) => p.prize), books: r.bookmakers_quoting ?? 0,
    lastYear: (r.last_years_winners ?? []).slice(0, 1).map((w) => ({ horse: w.horse?.name, odds: w.odds, jockey: w.jockey?.name, trainer: w.trainer?.name, weight: w.weight }))[0] ?? null,
    runners: (r.runners ?? []).map((x) => {
      const d = runnerDetail.get(x.id) ?? {};
      const odds = runnerOdds.get(x.id) ?? [];
      const win = odds.filter((o) => o.outcome === "Win" && o.decimal_odds > 1).sort((a, b) => b.decimal_odds - a.decimal_odds);
      return {
        id: x.id, no: x.cloth_number, draw: x.draw_number, pos: x.finish_position, horse: d.horse?.id ?? null, name: x.horse_name,
        jockey: d.jockey?.id ?? null, jn: x.jockey_name ?? "", trainer: d.trainer?.id ?? null, tn: x.trainer_name ?? "",
        odds: x.current_odds_decimal ?? null, frac: x.current_odds_fractional ?? "", fav: !!x.is_favourite, status: x.ride_status ?? "",
        age: d.age ?? null, wt: d.handicap_weight ?? "", kg: d.weight_kg ?? null, gear: d.headgear ?? null, silk: d.silk_url ?? null,
        note: d.commentary ?? "", sp: d.sp_decimal ?? null, cas: d.casualty ?? null, owner: d.owner_name ?? "",
        best: win[0] ? { p: win[0].decimal_odds, by: win[0].bookmaker_name } : null, nBooks: new Set(win.map((o) => o.bookmaker_name)).size,
        ew: win[0]?.each_way_available ? [win[0].number_of_places, win[0].place_fraction] : null,
        // Extra detail the API fills in for some runners only.
        extra: Object.fromEntries(["insights", "prediction", "horse_lifetime_stats", "race_history_stats"].filter((k) => d[k] != null && JSON.stringify(d[k]) !== "{}" && JSON.stringify(d[k]) !== "[]").map((k) => [k, d[k]])),
      };
    }),
  })),
  horses, jockeys, trainers,
};

const slim = (k, v) => (v === null ? undefined : v);
for (const k of ["insights", "prediction", "horse_lifetime_stats", "race_history_stats"]) {
  const xs = out.races.flatMap((r) => r.runners).filter((x) => x.extra?.[k]);
  console.log(k, xs.length, xs[0] ? JSON.stringify(xs[0].extra[k]).slice(0, 300) : "");
}
await writeFile(OUT, JSON.stringify(out, slim));
const kb = Math.round(JSON.stringify(out, slim).length / 1024);
console.log(`wrote ${OUT}: ${kb} KB, ${out.meetings.length} meetings, ${out.races.length} races, ${runnerIds.length} runners, ${Object.keys(horses).length} horses, ${calls} calls`);
