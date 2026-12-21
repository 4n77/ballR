#!/usr/bin/env node
/**
 * The NBA's official injury report (the PDF the league publishes through each game day), matched to
 * the site's players. Writes a small JSON file:
 *   { v, report: "2026-12-21 05:30PM ET", url, teams: [...], players: { [siteId]: [status, reason] } }
 *
 * Usage: node scripts/build-injuries.mjs [snapshot.json] [out.json]
 * Never fails the build: on any problem it leaves the existing out file as it is.
 */
import { readFile, writeFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const SNAP = process.argv[2] ?? "public/data/nba.json";
const OUT = process.argv[3] ?? "public/data/nba-injuries.json";
const BASE = "https://ak-static.cms.nba.com/referee/injury/";
const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15" };
const STATUSES = ["Out", "Doubtful", "Questionable", "Probable", "Available"];
const HEADERS = ["Game Date", "Game Time", "Matchup", "Team", "Player Name", "Current Status", "Reason"];

async function get(url, method = "GET", ms = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { method, headers: UA, signal: ctl.signal, redirect: "follow" });
  } finally {
    clearTimeout(t);
  }
}

/* ---------------------------------------------------------------- find the latest report */

// "Injury-Report_2026-12-21_05PM.pdf" or "..._05_30PM.pdf" -> sortable key
function stamp(name) {
  const m = name.match(/Injury-Report_(\d{4}-\d{2}-\d{2})_(\d{2})(?:_(\d{2}))?(AM|PM)\.pdf/);
  if (!m) return null;
  let h = Number(m[2]) % 12;
  if (m[4] === "PM") h += 12;
  return { key: `${m[1]} ${String(h).padStart(2, "0")}:${m[3] ?? "00"}`, label: `${m[1]} ${m[2]}:${m[3] ?? "00"}${m[4]} ET` };
}

// The season's index page lists every report.
async function fromIndex() {
  const et = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  const y = et.getMonth() >= 6 ? et.getFullYear() : et.getFullYear() - 1;
  const urls = [];
  for (const page of [`https://official.nba.com/nba-injury-report-${y}-${String(y + 1).slice(2)}-season/`, "https://official.nba.com/nba-injury-report/"]) {
    try {
      const r = await get(page);
      if (!r.ok) { console.log(`index ${page}: ${r.status}`); continue; }
      const html = await r.text();
      for (const m of html.matchAll(/https?:\/\/ak-static\.cms\.nba\.com\/referee\/injury\/Injury-Report_[\w-]+\.pdf/g)) urls.push(m[0]);
      console.log(`index ${page}: ${urls.length} links`);
      if (urls.length) break;
    } catch (e) {
      console.log(`index ${page}: ${e.message}`);
    }
  }
  return urls;
}

// Otherwise try the file names for the last two days, newest first, every quarter hour.
async function fromProbe() {
  const names = [];
  const now = Date.now();
  for (let m = 0; m <= 48 * 60; m += 15) {
    const d = new Date(now - m * 60000);
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: true })
      .formatToParts(d).map((x) => [x.type, x.value]));
    const mm = String(Math.floor(Number(p.minute) / 15) * 15).padStart(2, "0");
    const date = `${p.year}-${p.month}-${p.day}`;
    const ap = p.dayPeriod.toUpperCase();
    names.push(`Injury-Report_${date}_${p.hour}_${mm}${ap}.pdf`);
    if (mm === "00") names.push(`Injury-Report_${date}_${p.hour}${ap}.pdf`);
  }
  const unique = [...new Set(names)];
  for (let i = 0; i < unique.length; i += 8) {
    const batch = unique.slice(i, i + 8);
    const hits = await Promise.all(batch.map(async (n) => {
      try { return (await get(BASE + n, "HEAD", 8000)).ok ? BASE + n : null; } catch { return null; }
    }));
    const hit = hits.find(Boolean);
    if (hit) return [hit];
  }
  return [];
}

