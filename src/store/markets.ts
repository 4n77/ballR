import { create } from "zustand";
import { persist } from "zustand/middleware";

interface MarketPrefs {
  /** Per sport: ordered market ids and hidden ids. Empty order means default order. */
  order: Record<string, string[]>;
  hidden: Record<string, string[]>;
  save: (sport: string, order: string[], hidden: string[]) => void;
}

export const useMarketPrefs = create<MarketPrefs>()(
  persist(
    (set) => ({
      order: {},
      hidden: {},
      save: (sport, order, hidden) =>
        set((s) => ({ order: { ...s.order, [sport]: order }, hidden: { ...s.hidden, [sport]: hidden } })),
    }),
    { name: "ballr.markets", version: 1 },
  ),
);
