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
    <section className="mt-8 border-t border-line pt-5 pb-6">
      <div className="flex items-center justify-between px-4">
        <div className="flex items-baseline gap-2">
          <h3 className="text-2xl text-ink">Season averages</h3>
          <span className="label">{avg.games} games</span>
        </div>
        <Segmented size="sm" value={season} onChange={setSeason} options={[{ value: "2026", label: "2026" }, { value: "2025", label: "2025" }]} />
      </div>
      <div className="no-scrollbar mt-4 flex snap-x overflow-x-auto border-y border-line">
        {adapter.stats.map((s) => {
          const v = avg.stats[s.key];
          const on = highlight.has(s.key);
          return (
            <div
              key={s.key}
              className={cn(
                "relative flex w-[96px] shrink-0 snap-start flex-col border-r border-line px-4 py-3",
                on && "bg-card",
              )}
            >
              {on && <span className="absolute inset-x-0 top-0 h-0.5 bg-accent" />}
              <span className={cn("text-xs", on ? "text-accent" : "text-ink-3")}>{s.label}</span>
              <span className="mt-1 text-xl text-ink">{v === undefined ? "-" : <Num>{v.toFixed(s.key === "min" ? 1 : v >= 10 ? 1 : 2)}</Num>}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
