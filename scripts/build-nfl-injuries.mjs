#!/usr/bin/env node
/**
 * The NFL injury report as it stands now (updated through each day as teams file practice reports and
 * make roster moves), matched to the site's players by id. Writes two files:
 *   out:     { v, generatedAt, players: { [gsis]: [status, injury, note, date, returnDate] }, back: { [gsis]: [injury, date] } }
 *            status is Out, Doubtful, Questionable, IR or Suspended; `back` lists players cleared after an injury.
 *   history: { v, days: { [ET date]: { [gsis]: [status, injury] } } }, the last report of each day this season.
 *
 * Usage: node scripts/build-nfl-injuries.mjs [nfl.json] [out.json] [history.json]
 * Never fails the build: on any problem it leaves the existing files as they are.
 */
import { readFile, writeFile } from "node:fs/promises";

const SNAP = process.argv[2] ?? "public/data/nfl.json";
const OUT = process.argv[3] ?? "public/data/nfl-injuries.json";
const HIST = process.argv[4] ?? "public/data/nfl-injury-history.json";
const FEED = process.env.NFL_INJ_FEED || "https://site.api.espn.com/apis/site/v2/sports/football/nfl/injuries";
const REL = "https://github.com/nflverse/nflverse-data/releases/download";

const STATUS = { Out: "Out", Doubtful: "Doubtful", Questionable: "Questionable", "Injured Reserve": "IR", Suspension: "Suspended", "Physically Unable to Perform": "IR", "Non Football Injury": "IR" };

async function get(url, ms = 30000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0" } });
    if (!r.ok) throw new Error(`${url} ${r.status}`);
    return r;
  } finally {
    clearTimeout(t);
  }
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");
/** Drop the "X of Y reports." credit from the end of a note. */
const tidy = (s) => (s || "").replace(/,?\s+(?:[A-Z][\w.'-]+\s+){1,4}of\s+[^.]+?\s+reports?\.?$/, ".").replace(/,\s*per\s+[^.]+\.?$/, ".").replace(/\s+/g, " ").trim().slice(0, 240);
const etDate = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);

async function main() {
  const snap = JSON.parse(await readFile(SNAP, "utf8"));
  const season = snap.season;
  const feed = await (await get(FEED)).json();
  if (!Array.isArray(feed.injuries) || feed.injuries.length < 20) throw new Error("feed looks empty");

  // ESPN-style athlete id -> gsis id, from this season's rosters.
  const byOther = new Map();
  try {
    for (const r of parseCsv(await (await get(`${REL}/rosters/roster_${season}.csv`)).text())) if (r.espn_id && r.gsis_id) byOther.set(r.espn_id, r.gsis_id);
  } catch (e) { console.log("rosters:", e.message); }
  const byName = new Map();
  for (const [pid, [name, , team]] of Object.entries(snap.players)) byName.set(`${norm(name)}|${team}`, pid);
  const abbr = { WSH: "WAS", LAR: "LA", JAX: "JAX" };

  const players = {}, back = {};
  let n = 0, matched = 0;
  for (const t of feed.injuries) {
    for (const i of t.injuries ?? []) {
      n++;
      const a = i.athlete ?? {};
      const other = (a.links?.[0]?.href ?? "").match(/\/id\/(\d+)/)?.[1];
      const team = abbr[a.team?.abbreviation] ?? a.team?.abbreviation;
      let pid = other ? byOther.get(other) : undefined;
      if (!pid || !snap.players[pid]) pid = byName.get(`${norm(a.displayName ?? "")}|${team}`);
      if (!pid || !snap.players[pid]) continue;
      matched++;
      const d = i.details ?? {};
      const injury = [d.side && d.side !== "Not Specified" ? d.side : "", d.type && d.type !== "Other" ? d.type : ""].filter(Boolean).join(" ") || (d.fantasyStatus?.description?.startsWith("RESERVE") ? "Reserve list" : "");
      const date = (i.date ?? "").slice(0, 10);
      if (i.status === "Active") { back[pid] = [injury, date]; continue; }
      const st = STATUS[i.status] ?? (/suspen/i.test(i.status) ? "Suspended" : "Out");
      players[pid] = [st, injury, tidy(i.shortComment), date, d.returnDate ? String(d.returnDate).slice(0, 10) : null];
    }
  }
  console.log(`feed ${n} entries, ${matched} matched, ${Object.keys(players).length} on the report, ${Object.keys(back).length} cleared`);
  if (matched < n * 0.3) throw new Error("too few players matched");

  const now = new Date();
  // Rewrite only when the report changed, so generatedAt says when it last moved.
  let same = false;
  try { const o = JSON.parse(await readFile(OUT, "utf8")); same = JSON.stringify([o.players, o.back]) === JSON.stringify([players, back]); } catch { /* new */ }
  if (!same) await writeFile(OUT, JSON.stringify({ v: 1, generatedAt: now.toISOString(), season, players, back }));

  let hist = { v: 1, season, days: {} };
  try { const h = JSON.parse(await readFile(HIST, "utf8")); if (h.season === season) hist = h; } catch { /* start fresh */ }
  hist.days[etDate(now)] = Object.fromEntries(Object.entries(players).map(([pid, x]) => [pid, [x[0], x[1]]]));
  await writeFile(HIST, JSON.stringify(hist));
  console.log(`history: ${Object.keys(hist.days).length} days`);
}

main().catch((e) => { console.log("NFL injuries skipped:", e.message); });
