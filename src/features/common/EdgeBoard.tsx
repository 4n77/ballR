import { useState } from "react";
import { Link } from "react-router-dom";
import { Num, PANEL } from "@/components/ui";
import { cn } from "@/lib/cn";
import { PriceButton } from "./PriceButton";
import type { EdgeItem } from "./GameCard";

type Sort = "edge" | "chance" | "soon";
const MINS = [{ v: -0.03, l: "Near" }, { v: 0, l: "Any" }, { v: 0.02, l: "2%" }, { v: 0.05, l: "5%" }, { v: 0.1, l: "10%" }];

/**
 * Every priced outcome for the week, ranked. Opens on real edges; if there are none it opens on
 * prices within 3% of fair, so there is always something to watch.
 */
export function EdgeBoard({ items, groups, note }: { items: (EdgeItem & { group: string; t: number })[]; groups: readonly string[]; note: string }) {
  const positive = items.filter((e) => e.ev > 0);
  const [min, setMin] = useState(positive.length ? 0 : -0.03);
  const [group, setGroup] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("edge");
  const shown = items
    .filter((e) => (group == null || e.group === group) && e.ev >= min && (min < 0 || e.ev > 0))
    .sort((a, b) => sort === "edge" ? b.ev - a.ev : sort === "chance" ? b.p - a.p : a.t - b.t || b.ev - a.ev);
  const best = positive.reduce((m, e) => Math.max(m, e.ev), 0);
  const games = new Set(positive.map((e) => e.href.split("?")[0])).size;
  const maxEv = Math.max(0.1, ...shown.map((e) => Math.abs(e.ev)));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Tile k="Edges" v={String(positive.length)} sub={`of ${items.length} priced`} tone={positive.length ? "text-pos" : ""} />
        <Tile k="Best edge" v={best ? `+${(best * 100).toFixed(1)}%` : "-"} tone={best ? "text-pos" : ""} sub="at the typical price" />
        <Tile k="Games" v={String(games)} sub="with at least one" />
      </div>
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {[null, ...groups.filter((g) => items.some((e) => e.group === g))].map((g) => (
          <button key={g ?? "all"} onClick={() => setGroup(g)} className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", group === g ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2")}>{g ?? "All markets"}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-ink-3">
        <span className="flex items-center gap-1">
          Edge
          {MINS.map((x) => (
            <button key={x.v} onClick={() => setMin(x.v)} className={cn("h-7 rounded-md border px-2", min === x.v ? "border-accent text-accent" : "border-line text-ink-2")}>{x.l}</button>
          ))}
        </span>
        <span className="flex items-center gap-1">
          Sort
          {([["edge", "Edge"], ["chance", "Chance"], ["soon", "Soonest"]] as const).map(([v, l]) => (
            <button key={v} onClick={() => setSort(v)} className={cn("h-7 rounded-md border px-2", sort === v ? "border-accent text-accent" : "border-line text-ink-2")}>{l}</button>
          ))}
        </span>
      </div>
      {!positive.length && min >= 0 && <p className="rounded-lg border border-line bg-card-2 px-3 py-2 text-xs text-ink-2">No price beats the model this week. Pick Near to see the prices closest to fair.</p>}
      <section className={PANEL}>
        {shown.length ? (
          <ul>
            {shown.slice(0, 150).map((e) => (
              <li key={e.key} className="border-b border-line last:border-b-0">
                <Link to={e.href} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-card-2">
                  <span className="flex shrink-0 -space-x-1.5">{e.crests}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink">{e.label}</span>
                    <span className="block truncate text-[11px] text-ink-3">{e.sub}</span>
                    <span className="mt-1 flex items-center gap-2 text-[10px]">
                      <span className="text-ink-3">Model <Num className="text-ink-2">{`${Math.round(e.p * 100)}%`}</Num></span>
                      <span className="relative h-1.5 w-16 overflow-hidden rounded-full bg-card-3 sm:w-24">
                        <span className={cn("absolute inset-y-0 left-0 rounded-full", e.ev > 0 ? "bg-pos" : "bg-ink-3")} style={{ width: `${Math.min(100, (Math.abs(e.ev) / maxEv) * 100)}%` }} />
                      </span>
                      <Num className={e.ev > 0 ? "text-pos" : "text-ink-3"}>{`${e.ev > 0 ? "+" : ""}${(e.ev * 100).toFixed(1)}%`}</Num>
                    </span>
                  </span>
                  <PriceButton bet={e.bet} ev={e.ev} />
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="px-4 py-6 text-center text-sm text-ink-3">Nothing clears that edge right now.</p>}
      </section>
      <p className="text-[11px] leading-snug text-ink-3">{note} Tap a price to save it.</p>
    </div>
  );
}

function Tile({ k, v, sub, tone }: { k: string; v: string; sub?: string; tone?: string }) {
  return (
    <div className={cn(PANEL, "px-3 py-2")}>
      <div className="text-[10px] text-ink-3">{k}</div>
      <Num className={cn("block text-lg text-ink", tone)}>{v}</Num>
      {sub && <div className="truncate text-[10px] text-ink-3">{sub}</div>}
    </div>
  );
}
