import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface SlipLeg {
  propId: string;
  side: "over" | "under";
  book: string;
  line: number;
  odds: number;
  stake: number;
  addedAt: string;
}

interface SlipState {
  legs: SlipLeg[];
  mode: "single" | "multi";
  multiStake: number;
  add: (leg: Omit<SlipLeg, "stake" | "addedAt">) => void;
  remove: (propId: string) => void;
  has: (propId: string) => SlipLeg | undefined;
  setStake: (propId: string, stake: number) => void;
  setMultiStake: (n: number) => void;
  setMode: (m: "single" | "multi") => void;
  clear: () => void;
}

export const useSlip = create<SlipState>()(
  persist(
    (set, get) => ({
      legs: [],
      mode: "single",
      multiStake: 10,
      add: (leg) => {
        const others = get().legs.filter((l) => l.propId !== leg.propId);
        set({ legs: [...others, { ...leg, stake: 10, addedAt: new Date().toISOString() }] });
      },
      remove: (propId) => set({ legs: get().legs.filter((l) => l.propId !== propId) }),
      has: (propId) => get().legs.find((l) => l.propId === propId),
      setStake: (propId, stake) => set({ legs: get().legs.map((l) => (l.propId === propId ? { ...l, stake } : l)) }),
      setMultiStake: (multiStake) => set({ multiStake }),
      setMode: (mode) => set({ mode }),
      clear: () => set({ legs: [] }),
    }),
    { name: "ballr.slip", version: 1 },
  ),
);
