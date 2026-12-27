import { useEffect, useState } from "react";

/** Markets close at the start; 20 minutes later we treat a game as under way and drop it from the default view. */
export const STARTED_MS = 20 * 60e3;
/** How long a day's only game keeps that day in view once it has started. */
const ONLY_GAME_MS = 3 * 3600e3;

export const hasStarted = (startMs: number, now: number) => now >= startMs + STARTED_MS;

/** Group items by day, keeping time order. */
function byDay<T>(items: T[], start: (x: T) => number, day: (x: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const x of items.slice().sort((a, b) => start(a) - start(b))) m.set(day(x), [...(m.get(day(x)) ?? []), x]);
  return [...m.entries()];
}

/**
 * The day the board opens on: the first day with a game not yet under way. A day whose only game has started
 * stays in view while that game is likely still on. With nothing left, the last day.
 */
export function defaultDay<T>(items: T[], start: (x: T) => number, day: (x: T) => string, now = Date.now()): string | null {
  const days = byDay(items, start, day);
  const open = days.find(([, list]) => list.some((x) => !hasStarted(start(x), now)) || (list.length === 1 && now < start(list[0]) + ONLY_GAME_MS));
  return open?.[0] ?? days[days.length - 1]?.[0] ?? null;
}

/** Of one day's games, those still to start (20 minutes' grace); the day's only game always stays; all if every game has started. */
export function openGames<T>(dayItems: T[], start: (x: T) => number, now = Date.now()): T[] {
  if (dayItems.length <= 1) return dayItems;
  const up = dayItems.filter((x) => !hasStarted(start(x), now));
  return up.length ? up : dayItems;
}

/** The current time, refreshed every minute, so selections move on as games start. */
export function useNow(everyMs = 60e3) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), everyMs); return () => clearInterval(id); }, [everyMs]);
  return now;
}
