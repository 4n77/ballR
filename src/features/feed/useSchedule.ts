import { useMemo } from "react";
import { useFeed } from "@/store/feed";
import { useTimeZone } from "@/store/settings";
import type { Game, Slate } from "@/data/types";
import { defaultDay, hasStarted, openGames, useNow } from "@/lib/schedule";

/** Calendar day of an instant in the viewer's time zone, as yyyy-mm-dd. */
export const localDay = (iso: string, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));

/** "Mon, 21 Dec" in the viewer's time zone. */
export const dayHeading = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(new Date(iso));

export interface Schedule {
  /** Every upcoming game in the data (this week and next on the US schedule), in time order. */
  all: Game[];
  /** Games the board shows: the picked ones, or the next game day when nothing is picked. */
  games: Game[];
  gameIds: Set<string>;
  /** True when nothing is picked and the board falls back to the next game day. */
  isDefault: boolean;
  /** Short description of what is in view, e.g. "Mon, 21 Dec" or "19 games". */
  label: string;
}

export function useSchedule(slate: Slate | null): Schedule {
  const picked = useFeed((s) => s.games);
  const tz = useTimeZone();
  const now = useNow();
  return useMemo(() => {
    const all = (slate?.games ?? []).slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const t = (g: Game) => Date.parse(g.startsAt);
    const day = (g: Game) => localDay(g.startsAt, tz);
    const perDay = new Map<string, number>();
    for (const g of all) perDay.set(day(g), (perDay.get(day(g)) ?? 0) + 1);
    // Picked games drop off 20 minutes after the start (markets have closed), unless one is its day's only game.
    const pick = new Set(picked);
    const chosen = all.filter((g) => pick.has(g.id) && (!hasStarted(t(g), now) || perDay.get(day(g)) === 1));
    // Nothing picked (or everything picked has started): every open game on the next day that has one.
    const first = defaultDay(all, t, day, now);
    const games = chosen.length ? chosen : openGames(all.filter((g) => day(g) === first), t, now);
    const days = new Set(games.map(day));
    const label = days.size === 1 && games[0] ? dayHeading(games[0].startsAt, tz) : `${games.length} games`;
    return { all, games, gameIds: new Set(games.map((g) => g.id)), isDefault: !chosen.length, label };
  }, [slate, picked, tz, now]);
}
