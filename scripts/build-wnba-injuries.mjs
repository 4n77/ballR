#!/usr/bin/env node
/**
 * The WNBA injury report as it stands now, matched to the site's players by name and team. Writes the same
 * files as the NBA report (scripts/build-injuries.mjs), so the site reads both the same way:
 *   out:     { v, report, key: "YYYY-MM-DD HH:MM" (ET), teams: [team ids], players: { [siteId]: [status, reason] } }
 *   history: { v, reasons: [text], days: { "YYYY-MM-DD": [[playerId, statusCode, reasonIndex], ...] } },
 *            the last report of each day.
 * The feed is kept up through the day, so every team counts as filed: anyone not listed is available.
 *
 * Usage: node scripts/build-wnba-injuries.mjs [wnba.json] [out.json] [history.json]
 * Never fails the build: on any problem it leaves the existing files as they are.
 */
import { readFile, writeFile } from "node:fs/promises";

const SNAP = process.argv[2] ?? "public/data/wnba.json";
const OUT = process.argv[3] ?? "public/data/wnba-injuries.json";
const HIST = process.argv[4] ?? "public/data/wnba-injury-history.json";
const FEED = process.env.WNBA_INJ_FEED || "https://site.api.espn.com/apis/site/v2/sports/basketball/wnba/injuries";
const CODES = ["Out", "Doubtful", "Questionable", "Probable"];
const STATUS = { Out: "Out", Doubtful: "Doubtful", Questionable: "Questionable", Probable: "Probable", "Day-To-Day": "Questionable", Suspension: "Out" };

const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z]/g, "");
const et = (d) => {
  const f = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((p) => [p.type, p.value]));
  return { date: `${f.year}-${f.month}-${f.day}`, key: `${f.year}-${f.month}-${f.day} ${f.hour}:${f.minute}` };
};

/** "Left Knee; Sprain" from the details, else the reason in brackets in the note: "Smith (personal) won't play". */
function reasonOf(i) {
  const d = i.details ?? {};
  const part = [d.side && d.side !== "Not Specified" ? d.side : "", d.type && d.type !== "Other" ? d.type : ""].filter(Boolean).join(" ");
  if (part) return d.detail && d.detail !== "Not Specified" ? `${part}; ${d.detail}` : part;
  if (/suspen/i.test(i.status ?? "")) return "Suspension";
  const m = (i.shortComment ?? "").match(/\(([^)]+)\)/);
  if (!m) return "Injury";
  const r = m[1];
  if (/coach/i.test(r)) return "Coach's Decision";
  if (/personal|family|not with team/i.test(r)) return "Personal Reasons";
  if (/rest/i.test(r)) return "Rest";
  return r.charAt(0).toUpperCase() + r.slice(1);
}

async function main() {
  const snap = JSON.parse(await readFile(SNAP, "utf8"));
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 30000);
  const res = await fetch(FEED, { signal: ctl.signal, headers: { "User-Agent": "Mozilla/5.0" } }).finally(() => clearTimeout(t));
  if (!res.ok) throw new Error(`feed ${res.status}`);
  const feed = await res.json();
  if (!Array.isArray(feed.injuries)) throw new Error("feed has no injuries list");

  // Site players by name, and by name and team where two share a name.
  const teamByName = new Map(snap.teams.map((tm) => [norm(tm.name), tm.id]));
  const byName = new Map(), byNameTeam = new Map();
  for (const [id, name, , team] of snap.players) {
    const k = norm(name);
    byName.set(k, byName.has(k) ? null : String(id));
    byNameTeam.set(`${k}|${team}`, String(id));
  }

  const players = {};
  let n = 0, matched = 0;
  for (const tm of feed.injuries) {
    const team = teamByName.get(norm(tm.displayName ?? ""));
    for (const i of tm.injuries ?? []) {
      n++;
      const st = STATUS[i.status];
      if (!st) continue; // Active: cleared
      const k = norm(i.athlete?.displayName ?? "");
      const pid = (team !== undefined && byNameTeam.get(`${k}|${team}`)) || byName.get(k);
      if (!pid) continue;
      matched++;
      players[pid] = [st, reasonOf(i)];
    }
  }
  console.log(`feed ${n} entries, ${matched} matched`);
  if (n >= 10 && matched < n * 0.3) throw new Error("too few players matched");

  const now = et(new Date());
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(now.date.slice(5, 7)) - 1];
  const teams = snap.teams.map((tm) => tm.id);
  // Rewrite only when the list changed, so the file's date says when it last moved; but keep it fresh enough
  // for the site, which ignores a report more than a day and a half old.
  let old = null;
  try { old = JSON.parse(await readFile(OUT, "utf8")); } catch { /* new */ }
  const oldAt = old?.key ? Date.parse(`${old.key.replace(" ", "T")}:00-05:00`) : 0;
  if (!old || JSON.stringify(old.players) !== JSON.stringify(players) || Date.now() - oldAt > 12 * 3600e3) {
    await writeFile(OUT, JSON.stringify({ v: 1, report: `${Number(now.date.slice(8))} ${mon}`, key: now.key, teams, players }));
  }

  let hist = { v: 1, reasons: [], days: {} };
  try { const h = JSON.parse(await readFile(HIST, "utf8")); if (h?.v === 1) hist = h; } catch { /* start fresh */ }
  const rIndex = new Map(hist.reasons.map((r, ix) => [r, ix]));
  hist.days[now.date] = Object.entries(players).map(([id, [st, reason]]) => {
    if (!rIndex.has(reason)) { rIndex.set(reason, hist.reasons.length); hist.reasons.push(reason); }
    return [Number(id), CODES.indexOf(st), rIndex.get(reason)];
  });
  await writeFile(HIST, JSON.stringify(hist));
  console.log(`${Object.keys(players).length} on the report; history ${Object.keys(hist.days).length} days`);
}

main().catch((e) => { console.log("WNBA injuries skipped:", e.message); });
