import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Context, Reply } from "./brain";

export interface Msg { id: number; from: "me" | "rts"; text?: string; reply?: Reply }

interface RtsState {
  /** Closed for good on this device until switched back on in Settings. */
  hidden: boolean;
  open: boolean;
  busy: boolean;
  msgs: Msg[];
  ctx: Context;
  setHidden: (h: boolean) => void;
  setOpen: (o: boolean) => void;
  push: (m: Omit<Msg, "id">) => void;
  set: (p: Partial<Pick<RtsState, "busy" | "ctx">>) => void;
  clear: () => void;
}

let seq = 1;
export const useRts = create<RtsState>()(
  persist(
    (set) => ({
      hidden: false,
      open: false,
      busy: false,
      msgs: [],
      ctx: {},
      setHidden: (hidden) => set({ hidden, open: false }),
      setOpen: (open) => set({ open }),
      push: (m) => set((s) => ({ msgs: [...s.msgs, { ...m, id: seq++ }].slice(-60) })),
      set: (p) => set(p),
      clear: () => set({ msgs: [], ctx: {} }),
    }),
    { name: "rts.assistant", version: 1, partialize: ({ hidden }) => ({ hidden }) },
  ),
);
