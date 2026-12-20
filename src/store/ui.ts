import { create } from "zustand";

/** Transient UI state shared across screens (not persisted). */
interface UiState {
  sheet: null | "sport" | "markets" | "filter" | "sort" | "games" | "cheatsheet";
  open: (s: UiState["sheet"]) => void;
  close: () => void;
  toast: string | null;
  showToast: (msg: string) => void;
}

let timer: ReturnType<typeof setTimeout> | undefined;

export const useUi = create<UiState>((set) => ({
  sheet: null,
  open: (sheet) => set({ sheet }),
  close: () => set({ sheet: null }),
  toast: null,
  showToast: (toast) => {
    clearTimeout(timer);
    set({ toast });
    timer = setTimeout(() => set({ toast: null }), 1800);
  },
}));