/* ---------------------------------------------------------------- read the PDF */

const dump = [];
async function rows(buf) {
  const doc = await getDocument({ data: new Uint8Array(buf), useSystemFonts: true, isEvalSupported: false }).promise;
  const out = [];
  let cols = null;
  for (let pn = 1; pn <= doc.numPages; pn++) {
    const page = await doc.getPage(pn);
    const items = (await page.getTextContent()).items
      .filter((it) => it.str && it.str.trim())
      .map((it) => ({ s: it.str.trim(), x: it.transform[4], y: it.transform[5] }));
    // Header row positions (each page repeats it).
    if (pn === 1 && process.env.INJ_DUMP !== "0") dump.push(...items.slice(0, 80));
    // The header line holds "Matchup" and "Reason"; words come one item each, so match the
    // first word of every header on that line, left to right ("Game" twice).
    const anchor = items.find((i) => i.s === "Matchup" || i.s.startsWith("Matchup"));
    let headY = Infinity;
    if (anchor) {
      const line = items.filter((i) => Math.abs(i.y - anchor.y) < 2).sort((a, b) => a.x - b.x);
      const found = [];
      let k = 0;
      for (const h of HEADERS) {
        const first = h.split(" ")[0];
        while (k < line.length && !line[k].s.startsWith(first)) k++;
        if (k < line.length) found.push({ h, x: line[k++].x });
      }
      if (found.some((f) => f.h === "Player Name") && found.some((f) => f.h === "Reason")) { cols = found; headY = anchor.y; }
    }
    if (!cols) continue;
    // Leave out the title above the header and the "Page 1 of 11" footer.
    const pageWord = items.find((i, n) => i.s === "Page" && items[n + 2]?.s === "of");
    const title = items.find((i, n) => i.s === "Injury" && items[n + 1]?.s.startsWith("Report"));
    const body = items.filter((i) => i.y < headY - 2 && !(pageWord && Math.abs(i.y - pageWord.y) < 2) && !(title && Math.abs(i.y - title.y) < 2));
    // Group into lines by y.
    body.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const it of body) {
      const l = lines.find((l) => Math.abs(l.y - it.y) < 2.5);
      if (l) l.items.push(it); else lines.push({ y: it.y, items: [it] });
    }
    for (const l of lines) {
      const cell = {};
      for (const it of l.items.sort((a, b) => a.x - b.x)) {
        let c = cols[0].h;
        for (const col of cols) if (it.x >= col.x - 4) c = col.h;
        cell[c] = cell[c] ? `${cell[c]} ${it.s}` : it.s;
      }
      out.push({ page: pn, y: l.y, cell });
    }
  }
  return out;
}

/* ---------------------------------------------------------------- match names */

