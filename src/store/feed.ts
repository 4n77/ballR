import { create } from "zustand";

export type SortKey = "edge" | "hit" | "grade" | "odds" | "time" | "name";

interface FeedState {
  market: string; // "multi" or a market id
  games: string[]; // selected game ids; empty = all
  sort: SortKey;
  minHits: number;
  grades: string[]; // grade groups: A, B, C, D/F
  lean: "any" | "over" | "under";
  setMarket: (m: string) => void;
  setGames: (g: string[]) => void;
  setSort: (s: SortKey) => void;
  setFilter: (f: Partial<Pick<FeedState, "minHits" | "grades" | "lean">>) => void;
  resetFilters: () => void;
}

export const useFeed = create<FeedState>((set) => ({
  market: "multi",
  games: [],
  sort: "edge",
  minHits: 0,
  grades: [],
  lean: "any",
  setMarket: (market) => set({ market }),
  setGames: (games) => set({ games }),
  setSort: (sort) => set({ sort }),
  setFilter: (f) => set(f),
  resetFilters: () => set({ minHits: 0, grades: [], lean: "any" }),
}));
