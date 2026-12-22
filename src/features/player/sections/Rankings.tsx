import { Card, Num, Skeleton } from "@/components/ui";
import { useAdapter, useAsync } from "@/data/hooks";
import { ordinal } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PlayerDetail } from "@/data/types";

export function RankingsSection({ data }: { data: PlayerDetail }) {
  const adapter = useAdapter();
  const rows = useAsync(() => adapter.getRankings(data.player.id), [data.player.id]);
  return (
    <Card>
      <div className="px-4 pt-3.5 pb-2.5">
        <h3 className="text-base text-ink">League rankings</h3>
        <p className="mt-0.5 text-xs text-ink-3">{adapter.sport === "nfl" ? `Per game this season, against other ${adapter.positionNames[data.player.position] ?? "players"} with a regular role.` : "Per game, 2026 season, players averaging 15+ minutes."}</p>
      </div>
      {!rows.data ? (
        <Skeleton className="mx-4 mb-4 h-64" />
      ) : (
        <ul className="border-t border-line">
          {rows.data.map((r) => {
            const pctile = 1 - (r.rank - 1) / r.of;
            return (
              <li key={r.stat} className="grid grid-cols-[1fr_auto] items-center gap-x-4 border-b border-line px-4 py-3 last:border-b-0">
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm text-ink">{r.label}</span>
                    <span className="text-sm text-ink-3"><Num>{r.value.toFixed(1)}</Num></span>
                  </div>
                  <div className="mt-2 h-1.5 rounded-full bg-card-3">
                    <div
                      className={cn("h-full rounded-full", pctile >= 0.75 ? "bg-pos" : pctile >= 0.4 ? "bg-ink-3" : "bg-neg")}
                      style={{ width: `${Math.max(3, pctile * 100)}%` }}
                    />
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-lg text-ink">{ordinal(r.rank)}</div>
                  <div className="text-[11px] text-ink-3">of {r.of}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
