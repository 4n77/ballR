import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Side = "over" | "under";

/** Over or under, shared by the feed and the player page so hit rates and prices agree everywhere. */
export const useSide = create<{ side: Side; setSide: (s: Side) => void; flip: () => void }>()(
  persist(
    (set, get) => ({
      side: "over",
      setSide: (side) => set({ side }),
      flip: () => set({ side: get().side === "over" ? "under" : "over" }),
    }),
    { name: "ballr.side", version: 1 },
  ),
);

/** Hit rate for a side from an over rate, at a half-point line (no pushes). */
export const sideRate = (overRate: number, side: Side) => (side === "over" ? overRate : 1 - overRate);
