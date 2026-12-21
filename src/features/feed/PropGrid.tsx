import { useNavigate } from "react-router-dom";
import { GradeBadge, InjuryTag, Num } from "@/components/ui";
import { PlayerFace } from "@/components/media";
import { cn } from "@/lib/cn";
import { formatLine, shortName } from "@/lib/format";
import { playerHref } from "@/lib/links";
import { useAdapter, useInjuries, useMarkets } from "@/data/hooks";
import { useFeed, type SortKey } from "@/store/feed";
import { sideRate, useSide } from "@/store/side";
import type { Prop, Slate } from "@/data/types";

/** Background for a hit rate: green above half, red below, stronger the further from 50%. */
export function heat(r: number) {
  const d = Math.min(1, Math.abs(r - 0.5) * 2);
  const c = r >= 0.5 ? "var(--pos)" : "var(--neg)";
  return { background: `color-mix(in srgb, ${c} ${Math.round(8 + d * 52)}%, transparent)` };
}

const COLS: { k: SortKey; label: string }[] = [
  { k: "l5", label: "L5" }, { k: "l10", label: "L10" }, { k: "l20", label: "L20" }, { k: "szn", label: "SZN" }, { k: "h2h", label: "H2H" },
];

/** The props screener: one row a prop, hit rates as a heat map. Tap a column to sort, a row for the report. */
export function PropGrid({ props, slate }: { props: Prop[]; slate: Slate }) {
  const nav = useNavigate();
  const adapter = useAdapter();
  const { byId } = useMarkets();
  const { sort, setSort } = useFeed();
  const side = useSide((s) => s.side);
  const injuries = useInjuries();
  const grid = "grid grid-cols-[minmax(0,1fr)_repeat(5,31px)_26px] items-center gap-[3px]";

  return (
    <div>
      <div className={cn(grid, "sticky top-[156px] z-10 border-b border-line bg-card px-3 py-2 text-[10px] tracking-wider text-ink-3")}>
        <button onClick={() => setSort("name")} className={cn("text-left", sort === "name" && "text-accent")}>PLAYER</button>
        {COLS.map((c) => (
          <button key={c.k} onClick={() => setSort(c.k)} className={cn("text-center", sort === c.k && "text-accent")}>{c.label}</button>
        ))}
        <button onClick={() => setSort("grade")} className={cn("text-center", sort === "grade" && "text-accent")}>DVP</button>
      </div>
      {props.map((p) => {
        const pl = slate.players[p.playerId];
        const m = byId[p.marketId];
        const yes = m?.kind === "yesno";
        const rates = [p.rates.l5, p.rates.l10, p.rates.l20, p.rates.szn, p.h2h.n ? p.h2h.rate : null];
        return (
          <button
            key={p.id}
            onClick={() => nav(playerHref(adapter.sport, pl, { market: p.marketId, line: p.line, game: p.gameId }))}
            className={cn(grid, "w-full border-b border-line px-3 py-2 text-left last:border-b-0 hover:bg-card-2")}
          >
            <span className="flex min-w-0 items-center gap-2">
              <PlayerFace player={pl} team={slate.teams[pl.teamId]} size={28} />
              <span className="min-w-0">
                <span className="flex min-w-0 items-center gap-1">
                  <span className="truncate text-[13px] leading-4 text-ink">{shortName(pl.name)}</span>
                  <InjuryTag injury={injuries?.players[pl.id]} reason={false} tiny />
                </span>
                <span className="block truncate text-[11px] leading-4 text-ink-3">
                  <span className={side === "over" ? "text-pos" : "text-neg"}>{yes ? "" : side === "over" ? "O " : "U "}</span>
                  <Num className="text-ink-2">{yes ? m.short : formatLine(p.line)}</Num>{yes ? "" : ` ${m?.short ?? ""}`}
                </span>
              </span>
            </span>
            {rates.map((r, i) => (
              <span key={i} className="flex h-7 items-center justify-center rounded-[4px] text-[11px] tabular-nums text-ink" style={r === null ? undefined : heat(sideRate(r, side))}>
                <Num className={r === null ? "text-ink-3" : undefined}>{r === null ? "-" : String(Math.round(sideRate(r, side) * 100))}</Num>
              </span>
            ))}
            <span className="flex justify-center"><GradeBadge grade={p.grade} className="!h-6 !min-w-0 !px-1 !text-[10px]" /></span>
          </button>
        );
      })}
    </div>
  );
}
