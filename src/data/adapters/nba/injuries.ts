/**
 * The NBA's official injury report, from public/data/nba-injuries.json (scripts/build-injuries.mjs,
 * refreshed every 20 minutes by a workflow). Player keys are already the site's ids.
 */
import type { Injury, InjuryReport, InjuryStatus } from "@/data/types";
import { teamIdMap } from "./snapshot";

interface Raw {
  v: number;
  report: string;
  key: string; // "2026-12-21 17:30", Eastern time
  teams: string[];
  players: Record<string, [string, string]>;
}

const STATUSES: InjuryStatus[] = ["Out", "Doubtful", "Questionable", "Probable"];
const PARTS = new Set(("ankle knee foot feet hip hamstring calf groin back hand wrist finger thumb shoulder elbow achilles toe quad quadriceps " +
  "thigh adductor abdominal oblique rib ribs concussion concussion-like illness flu-like acl mcl meniscus neck head eye nose face shin heel " +
  "plantar pelvis pelvic lumbar spine core forearm chest tendon fibula tibia tibialis patella patellar patellofemoral pubalgia metatarsal " +
  "metacarpal rotator lisfranc orbital cervical soleus disc mouth jaw nasal sternum pectoral ac labrum leg").split(" "));

/** Medical terms shown as the body part. */
const ALIAS: Record<string, string> = {
  metatarsal: "Foot", plantar: "Foot", lisfranc: "Foot", pubalgia: "Groin", adductor: "Groin", patella: "Knee", patellar: "Knee",
  patellofemoral: "Knee", meniscus: "Knee", achilles: "Achilles", lumbar: "Back", spine: "Back", disc: "Back", fibula: "Leg", tibia: "Leg",
  tibialis: "Leg", rotator: "Shoulder", labrum: "Shoulder", ac: "Shoulder", orbital: "Eye", pelvic: "Hip", pelvis: "Hip", metacarpal: "Hand",
  cervical: "Neck", soleus: "Calf", nasal: "Face", jaw: "Face", sternum: "Chest", pectoral: "Chest", quadriceps: "Quad",
  "concussion-like": "Concussion", "flu-like": "Illness",
};

/** Absences that are not an injury. */
export const NOT_INJURY = new Set(["G League", "Personal", "Suspended", "Rest", "Coach", "Trade"]);

/** A stray word from the row above can lead a reason: keep what follows the category prefix. */
export const tidyReason = (r: string) => (/G League|Not With Team/i.test(r) ? r.slice(r.search(/G League|Not With Team/i)) : r.replace(/^.*Injury\/Illness\s*-\s*/i, "")).trim();

/** "Left Ankle; Sprain" -> "Ankle", "G League - Two-Way" -> "G League", "Personal Reasons" -> "Personal". */
export function shortReason(reason: string): string {
  const r = reason.trim();
  if (!r) return "";
  if (/G League/i.test(r)) return "G League";
  if (/coach/i.test(r)) return "Coach";
  if (/trade/i.test(r)) return "Trade";
  if (/personal|not with team/i.test(r)) return "Personal";
  if (/suspension/i.test(r)) return "Suspended";
  if (/recondition|return to competition/i.test(r)) return "Recondition";
  if (/^rest$|management/i.test(r)) return "Rest";
  const words = (r.split(";")[0] ?? r).split(/[\s/]+/).filter(Boolean);
  const part = words.find((w) => PARTS.has(w.toLowerCase().replace(/,$/, "")))?.replace(/,$/, "");
  // Only the condition survived (a word lost to the next row): no body part to show.
  if (!part) return "Injury";
  if (ALIAS[part.toLowerCase()]) return ALIAS[part.toLowerCase()];
  return part === part.toUpperCase() ? part : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
}

let raw0: Promise<Raw | null> | null = null;
const readRaw = () => (raw0 ??= fetch(`${import.meta.env.BASE_URL}data/nba-injuries.json`, { cache: "no-cache" })
  .then((r) => (r.ok ? (r.json() as Promise<Raw>) : null)).catch(() => null));

/** The report with team ids resolved by the given map (the snapshot's own, so it can be read while the snapshot builds). */
export async function readInjuryReport(tid: Map<number, string>): Promise<InjuryReport | null> {
  const raw = await readRaw();
  if (!raw?.players || !raw.key) return null;
  // A report is for that day's games: ignore one more than a day and a half old.
  const at = Date.parse(`${raw.key.replace(" ", "T")}:00-05:00`);
  if (!Number.isFinite(at) || Date.now() - at > 36 * 3600_000) return null;
  const players: Record<string, Injury> = {};
  for (const [id, [status, reason]] of Object.entries(raw.players)) {
    if (!STATUSES.includes(status as InjuryStatus)) continue;
    players[id] = { status: status as InjuryStatus, reason: tidyReason(reason), short: shortReason(tidyReason(reason)) };
  }
  // "2026-12-20 21:00" -> "20 Dec, 9:00pm ET"
  const [d, hm] = raw.key.split(" ");
  const [h, mi] = hm.split(":").map(Number);
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(d.slice(5, 7)) - 1];
  const label = `${Number(d.slice(8, 10))} ${mon}, ${h % 12 || 12}:${String(mi).padStart(2, "0")}${h < 12 ? "am" : "pm"} ET`;
  return { report: label, players, teams: (raw.teams ?? []).map((t) => tid.get(Number(t)) ?? t) };
}

let p: Promise<InjuryReport | null> | null = null;

export function getInjuryReport(): Promise<InjuryReport | null> {
  p ??= teamIdMap().then(readInjuryReport).catch(() => null);
  return p;
}

/** Every day's final report this season (scripts/build-injuries.mjs), by ET date. */
export interface ReportHistory {
  /** ET date -> player id -> [status, reason]; dates whose report could not be read are left out. */
  days: Map<string, Map<string, [InjuryStatus, string]>>;
}

let h: Promise<ReportHistory | null> | null = null;

export function getReportHistory(): Promise<ReportHistory | null> {
  h ??= fetch(`${import.meta.env.BASE_URL}data/nba-injury-history.json`, { cache: "no-cache" })
    .then((r) => (r.ok ? (r.json() as Promise<{ v: number; reasons: string[]; days: Record<string, [number, number, number][] | null> }>) : null))
    .then((raw) => {
      if (!raw?.days) return null;
      const days: ReportHistory["days"] = new Map();
      for (const [date, list] of Object.entries(raw.days)) {
        if (!list) continue;
        days.set(date, new Map(list.map(([pid, code, ri]) => [String(pid), [STATUSES[code] ?? "Out", tidyReason(raw.reasons[ri] ?? "")]])));
      }
      return { days };
    })
    .catch(() => null);
  return h;
}
