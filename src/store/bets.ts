import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * A bookmark: one outcome of one market, with the price and book when saved. Game markets in soccer
 * and the NHL, player props there (at the model's fair price), and racing runners.
 */
export interface SavedBet {
  key: string;
  sport: "soccer" | "nhl" | "racing" | "darts";
  game: number;
  /** Kick-off or puck drop, unix seconds. */
  t: number;
  market: string;
  marketTitle: string;
  outcome: string;
  label: string;
  /** Home and away team ids. */
  h: number;
  a: number;
  price: number;
  book: string;
  /** Model chance when saved. */
  p: number;
  savedAt: string;
  /** Where the bookmark opens, when it isn't the game's markets tab. */
  href?: string;
  /** Second line, when it isn't the two teams (a race name, a player prop's match). */
  sub?: string;
}

export const betKey = (b: Pick<SavedBet, "sport" | "game" | "market" | "outcome">) => `${b.sport}|${b.game}|${b.market}|${b.outcome}`;

interface Bets {
  bets: SavedBet[];
  toggle: (b: Omit<SavedBet, "key" | "savedAt">) => boolean;
  remove: (key: string) => void;
}

export const useBets = create<Bets>()(
  persist(
    (set, get) => ({
      bets: [],
      toggle: (b) => {
        const key = betKey(b);
        const has = get().bets.some((x) => x.key === key);
        set({ bets: has ? get().bets.filter((x) => x.key !== key) : [{ ...b, key, savedAt: new Date().toISOString() }, ...get().bets] });
        return !has;
      },
      remove: (key) => set({ bets: get().bets.filter((x) => x.key !== key) }),
    }),
    { name: "ballr.bets", version: 1 },
  ),
);
