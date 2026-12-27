export type OddsFormat = "decimal" | "american";

export function formatOdds(decimal: number, fmt: OddsFormat): string {
  if (fmt === "decimal") return decimal.toFixed(2);
  if (decimal >= 2) return `+${Math.round((decimal - 1) * 100)}`;
  return `${Math.round(-100 / (decimal - 1))}`;
}

export function formatLine(n: number) {
  return Number.isInteger(n) ? n.toFixed(0) : n.toFixed(1);
}

export function signed(n: number, digits = 1) {
  const v = n.toFixed(digits);
  return n > 0 ? `+${v}` : v;
}

export function pct(n: number, digits = 0) {
  return `${(n * 100).toFixed(digits)}%`;
}

export function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function tipOff(iso: string, tz: string) {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-AU", { weekday: "short", timeZone: tz }).format(d);
  const time = new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", timeZone: tz })
    .format(d)
    .replace(" ", "")
    .toLowerCase();
  return `${day} ${time}`;
}

export function shortDate(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: tz }).format(new Date(iso));
}

export function timeOnly(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", timeZone: tz })
    .format(new Date(iso))
    .replace(" ", "")
    .toLowerCase();
}

export function dayKey(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
}

export function relTime(iso: string) {
  const diff = Date.now() - Date.parse(iso);
  const m = Math.round(diff / 60000);
  if (m < 60) return `${Math.max(1, m)}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function initials(name: string) {
  return name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
}

export function shortName(name: string) {
  const [first, ...rest] = name.split(" ");
  return `${first[0]}. ${rest.join(" ")}`;
}

export function dayMonth(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "numeric", timeZone: tz }).format(new Date(iso));
}

/** When something next happens, as people say it: "Tonight 7:30pm", "Tomorrow 3:00am", "Sunday 11:30pm", "Next Sunday 2:00am", "Sat 10 Jan". */
export function whenNext(iso: string, tz: string, now = new Date()) {
  const d = new Date(iso);
  const time = timeOnly(iso, tz);
  const days = Math.round((Date.parse(`${dayKey(iso, tz)}T12:00:00Z`) - Date.parse(`${dayKey(now.toISOString(), tz)}T12:00:00Z`)) / 86_400_000);
  const weekday = new Intl.DateTimeFormat("en-AU", { weekday: "long", timeZone: tz }).format(d);
  if (days <= 0) return `${Number(new Intl.DateTimeFormat("en-AU", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(d)) >= 17 ? "Tonight" : "Today"} ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  if (days < 7) return `${weekday} ${time}`;
  if (days < 14) return `Next ${weekday} ${time}`;
  return new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(d);
}

/** One of a plural group name: "receivers" to "receiver", "defensive linemen" to "defensive lineman". */
export function oneOf(plural: string) {
  return plural.endsWith("men") ? plural.slice(0, -3) + "man" : plural.endsWith("s") ? plural.slice(0, -1) : plural;
}