const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[.'’]/g, "").replace(/-/g, " ").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, "").replace(/\s+/g, " ").trim();

// "Jackson Jr., Jaren" -> "Jaren Jackson Jr."
const flip = (s) => {
  const i = s.indexOf(",");
  return i < 0 ? s : `${s.slice(i + 1).trim()} ${s.slice(0, i).trim()}`;
};

// "Injury/Illness - Left Ankle; Sprain" -> "Left Ankle; Sprain"
// A word from a neighbouring row's reason can land in front: keep what follows the category prefix.
const cleanReason = (r) => tidy(r.replace(/\s+/g, " ").replace(/(\w)- (\w)/g, "$1-$2"));
const tidy = (r) => (/G League|Not With Team/i.test(r) ? r.slice(r.search(/G League|Not With Team/i)) : r.replace(/^.*Injury\/Illness\s*-\s*/i, "")).trim();

/** Read one report and match its players to site ids. */
async function parse(url, snap) {
  const res = await get(url, "GET", 30000);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const lines = await rows(Buffer.from(await res.arrayBuffer()));

  // Walk the lines: player lines carry a status; lines with only reason text belong to the nearest player line.
  const entries = [];
  const orphans = [];
  const reported = new Set();
  let team = null;
  for (const l of lines) {
    const c = l.cell;
    if (c.Team) { team = c.Team; reported.add(team); }
    if (c.Reason && /NOT YET SUBMITTED/i.test(c.Reason)) { reported.delete(team); continue; }
    const status = STATUSES.find((s) => c["Current Status"]?.startsWith(s));
    if (c["Player Name"] && status) {
      entries.push({ page: l.page, y: l.y, team, name: flip(c["Player Name"]), status, reason: [[l.y, c.Reason ?? ""]] });
    } else if (c.Reason && !c["Player Name"]) {
      orphans.push(l);
    }
  }
  for (const o of orphans) {
    let best = null;
    for (const e of entries) {
      if (e.page !== o.page) continue;
      const d = Math.abs(e.y - o.y);
      if (!best || d < best.d - 0.5) best = { e, d };
    }
    if (best) best.e.reason.push([o.y, o.cell.Reason]);
  }
  if (!entries.length) {
    for (const d of dump.splice(0)) console.log(`  [${d.x.toFixed(1)}, ${d.y.toFixed(1)}] ${JSON.stringify(d.s)}`);
    throw new Error(`no players read from ${url}`);
  }
  dump.length = 0;

  const teamByName = new Map(snap.teams.map((t) => [norm(t.name), t.id]));
  const byName = snap._byName ??= (() => {
    const m = new Map();
    for (const [id, name, , tid] of snap.players) {
      const k = norm(name);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push({ id, tid, name });
    }
    return m;
  })();
  const players = {};
  const missing = [];
  for (const e of entries) {
    const reason = cleanReason(e.reason.sort((a, b) => b[0] - a[0]).map((r) => r[1]).join(" "));
    const tid = e.team ? teamByName.get(norm(e.team)) : undefined;
    const k = norm(e.name);
    let cands = byName.get(k) ?? [];
    if (!cands.length) {
      // Fall back to surname and first initial on the same team.
      const parts = k.split(" ");
      cands = snap.players.filter(([, n, , t]) => t === tid && norm(n).endsWith(` ${parts.slice(1).join(" ")}`) && norm(n)[0] === k[0]).map(([id, name, , t]) => ({ id, tid: t, name }));
    }
    const p = cands.find((c) => c.tid === tid) ?? (cands.length === 1 ? cands[0] : null);
    if (!p) { missing.push(`${e.name} (${e.team})`); continue; }
    if (e.status === "Available") continue;
    players[String(p.id)] = [e.status, reason];
  }
  const teams = [...reported].map((n) => teamByName.get(norm(n))).filter((x) => x != null).map(String);
  return { entries, players, teams, missing };
}

const etDate = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));

// A day's last report: the newest file name that exists, from late evening back to late morning.
async function probeDay(date) {
  const names = [];
  for (let m = 23 * 60 + 45; m >= 10 * 60; m -= 15) {
    const h24 = Math.floor(m / 60), mm = String(m % 60).padStart(2, "0");
    const hh = String(h24 % 12 || 12).padStart(2, "0"), ap = h24 < 12 ? "AM" : "PM";
    names.push(`Injury-Report_${date}_${hh}_${mm}${ap}.pdf`);
    if (mm === "00") names.push(`Injury-Report_${date}_${hh}${ap}.pdf`);
  }
  for (let i = 0; i < names.length; i += 8) {
    const hits = await Promise.all(names.slice(i, i + 8).map(async (n) => {
      try { return (await get(BASE + n, "HEAD", 8000)).ok ? BASE + n : null; } catch { return null; }
    }));
    const hit = hits.find(Boolean);
    if (hit) return hit;
  }
  return null;
}

const CODES = ["Out", "Doubtful", "Questionable", "Probable"];
const HIST = process.argv[4] ?? OUT.replace(/[^/]+$/, "nba-injury-history.json");
const BACKFILL_DAYS = Number(process.env.INJ_BACKFILL ?? 25);

