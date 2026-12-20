import { useState } from "react";
import { Num, Segmented } from "@/components/ui";
import { useAdapter } from "@/data/hooks";
import { cn } from "@/lib/cn";
import type { MarketDef, PlayerDetail } from "@/data/types";

export function AveragesCarousel({ data, market }: { data: PlayerDetail; market: MarketDef }) {
  const adapter = useAdapter();
  const [season, setSeason] = useState<"2026" | "2025">("2026");
  const avg = data.averages[season];
  const highlight = new Set(
    market.id === "pra" ? ["pts", "reb", "ast"]
      : market.id === "pa" ? ["pts", "ast"]
      : market.id === "pr" ? ["pts", "reb"]
      : market.id === "ra" ? ["reb", "ast"]
      : market.id === "sb" ? ["stl", "blk"]
      : [market.primaryStat],
  );
  return (
    <section className="border-t border-line bg-raised pt-4 pb-5">
      <div className="flex items-center justify-between px-4">
        <div className="flex items-baseline gap-2">
          <h3 className="text-base text-ink">Season averages</h3>
          <span className="label">{avg.games} games</span>
        </div>
        <Segmented size="sm" value={season} onChange={setSeason} options={[{ value: "2026", label: "2026" }, { value: "2025", label: "2025" }]} />
      </div>
      <div className="no-scrollbar mt-3 flex snap-x gap-2 overflow-x-auto px-4">
        {adapter.stats.map((s) => {
          const v = avg.stats[s.key];
          const on = highlight.has(s.key);
          return (
            <div
              key={s.key}
              className={cn(
                "flex w-[104px] shrink-0 snap-start flex-col rounded-md border px-3 py-2.5",
                on ? "border-accent bg-accent-soft" : "border-line bg-card",
              )}
            >
              <span className={cn("text-xs", on ? "text-accent" : "text-ink-3")}>{s.label}</span>
              <span className="mt-1 text-xl text-ink">{v === undefined ? "-" : <Num>{v.toFixed(s.key === "min" ? 1 : v >= 10 ? 1 : 2)}</Num>}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
