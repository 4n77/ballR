import { useMemo } from "react";
import { useFeed } from "@/store/feed";
import { mondayOf, usDay } from "@/lib/week";
import type { Game, Slate } from "@/data/types";

export interface Schedule {
  /** Games by US date, in time order. */
  byDay: Map<string, Game[]>;
  /** Days that have games, sorted. */
  days: string[];
  /** Mondays of the weeks that have games. */
  weeks: string[];
  /** Day in view (the next game day unless one was picked). */
  day: string;
  monday: string;
  allWeek: boolean;
  /** Games in the day or week in view. */
  games: Game[];
  /** Ids the board shows: the picked games in view, or all of them. */
  gameIds: Set<string>;
}

/** The day or week the board is looking at, on the US Monday-to-Sunday schedule. */
export function useSchedule(slate: Slate | null): Schedule {
  const day = useFeed((s) => s.day);
  const allWeek = useFeed((s) => s.allWeek);
  const picked = useFeed((s) => s.games);
  return useMemo(() => {
    const byDay = new Map<string, Game[]>();
    for (const g of slate?.games ?? []) {
      const d = usDay(g.startsAt);
      byDay.set(d, [...(byDay.get(d) ?? []), g]);
    }
    const days = [...byDay.keys()].sort();
    const active = day && byDay.has(day) ? day : days[0] ?? usDay(Date.now());
    const monday = mondayOf(active);
    const weeks = [...new Set(days.map(mondayOf))];
    const games = allWeek ? (slate?.games ?? []).filter((g) => mondayOf(usDay(g.startsAt)) === monday) : byDay.get(active) ?? [];
    const inView = new Set(games.map((g) => g.id));
    const chosen = picked.filter((id) => inView.has(id));
    return { byDay, days, weeks, day: active, monday, allWeek, games, gameIds: chosen.length ? new Set(chosen) : inView };
  }, [slate, day, allWeek, picked]);
}
