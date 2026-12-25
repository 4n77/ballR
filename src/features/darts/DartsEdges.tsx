import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Empty, Num, PANEL, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import { PriceButton } from "@/features/common/PriceButton";
import { strength } from "@/features/common/GameCard";
import { edgeItems } from "./DartsHome";
import { useDarts } from "./common";

/** Match-winner prices against the model, best edge for the odds first. */
export function DartsEdges() {
  const { data: w, loading, error } = useDarts();
  const tz = useTimeZone();
  const rows = useMemo(() => (w ? edgeItems(w, w.fixtures).sort((a, b) => strength(b) - strength(a)) : []), [w]);
  if (error) return <Empty title="Couldn't load darts" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-10" /><Skeleton className="h-96" /></div>;
  return (
    <div className="mx-auto max-w-3xl space-y-3 px-3 pt-3 pb-6">
      <div className="px-1">
        <h1 className="text-xl text-ink">Darts edges</h1>
        <p className="text-xs text-ink-3">Every priced outcome in the coming matches against the model. Green beats fair.</p>
      </div>
      {!rows.length ? <Empty title="No prices yet" body="Books price darts a day or two before each match." /> : (
        <ul className={cn(PANEL, "divide-y divide-line")}>
          {rows.map((e) => (
            <li key={e.key}>
              <Link to={e.href} className="flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-card-2">
                <span className="flex shrink-0 -space-x-1.5">{e.crests}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{e.label}</span>
                  <span className="block truncate text-[11px] text-ink-3">{e.sub} · {tipOff(new Date(e.t * 1000).toISOString(), tz)}</span>
                  <span className="mt-0.5 flex gap-2 text-[11px] text-ink-3">
                    <span><Num className="text-ink">{`${Math.round(e.p * 100)}%`}</Num> chance</span>
                    <span>fair <Num className="text-ink-2">{(1 / e.p).toFixed(2)}</Num></span>
                    <span>edge <Num className={e.ev > 0 ? "text-pos" : "text-ink-3"}>{`${e.ev > 0 ? "+" : ""}${(e.ev * 100).toFixed(1)}%`}</Num></span>
                  </span>
                </span>
                <PriceButton bet={e.bet} ev={e.ev} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="px-1 text-[11px] leading-snug text-ink-3">The books in the feed price the match winner for darts. The model's chance leans mostly on those prices, so big edges are rare: the ones here come from ELO and recent averages disagreeing with the market.</p>
    </div>
  );
}
