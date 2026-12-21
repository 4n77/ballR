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
const SIDES = /^(left|right|bilateral|mid|lower|upper)$/i;
const PARTS = new Set(("ankle knee foot feet hip hamstring calf groin back hand wrist finger thumb shoulder elbow achilles toe quad quadriceps " +
  "thigh adductor abdominal oblique rib ribs concussion illness acl mcl meniscus neck head eye nose face shin heel plantar pelvis " +
  "lumbar spine core forearm chest tendon fibula tibia patella pubalgia metatarsal").split(" "));

/** Medical terms shown as the body part. */
const ALIAS: Record<string, string> = { metatarsal: "Foot", plantar: "Foot", pubalgia: "Groin", adductor: "Groin", patella: "Knee", meniscus: "Knee", achilles: "Achilles", lumbar: "Back", spine: "Back", fibula: "Leg", tibia: "Leg" };

/** "Left Ankle; Sprain" -> "Ankle", "G League - Two-Way" -> "G League", "Personal Reasons" -> "Personal". */
export function shortReason(reason: string): string {
  const r = reason.trim();
  if (!r) return "";
  if (/^G League/i.test(r)) return "G League";
  if (/personal|not with team/i.test(r)) return "Personal";
  if (/suspension/i.test(r)) return "Suspended";
  if (/recondition/i.test(r)) return "Recondition";
  if (/^rest$|injury management/i.test(r)) return "Rest";
  const words = (r.split(";")[0] ?? r).split(/[\s/]+/).filter(Boolean);
  const part = words.find((w) => PARTS.has(w.toLowerCase())) ?? words.find((w) => !SIDES.test(w) && !/^\d/.test(w)) ?? words[0];
  if (ALIAS[part.toLowerCase()]) return ALIAS[part.toLowerCase()];
  return part === part.toUpperCase() ? part : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
}

let p: Promise<InjuryReport | null> | null = null;

export function getInjuryReport(): Promise<InjuryReport | null> {
  p ??= fetch(`${import.meta.env.BASE_URL}data/nba-injuries.json`, { cache: "no-cache" })
    .then((r) => (r.ok ? (r.json() as Promise<Raw>) : null))
    .then(async (raw) => {
      if (!raw?.players || !raw.key) return null;
      // A report is for that day's games: ignore one more than a day and a half old.
      const at = Date.parse(`${raw.key.replace(" ", "T")}:00-05:00`);
      if (!Number.isFinite(at) || Date.now() - at > 36 * 3600_000) return null;
      const players: Record<string, Injury> = {};
      for (const [id, [status, reason]] of Object.entries(raw.players)) {
        if (!STATUSES.includes(status as InjuryStatus)) continue;
        players[id] = { status: status as InjuryStatus, reason, short: shortReason(reason) };
      }
      const tid = await teamIdMap();
      // "2026-12-20 21:00" -> "20 Dec, 9:00pm ET"
      const [d, hm] = raw.key.split(" ");
      const [h, mi] = hm.split(":").map(Number);
      const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(d.slice(5, 7)) - 1];
      const label = `${Number(d.slice(8, 10))} ${mon}, ${h % 12 || 12}:${String(mi).padStart(2, "0")}${h < 12 ? "am" : "pm"} ET`;
      return { report: label, players, teams: (raw.teams ?? []).map((t) => tid.get(Number(t)) ?? t) };
    })
    .catch(() => null);
  return p;
}
