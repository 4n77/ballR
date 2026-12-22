import { useMemo } from "react";
import { Empty, Skeleton } from "@/components/ui";
import { GROUPS } from "@/data/soccer/markets";
import { EdgeBoard } from "@/features/common/EdgeBoard";
import { edgeItems } from "./SoccerHome";
import { useSoccer } from "./common";

/** Every priced market across the week, ranked by edge over the typical book price. */
export function SoccerEdges() {
  const { data: w, loading, error } = useSoccer();
  const items = useMemo(() => (w ? edgeItems(w, w.fixtures) : []), [w]);
  if (error) return <Empty title="Couldn't load soccer" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-10" /><Skeleton className="h-96" /></div>;
  return (
    <div className="space-y-3 px-3 pt-3 pb-6">
      <h1 className="px-1 text-xl text-ink">Edges</h1>
      <EdgeBoard items={items} groups={GROUPS} note="Edge is the expected return at the typical bookmaker's price, so it is after their margin. Only markets the bookmakers in this feed price can show one: result, double chance, draw no bet, handicaps, goals, both teams to score, corners and red cards where offered. Cards, penalties, halves and player props are model only, on each match page." />
    </div>
  );
}
