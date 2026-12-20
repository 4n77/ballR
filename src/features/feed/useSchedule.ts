import { useMemo } from "react";
import { useFeed } from "@/store/feed";
import { useTimeZone } from "@/store/settings";
import type { Game, Slate } from "@/data/types";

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
  return useMemo(() => {
    const all = (slate?.games ?? []).slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const pick = new Set(picked);
    const chosen = all.filter((g) => pick.has(g.id));
    const first = all[0] ? localDay(all[0].startsAt, tz) : null;
    const games = chosen.length ? chosen : all.filter((g) => localDay(g.startsAt, tz) === first);
    const days = new Set(games.map((g) => localDay(g.startsAt, tz)));
    const label = days.size === 1 && games[0] ? dayHeading(games[0].startsAt, tz) : `${games.length} games`;
    return { all, games, gameIds: new Set(games.map((g) => g.id)), isDefault: !chosen.length, label };
  }, [slate, picked, tz]);
}