/**
 * Season history: each game day's last report, so absences can be matched to a reason.
 * { v, reasons: [text], days: { "YYYY-MM-DD": [[playerId, statusCode, reasonIndex], ...] | null } }
 * Days already stored are kept; a run backfills up to BACKFILL_DAYS missing days, newest first.
 */
async function history(snap, urls, latest) {
  let hist = { v: 1, reasons: [], days: {} };
  try { const h = JSON.parse(await readFile(HIST, "utf8")); if (h?.v === 1) hist = h; } catch {}
  const rIndex = new Map(hist.reasons.map((r, i) => [r, i]));
  const store = (date, players) => {
    hist.days[date] = Object.entries(players)
      .filter(([, [st]]) => CODES.includes(st))
      .map(([id, [st, reason]]) => {
        if (!rIndex.has(reason)) { rIndex.set(reason, hist.reasons.length); hist.reasons.push(reason); }
        return [Number(id), CODES.indexOf(st), rIndex.get(reason)];
      });
  };
  if (latest) store(latest.date, latest.players);

  const seasonStart = Date.parse(snap.season.start ?? `${snap.season.year}-09-20`);
  const today = etDate(Date.now());
  const gameDays = [...new Set(snap.games.filter((g) => g[1] * 1000 >= seasonStart).map((g) => etDate(g[1] * 1000)))]
    .filter((d) => d < today && !(d in hist.days))
    .sort()
    .reverse();
  const byDate = new Map();
  for (const u of urls) {
    const s = stamp(u);
    if (!s) continue;
    const d = s.key.slice(0, 10);
    if (!byDate.has(d) || stamp(byDate.get(d)).key < s.key) byDate.set(d, u);
  }
  let done = 0;
  for (const d of gameDays.slice(0, BACKFILL_DAYS)) {
    try {
      const url = byDate.get(d) ?? (await probeDay(d));
      if (!url) { hist.days[d] = null; console.log(`history ${d}: no report found`); continue; }
      const r = await parse(url, snap);
      store(d, r.players);
      done++;
    } catch (e) {
      console.log(`history ${d}: ${e.message}`);
    }
  }
  await writeFile(HIST, JSON.stringify(hist));
  const left = gameDays.length - Math.min(gameDays.length, BACKFILL_DAYS);
  console.log(`Wrote ${HIST}: ${Object.keys(hist.days).length} days, ${hist.reasons.length} reasons, ${done} added this run, ${left} still to backfill.`);
}

async function main() {
  const snap = JSON.parse(await readFile(SNAP, "utf8"));
  let urls = await fromIndex();
  if (!urls.length) urls = await fromProbe();
  const latest = urls.map((u) => ({ u, s: stamp(u) })).filter((x) => x.s).sort((a, b) => (a.s.key < b.s.key ? 1 : -1))[0];
  let parsed = null;
  try {
    if (!latest) throw new Error("no report found");
    console.log(`report ${latest.s.label}: ${latest.u}`);
    const r = await parse(latest.u, snap);
    const out = { v: 1, report: latest.s.label, key: latest.s.key, url: latest.u, teams: r.teams, players: r.players };
    await writeFile(OUT, JSON.stringify(out));
    parsed = { date: latest.s.key.slice(0, 10), players: r.players };
    console.log(`Wrote ${OUT}: ${r.entries.length} report lines, ${Object.keys(r.players).length} players tagged, ${r.teams.length} teams submitted.`);
    if (r.missing.length) console.log(`Unmatched: ${r.missing.join(", ")}`);
  } catch (e) {
    console.log(`Injury report skipped: ${e.message}`);
  }
  try {
    await history(snap, urls, parsed);
  } catch (e) {
    console.log(`Injury history skipped: ${e.message}`);
  }
}

main().catch((e) => {
  console.log(`Injury report skipped: ${e.message}`);
});
