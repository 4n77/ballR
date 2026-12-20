import { Card, Empty, Num, Skeleton, StatusTag } from "@/components/ui";
import { useAdapter, useAsync, useSlate } from "@/data/hooks";
import { relTime, shortName, signed } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PlayerDetail } from "@/data/types";

export function InjuriesSection({ data }: { data: PlayerDetail }) {
  const adapter = useAdapter();
  const { data: slate } = useSlate();
  const reports = useAsync(
    () => Promise.all([adapter.getInjuries(data.team.id), adapter.getInjuries(data.opponent.id)]),
    [data.team.id, data.opponent.id],
  );

  return (
    <>
      {[data.team, data.opponent].map((team, idx) => (
        <Card key={team.id}>
          <div className="flex items-baseline justify-between px-4 pt-4 pb-3">
            <h3 className="text-base text-ink">{team.city} {team.name}</h3>
            <span className="text-xs text-ink-3">Injury report</span>
          </div>
          {!reports.data ? (
            <Skeleton className="mx-4 mb-4 h-24" />
          ) : reports.data[idx].length === 0 ? (
            <div className="border-t border-line px-4 py-5 text-sm text-ink-3">No players listed.</div>
          ) : (
            <ul className="border-t border-line">
              {reports.data[idx].map((inj) => {
                const p = slate?.players[inj.playerId];
                const lifts = inj.status === "PROB" ? [] : inj.usageImpact;
                return (
                  <li key={inj.playerId} className="border-b border-line px-4 py-3.5 last:border-b-0">
                    <div className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={cn("truncate text-base", inj.playerId === data.player.id ? "text-accent" : "text-ink")}>{p?.name ?? inj.playerId}</span>
                          <span className="text-xs text-ink-3">{p?.position}</span>
                        </div>
                        <div className="text-sm text-ink-3">{inj.detail} · updated {relTime(inj.updated)}</div>
                      </div>
                      <StatusTag status={inj.status} />
                    </div>
                    {lifts.length > 0 && (
                      <div className="mt-2.5 rounded-md bg-card-2 px-3 py-2">
                        <div className="label mb-1.5">Usage when out</div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          {lifts.map((u) => (
                            <span key={u.playerId} className={cn("text-sm", u.playerId === data.player.id ? "text-accent" : "text-ink-2")}>
                              {slate?.players[u.playerId] ? shortName(slate.players[u.playerId].name) : u.playerId}{" "}
                              <span className="text-pos"><Num>{`${signed(u.delta)}%`}</Num></span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ))}
      {!slate && <Empty title="Loading" />}
    </>
  );
}
