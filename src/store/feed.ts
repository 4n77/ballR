import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SortKey = "edge" | "l5" | "l10" | "l20" | "szn" | "h2h" | "grade" | "diff" | "streak" | "odds" | "time" | "name";
export type RateWindow = "l5" | "l10" | "l20" | "szn";

export interface FeedFilters {
  teams: string[];
  positions: string[];
  oddsMin: number | null; // fair over price, decimal
  oddsMax: number | null;
  minRate: number; // 0 to 1, in rateWindow
  rateWindow: RateWindow;
  grades: string[]; // A, B, C, D/F
  lean: "any" | "over" | "under";
  teammateOut: boolean;
}

export const EMPTY_FEED_FILTERS: FeedFilters = {
  teams: [], positions: [], oddsMin: null, oddsMax: null, minRate: 0, rateWindow: "l10", grades: [], lean: "any", teammateOut: false,
};

export interface FeedPreset {
  name: string;
  market: string;
  sort: SortKey;
  filters: FeedFilters;
}

interface FeedState extends FeedFilters {
  market: string; // "multi" or a market id
  /** US date (yyyy-mm-dd) being viewed; null = the next game day. */
  day: string | null;
  /** Show every game in the viewed day's week instead of one day. */
  allWeek: boolean;
  games: string[]; // selected game ids within the day or week; empty = all
  sort: SortKey;
  view: "cards" | "table";
  presets: FeedPreset[];
  setMarket: (m: string) => void;
  setGames: (g: string[]) => void;
  setDay: (day: string | null, allWeek?: boolean) => void;
  setSort: (s: SortKey) => void;
  setView: (v: "cards" | "table") => void;
  setFilter: (f: Partial<FeedFilters>) => void;
  resetFilters: () => void;
  savePreset: (name: string) => void;
  applyPreset: (name: string) => void;
  deletePreset: (name: string) => void;
}

export const filtersOf = (s: FeedFilters): FeedFilters => ({
  teams: s.teams, positions: s.positions, oddsMin: s.oddsMin, oddsMax: s.oddsMax, minRate: s.minRate,
  rateWindow: s.rateWindow, grades: s.grades, lean: s.lean, teammateOut: s.teammateOut,
});

export function filterCount(s: FeedFilters) {
  return (s.teams.length ? 1 : 0) + (s.positions.length ? 1 : 0) + (s.oddsMin !== null || s.oddsMax !== null ? 1 : 0) +
    (s.minRate ? 1 : 0) + (s.grades.length ? 1 : 0) + (s.lean !== "any" ? 1 : 0) + (s.teammateOut ? 1 : 0);
}

/** Feed state. Filters live for the session so Back returns to the same board; view and presets are saved. */
export const useFeed = create<FeedState>()(
  persist(
    (set, get) => ({
      ...EMPTY_FEED_FILTERS,
      market: "multi",
      day: null,
      allWeek: false,
      games: [],
      sort: "edge",
      view: "cards",
      presets: [],
      setMarket: (market) => set({ market }),
      setGames: (games) => set({ games }),
      setDay: (day, allWeek = false) => set({ day, allWeek, games: [] }),
      setSort: (sort) => set({ sort }),
      setView: (view) => set({ view }),
      setFilter: (f) => set(f),
      resetFilters: () => set(EMPTY_FEED_FILTERS),
      savePreset: (name) => {
        const s = get();
        set({ presets: [...s.presets.filter((p) => p.name !== name), { name, market: s.market, sort: s.sort, filters: filtersOf(s) }] });
      },
      applyPreset: (name) => {
        const p = get().presets.find((x) => x.name === name);
        if (p) set({ ...EMPTY_FEED_FILTERS, ...p.filters, market: p.market, sort: p.sort });
      },
      deletePreset: (name) => set({ presets: get().presets.filter((p) => p.name !== name) }),
    }),
    { name: "ballr.feed", version: 1, partialize: (s) => ({ view: s.view, presets: s.presets }) },
  ),
);
