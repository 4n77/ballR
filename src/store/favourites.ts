import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Side } from "./side";

/** A bookmarked pick: one side of one market at one line, with the fair price when it was saved. */
export interface Pick {
  key: string;
  sport: string;
  playerId: string;
  marketId: string;
  line: number;
  side: Side;
  odds: number;
  gameId: string;
  savedAt: string;
}

export const pickKey = (p: { playerId: string; marketId: string; line: number; side: Side }) => `${p.playerId}|${p.marketId}|${p.line}|${p.side}`;

interface Favourites {
  props: string[]; // legacy "<propId>|<side>", migrated to picks on the Favourites page
  players: string[];
  picks: Pick[];
  togglePick: (p: Omit<Pick, "key" | "savedAt">) => boolean; // true when now saved
  removePick: (key: string) => void;
  toggleProp: (propId: string, side: "over" | "under") => void;
  togglePlayer: (playerId: string) => void;
}

export const useFavourites = create<Favourites>()(
  persist(
    (set, get) => ({
      props: [],
      players: [],
      picks: [],
      togglePick: (p) => {
        const key = pickKey(p);
        const has = get().picks.some((x) => x.key === key);
        set({ picks: has ? get().picks.filter((x) => x.key !== key) : [{ ...p, key, savedAt: new Date().toISOString() }, ...get().picks] });
        return !has;
      },
      removePick: (key) => set({ picks: get().picks.filter((x) => x.key !== key) }),
      toggleProp: (propId, side) => {
        const key = `${propId}|${side}`;
        const has = get().props.includes(key);
        set({ props: has ? get().props.filter((k) => k !== key) : [...get().props, key] });
      },
      togglePlayer: (playerId) => {
        const has = get().players.includes(playerId);
        set({ players: has ? get().players.filter((p) => p !== playerId) : [...get().players, playerId] });
      },
    }),
    { name: "ballr.favourites", version: 2, migrate: (s) => ({ picks: [], ...(s as object) }) as unknown as Favourites },
  ),
);
