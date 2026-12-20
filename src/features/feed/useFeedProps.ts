import { useMemo } from "react";
import { useFeed, type SortKey } from "@/store/feed";
import { useMarkets } from "@/data/hooks";
import type { Prop, Slate } from "@/data/types";

const gradeGroup = (g: string) => (g.startsWith("A") ? "A" : g.startsWith("B") ? "B" : g.startsWith("C") ? "C" : "D/F");

export function sortProps(list: Prop[], sort: SortKey, slate: Slate) {
  const start = Object.fromEntries(slate.games.map((g) => [g.id, g.startsAt]));
  const arr = list.slice();
  switch (sort) {
    case "edge": return arr.sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge));
    case "hit": return arr.sort((a, b) => b.hits - a.hits || b.edge - a.edge);
    case "grade": return arr.sort((a, b) => b.oppRank - a.oppRank || b.hits - a.hits);
    case "odds": return arr.sort((a, b) => b.over - a.over);
    case "time": return arr.sort((a, b) => start[a.gameId].localeCompare(start[b.gameId]));
    case "name": return arr.sort((a, b) => slate.players[a.playerId].name.localeCompare(slate.players[b.playerId].name));
  }
}

export function useFeedProps(slate: Slate | null) {
  const { market, games, sort, minHits, grades, lean } = useFeed();
  const { visible } = useMarkets();
  return useMemo(() => {
    if (!slate) return [];
    const allowed = new Set(market === "multi" ? visible.map((m) => m.id) : [market]);
    const gameSet = new Set(games);
    const list = slate.props.filter(
      (p) =>
        allowed.has(p.marketId) &&
        (!gameSet.size || gameSet.has(p.gameId)) &&
        p.hits >= minHits &&
        (!grades.length || grades.includes(gradeGroup(p.grade))) &&
        (lean === "any" || p.lean === lean),
    );
    return sortProps(list, sort, slate);
  }, [slate, market, games, sort, minHits, grades, lean, visible]);
}

export function activeFilterCount() {
  const { minHits, grades, lean } = useFeed.getState();
  return (minHits ? 1 : 0) + (grades.length ? 1 : 0) + (lean !== "any" ? 1 : 0);
}
