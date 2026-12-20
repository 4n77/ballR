import { AbsentTag, Card, Empty, Num, Skeleton } from "@/components/ui";
import { useAdapter, useAsync, useSlate } from "@/data/hooks";
import { useTimeZone } from "@/store/settings";
import { shortDate, shortName, signed } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PlayerDetail } from "@/data/types";
import { PlayerFace } from "@/components/media";
import { useView } from "../view";

/**
 * The data source has no injury report. This shows regular rotation players who are missing
 * from the team's latest box scores, and what happened to teammates' usage when they sat this season.
 */
export function InjuriesSection({ data }: { data: PlayerDetail }) {
  const adapter = useAdapter();
  const { data: slate } = useSlate();
  const tz = useTimeZone();
  const view = useView();
  const reports = useAsync(
    () => Promise.all([adapter.getAbsences(data.team.id), adapter.getAbsences(data.opponent.id)]),
    [data.team.id, data.opponent.id],
  );

  return (
    <>
      <p className="px-4 pt-1 pb-3 text-sm text-ink-3">
        No official injury report in this data. These are rotation players missing from each team's most recent games. Check team news before tip-off.
      </p>
      {[data.team, data.opponent].map((team, idx) => (
        <Card key={team.id}>
          <div className="flex items-baseline justify-between px-4 pt-4 pb-3">
            <h3 className="text-base text-ink">{team.city} {team.name}</h3>
            <span className="text-xs text-ink-3">Missing from recent games</span>
          </div>
          {!reports.data ? (
            <Skeleton className="mx-4 mb-4 h-24" />
          ) : reports.data[idx].length === 0 ? (
            <div className="border-t border-line px-4 py-5 text-sm text-ink-3">Every regular played in the last game.</div>
          ) : (
            <ul className="border-t border-line">
              {reports.data[idx].map((a) => {
                const p = slate?.players[a.playerId];
                const mate = idx === 0 && a.playerId !== data.player.id;
                const off = view.filter.without.includes(a.playerId);
                return (
                  <li key={a.playerId} className="border-b border-line px-4 py-3.5 last:border-b-0">
                    <div className="flex items-center gap-3">
                      <PlayerFace player={p} team={team} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={cn("truncate text-base", a.playerId === data.player.id ? "text-accent" : "text-ink")}>{p?.name ?? a.playerId}</span>
                          <span className="text-xs text-ink-3">{p?.position}</span>
                        </div>
                        <div className="text-sm text-ink-3">
                          <Num>{a.minutes.toFixed(1)}</Num> min a game{a.lastPlayed ? <> · last played {shortDate(a.lastPlayed, tz)}</> : null}
                        </div>
                      </div>
                      <AbsentTag missed={a.missed} />
                    </div>
                    {mate && (
                      <button
                        onClick={() => view.toggleWithout(a.playerId)}
                        className={cn("mt-2.5 h-8 rounded-[6px] border px-2.5 text-xs", off ? "border-accent text-accent" : "border-line-2 text-ink hover:border-accent")}
                      >
                        {off ? "Showing games without him" : `${data.player.name.split(" ").slice(-1)[0]} without him`}
                      </button>
                    )}
                    {a.usageImpact.length > 0 && (
                      <div className="mt-2.5 rounded-md bg-card-2 px-3 py-2">
                        <div className="label mb-1.5">Usage in games he missed</div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          {a.usageImpact.map((u) => (
                            <span key={u.playerId} className={cn("text-sm", u.playerId === data.player.id ? "text-accent" : "text-ink-2")}>
                              {slate?.players[u.playerId] ? shortName(slate.players[u.playerId].name) : u.playerId}{" "}
                              <span className="text-pos"><Num>{`${signed(u.delta)}%`}</Num></span>
                              <span className="text-ink-3"> ({u.games}g)</span>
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
