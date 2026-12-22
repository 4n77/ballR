import { useState } from "react";
import { Num, PANEL, Segmented } from "@/components/ui";
import { useAdapter } from "@/data/hooks";
import { cn } from "@/lib/cn";
import type { MarketDef, PlayerDetail } from "@/data/types";
import { POS_STATS } from "@/data/adapters/nfl/markets";

export function AveragesCarousel({ data, market }: { data: PlayerDetail; market: MarketDef }) {
  const adapter = useAdapter();
  const [season, setSeason] = useState<"szn" | "l10">("szn");
  const avg = data.averages[season];
  const highlight = new Set(
    market.id === "pra" ? ["pts", "reb", "ast"]
      : market.id === "pa" ? ["pts", "ast"]
      : market.id === "pr" ? ["pts", "reb"]
      : market.id === "ra" ? ["reb", "ast"]
      : market.id === "sb" ? ["stl", "blk"]
      : market.id === "rry" ? ["ryd", "recyd"]
      : market.id === "pry" ? ["pyd", "ryd"]
      : market.id === "atd" || market.id === "td2" ? ["rtd", "rectd"]
      : [market.primaryStat],
  );
  // NFL: only the stats that matter for his position.
  const keep = adapter.sport === "nfl" ? POS_STATS[data.player.position] : null;
  const stats = keep ? adapter.stats.filter((s) => keep.includes(s.key)) : adapter.stats;
  return (
    <section className={cn(PANEL, "mx-3 mb-6 pt-3")}>
      <div className="flex items-center justify-between px-3.5">
        <div className="flex items-baseline gap-2">
          <h3 className="text-base text-ink">Averages</h3>
          <span className="label">{avg.games} games</span>
        </div>
        <Segmented size="sm" value={season} onChange={setSeason} options={[{ value: "szn", label: "Season" }, { value: "l10", label: "Last 10" }]} />
      </div>
      <div className="no-scrollbar mt-3 flex snap-x overflow-x-auto border-t border-line">
        {stats.map((s) => {
          const v = avg.stats[s.key];
          const on = highlight.has(s.key);
          return (
            <div
              key={s.key}
              className={cn(
                "relative flex w-[84px] shrink-0 snap-start flex-col border-r border-line px-3.5 py-2.5",
                on && "bg-card-2",
              )}
            >
              {on && <span className="absolute inset-x-0 top-0 h-0.5 bg-accent" />}
              <span className={cn("text-xs", on ? "text-accent" : "text-ink-3")}>{s.label}</span>
              <span className="mt-0.5 text-lg text-ink">{v === undefined ? "-" : <Num>{v.toFixed(s.key === "min" ? 1 : v >= 10 ? 1 : 2)}</Num>}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
