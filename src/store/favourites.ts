import { create } from "zustand";
import { persist } from "zustand/middleware";

interface Favourites {
  props: string[]; // "<propId>|<side>"
  players: string[];
  toggleProp: (propId: string, side: "over" | "under") => void;
  togglePlayer: (playerId: string) => void;
}

export const useFavourites = create<Favourites>()(
  persist(
    (set, get) => ({
      props: [],
      players: [],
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
    { name: "ballr.favourites", version: 1 },
  ),
);
