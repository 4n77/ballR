import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { OddsFormat } from "@/lib/format";
import { deviceTimeZone } from "@/lib/format";
import type { SportId } from "@/data/types";

interface SettingsState {
  theme: "dark" | "light";
  oddsFormat: OddsFormat;
  timeZone: string; // "auto" uses the device zone
  books: string[]; // enabled bookmakers; empty = all
  sport: SportId;
  view: "card" | "compact";
  /** The sport panel's order as the user dragged it; empty keeps the default. */
  sportOrder: string[];
  setSportOrder: (o: string[]) => void;
  setTheme: (t: "dark" | "light") => void;
  toggleTheme: () => void;
  setOddsFormat: (f: OddsFormat) => void;
  setTimeZone: (tz: string) => void;
  toggleBook: (id: string, all: string[]) => void;
  setSport: (s: SportId) => void;
  setView: (v: "card" | "compact") => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      theme: "dark",
      oddsFormat: "decimal",
      timeZone: "auto",
      books: [],
      sport: "nba",
      view: "card",
      sportOrder: [],
      setSportOrder: (sportOrder) => set({ sportOrder }),
      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set({ theme: get().theme === "dark" ? "light" : "dark" }),
      setOddsFormat: (oddsFormat) => set({ oddsFormat }),
      setTimeZone: (timeZone) => set({ timeZone }),
      toggleBook: (id, all) => {
        const current = get().books.length ? get().books : all;
        const next = current.includes(id) ? current.filter((b) => b !== id) : [...current, id];
        set({ books: next.length === all.length ? [] : next.length ? next : current });
      },
      setSport: (sport) => set({ sport }),
      setView: (view) => set({ view }),
    }),
    {
      name: "ballr.settings",
      version: 1,
      // The sport is not kept between visits: every visit opens on the NBA.
      partialize: ({ sport: _sport, ...rest }) => rest,
    },
  ),
);

export const useTimeZone = () => {
  const tz = useSettings((s) => s.timeZone);
  return tz === "auto" ? deviceTimeZone() : tz;
};
