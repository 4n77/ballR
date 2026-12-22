import { useMemo } from "react";
import { Minus, Plus } from "lucide-react";
import { Num, Skeleton } from "@/components/ui";
import { PlayerFace } from "@/components/media";
import { cn } from "@/lib/cn";
import { formatLine, signed } from "@/lib/format";
import { useAdapter, useAsync } from "@/data/hooks";
import { useChartPrefs } from "@/store/player";
import { applyFilter, summarise } from "@/stats/engine";
import { useView } from "../view";
import { rateBg } from "./Splits";

/** How he does with and without each teammate, on his current team, under the active filters. */
export function TeammatesSection() {
  const v = useView();
  const adapter = useAdapter();
  const minMinutes = useChartPrefs((s) => s.teammateMinutes);
  const setPrefs = useChartPrefs((s) => s.set);
  const { market, line, filter, data } = v;
  const absences = useAsync(() => adapter.getAbsences(data.team.id), [data.team.id]);
  const out = useMemo(() => new Map((absences.data ?? []).map((a) => [a.playerId, a.missed])), [absences.data]);

  const rows = useMemo(() => {
    // Ignore with/without picks here so each row compares like with like.
    const base = applyFilter(data.games, { ...filter, with: [], without: [] }, v).games
      .filter((g) => g.teamId === data.player.teamId && g.minutes >= minMinutes);
    const mates = data.teammates.filter((id) => v.players[id]?.teamId === data.player.teamId);
    return {
      n: base.length,
      list: mates.map((id) => {
        const w = base.filter((g) => g.withIds.includes(id));
        const wo = base.filter((g) => !g.withIds.includes(id));
        const sw = summarise(w.map((g) => market.value(g.stats)), line);
        const swo = summarise(wo.map((g) => market.value(g.stats)), line);
        return { id, sw, swo, delta: sw.n && swo.n ? swo.avg - sw.avg : 0 };
      })
        .filter((r) => r.sw.n > 0)
        .sort((a, b) => Number(out.has(b.id)) - Number(out.has(a.id)) || (b.swo.n >= 2 ? Math.abs(b.delta) : 0) - (a.swo.n >= 2 ? Math.abs(a.delta) : 0)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, filter, market, line, minMinutes, out, v.oppRank]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-2.5">
        <p className="text-xs text-ink-3">
          Over <Num>{formatLine(line)}</Num> {market.short} · <Num>{String(rows.n)}</Num> games · tap W or W/O to chart games with or without
        </p>
        <div className="flex items-center gap-1.5 text-xs text-ink-3">
          {v.sport === "nfl" ? "Min. snap %" : "Min. minutes"}
          <button onClick={() => setPrefs({ teammateMinutes: Math.max(0, minMinutes - 5) })} aria-label="Fewer minutes" className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-line-2 text-ink"><Minus size={12} /></button>
          <span className="w-6 text-center text-ink"><Num>{String(minMinutes)}</Num></span>
          <button onClick={() => setPrefs({ teammateMinutes: Math.min(v.sport === "nfl" ? 95 : 40, minMinutes + 5) })} aria-label="More minutes" className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-line-2 text-ink"><Plus size={12} /></button>
        </div>
      </div>
      {absences.loading ? <Skeleton className="mx-4 h-40" /> : rows.list.length === 0 ? (
        <div className="px-4 py-10 text-center text-sm text-ink-3">No games to compare. Lower the minutes setting or widen the timeframe.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[340px] text-sm">
            <thead>
              <tr className="border-y border-line text-[11px] text-ink-3">
                <th className="py-2 pl-4 text-left font-normal">Teammate</th>
                <th className="px-2 text-right font-normal">With</th>
                <th className="px-2 text-right font-normal">Without</th>
                <th className="px-2 text-right font-normal">Change</th>
                <th className="pr-4 pl-1 text-right font-normal">Hit w/o</th>
              </tr>
            </thead>
            <tbody>
              {rows.list.map((r) => {
                const p = v.players[r.id];
                const on = filter.without.includes(r.id);
                const onWith = filter.with.includes(r.id);
                return (
                  <tr key={r.id} onClick={() => v.toggleWithout(r.id)} className={cn("cursor-pointer border-b border-line hover:bg-card-2", (on || onWith) && "bg-accent-soft")}>
                    <td className="py-2.5 pl-4">
                      <div className="flex items-center gap-2.5">
                        <PlayerFace player={p} team={v.teams[p.teamId]} size={30} badge={false} className="hidden sm:inline-block" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className={cn("truncate", on || onWith ? "text-accent" : "text-ink")}>{p.name}</span>
                            {/* Chart games with him, or without him. */}
                            <span className="inline-flex shrink-0 overflow-hidden rounded-[5px] border border-line-2 text-[10px]" onClick={(e) => e.stopPropagation()}>
                              <button onClick={() => v.toggleWith(r.id)} aria-pressed={onWith} title={`Chart games with ${p.name}`}
                                className={cn("h-5 px-1.5", onWith ? "bg-accent text-accent-ink" : "text-ink-3 hover:text-ink")}>W</button>
                              <button onClick={() => v.toggleWithout(r.id)} aria-pressed={on} title={`Chart games without ${p.name}`}
                                className={cn("h-5 border-l border-line-2 px-1.5", on ? "bg-accent text-accent-ink" : "text-ink-3 hover:text-ink")}>W/O</button>
                            </span>
                          </div>
                          {out.has(r.id) && <span className="text-[10px] tracking-wider text-warn">RELEVANT TONIGHT · MISSED {out.get(r.id)}</span>}
                        </div>
                      </div>
                    </td>
                    <td className="px-2 text-right whitespace-nowrap text-ink-2"><Num>{`${r.sw.avg.toFixed(1)} (${r.sw.n})`}</Num></td>
                    <td className="px-2 text-right whitespace-nowrap text-ink"><Num>{r.swo.n ? `${r.swo.avg.toFixed(1)} (${r.swo.n})` : "-"}</Num></td>
                    <td className={cn("px-2 text-right", !r.swo.n ? "text-ink-3" : r.delta > 0 ? "text-pos" : r.delta < 0 ? "text-neg" : "text-ink-3")}><Num>{r.swo.n ? signed(r.delta) : "-"}</Num></td>
                    <td className="pr-4 pl-2 text-right">
                      <span className="inline-block min-w-12 rounded-[4px] px-1.5 py-0.5 text-center text-ink" style={rateBg(r.swo.hitRate, r.swo.n)}>
                        <Num>{r.swo.n ? `${Math.round(r.swo.hitRate * 100)}%` : "-"}</Num>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
