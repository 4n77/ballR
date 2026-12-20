/**
 * NBA weeks follow the US schedule: Monday to Sunday, by the game's date in US Eastern time.
 * Days are plain yyyy-mm-dd strings so they compare and sort as text.
 */
const ET = "America/New_York";
const DAY = 86_400_000;
const etFmt = new Intl.DateTimeFormat("en-CA", { timeZone: ET });

/** The US Eastern calendar day of an instant. */
export const usDay = (iso: string | number | Date) => etFmt.format(new Date(iso));

const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
export const addDays = (day: string, n: number) => new Date(noon(day) + n * DAY).toISOString().slice(0, 10);
/** Monday = 0 ... Sunday = 6. */
export const weekday = (day: string) => (new Date(noon(day)).getUTCDay() + 6) % 7;
export const mondayOf = (day: string) => addDays(day, -weekday(day));
export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-AU", { ...o, timeZone: "UTC" });
const wdFmt = fmt({ weekday: "short" });
const dmFmt = fmt({ day: "numeric", month: "short" });
export const dayName = (day: string) => wdFmt.format(new Date(noon(day)));
export const dayNum = (day: string) => Number(day.slice(8, 10));
export const dayMonthLabel = (day: string) => dmFmt.format(new Date(noon(day)));
/** "21-27 Dec" or "28 Dec-3 Jan". */
export function weekLabel(monday: string) {
  const end = addDays(monday, 6);
  return monday.slice(5, 7) === end.slice(5, 7) ? `${dayNum(monday)}-${dayMonthLabel(end)}` : `${dayMonthLabel(monday)}-${dayMonthLabel(end)}`;
}
