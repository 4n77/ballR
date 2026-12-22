import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Empty, Num, PANEL, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import { GROUPS, edges, type MarketGroup } from "@/data/soccer/markets";
import { Crest, EdgeTag, clubName, modelFor, useOdds, useSoccer } from "./common";

/** Every priced market across the week where the model beats the typical book price. */
export function SoccerEdges() {
  const { data: w, loading, error } = useSoccer();
  const tz = useTimeZone();
  const odds = useOdds();
  const [group, setGroup] = useState<MarketGroup | null>(null);
  const [min, setMin] = useState(0);
  const rows = useMemo(() => (w ? w.fixtures.flatMap((f) => edges(modelFor(w, f)).map((e) => ({ f, ...e }))).sort((a, b) => b.o.ev! - a.o.ev!) : []), [w]);
  const shown = rows.filter((r) => (group == null || r.market.group === group) && r.o.ev! >= min);

  if (error) return <Empty title="Couldn't load soccer" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-10" /><Skeleton className="h-96" /></div>;

  return (
    <div className="space-y-3 px-3 pt-3 pb-6">
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {[null, ...GROUPS.filter((g) => rows.some((r) => r.market.group === g))].map((g) => (
          <button key={g ?? "all"} onClick={() => setGroup(g)}
            className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", group === g ? "border-accent text-accent" : "border-line-2 text-ink-2")}>
            {g ?? "All markets"}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5 text-xs text-ink-3">
        Edge at least
        {[0, 0.02, 0.05, 0.1].map((x) => (
          <button key={x} onClick={() => setMin(x)} className={cn("h-7 rounded-md border px-2", min === x ? "border-accent text-accent" : "border-line text-ink-2")}>
            {x ? `${x * 100}%` : "Any"}
          </button>
        ))}
      </div>
      <section className={PANEL}>
        {shown.length ? (
          <ul>
            {shown.slice(0, 150).map(({ f, market, o }) => (
              <li key={`${f.id}-${market.id}-${o.key}`} className="border-b border-line last:border-b-0">
                <Link to={`/soccer/match/${f.id}?m=${market.group}`} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-card-2">
                  <span className="flex -space-x-1.5"><Crest w={w} id={f.h} size={22} /><Crest w={w} id={f.a} size={22} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink">{o.label}</span>
                    <span className="block truncate text-xs text-ink-3">{market.title} · {clubName(w.teams.get(f.h)?.name ?? "")} v {clubName(w.teams.get(f.a)?.name ?? "")} · {tipOff(new Date(f.t * 1000).toISOString(), tz)}</span>
                  </span>
                  <span className="text-right">
                    <Num className="block text-sm text-ink">{odds(o.book!.best)}</Num>
                    <span className="block max-w-[80px] truncate text-[10px] text-ink-3">{o.book!.by}</span>
                  </span>
                  <span className="w-11 text-right text-xs text-ink-2"><Num>{`${Math.round(o.p * 100)}%`}</Num></span>
                  <EdgeTag ev={o.ev!} />
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="px-4 py-6 text-center text-sm text-ink-3">Nothing clears that edge right now.</p>}
      </section>
      <p className="text-[11px] leading-snug text-ink-3">
        Edge is the expected return at the typical bookmaker's price, so it is after their margin. Only markets the bookmakers in this feed price can show one: result, double chance, draw no bet, handicaps, goals, both teams to score, corners and red cards where offered. Cards, penalties, halves and player props are model only, on each match page.
      </p>
    </div>
  );
}
