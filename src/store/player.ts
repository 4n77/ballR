import { create } from "zustand";
import { persist } from "zustand/middleware";
import { EMPTY_FILTER, type GameFilter, type Range } from "@/stats/engine";

export type ChartType = "bar" | "line";
/** Basketball: min, usg, fga, fg3a; NFL: min, tgt, car, att; both: dvp. See sportUi. */
export type Overlay = string;

export const OVERLAYS: { key: Overlay; label: string }[] = [
  { key: "min", label: "Minutes" },
  { key: "usg", label: "Usage %" },
  { key: "fga", label: "FGA" },
  { key: "fg3a", label: "3PA" },
  { key: "dvp", label: "Opp DvP rank" },
];

export interface ChartPreset {
  name: string;
  range: Range;
  type: ChartType;
  overlays: Overlay[];
}

/** Game filters per player. Kept for the session so Back returns to the same view. */
interface FilterState {
  byPlayer: Record<string, GameFilter>;
  patch: (playerId: string, p: Partial<GameFilter>) => void;
  reset: (playerId: string) => void;
}

export const useGameFilter = create<FilterState>((set) => ({
  byPlayer: {},
  patch: (id, p) => set((s) => ({ byPlayer: { ...s.byPlayer, [id]: { ...(s.byPlayer[id] ?? EMPTY_FILTER), ...p } } })),
  reset: (id) => set((s) => ({ byPlayer: { ...s.byPlayer, [id]: { ...EMPTY_FILTER, range: s.byPlayer[id]?.range ?? EMPTY_FILTER.range } } })),
}));

/** Chart settings and presets, saved on this device. */
interface ChartPrefs {
  type: ChartType;
  overlays: Overlay[];
  presets: ChartPreset[];
  teammateMinutes: number;
  /** Draw the opponents' defence against this stat on the chart. */
  def: boolean;
  set: (p: Partial<Pick<ChartPrefs, "type" | "overlays" | "teammateMinutes" | "def">>) => void;
  toggleOverlay: (o: Overlay) => void;
  savePreset: (p: ChartPreset) => void;
  deletePreset: (name: string) => void;
}

export const useChartPrefs = create<ChartPrefs>()(
  persist(
    (set, get) => ({
      type: "bar",
      overlays: [],
      presets: [],
      teammateMinutes: 15,
      def: false,
      set: (p) => set(p),
      toggleOverlay: (o) => {
        const has = get().overlays.includes(o);
        set({ overlays: has ? get().overlays.filter((x) => x !== o) : [...get().overlays, o] });
      },
      savePreset: (p) => set({ presets: [...get().presets.filter((x) => x.name !== p.name), p] }),
      deletePreset: (name) => set({ presets: get().presets.filter((x) => x.name !== name) }),
    }),
    {
      name: "ballr.chart", version: 2,
      // The distribution view was removed: anything saved on it opens as bars.
      migrate: (old) => {
        const o = (old ?? {}) as { type?: string; presets?: ChartPreset[] };
        const fix = (t?: string): ChartType => (t === "line" ? "line" : "bar");
        return { ...o, type: fix(o.type), presets: (o.presets ?? []).map((x) => ({ ...x, type: fix(x.type) })) } as unknown as ChartPrefs;
      },
      partialize: ({ type, overlays, presets, teammateMinutes, def }) => ({ type, overlays, presets, teammateMinutes, def }) },
  ),
);
