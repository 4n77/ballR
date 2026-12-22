import { AbsentTag, Card, Empty, InjuryTag, Num, Skeleton } from "@/components/ui";
import { useAdapter, useAsync, useInjuries, useSlate } from "@/data/hooks";
import { useTimeZone } from "@/store/settings";
import { shortDate, shortName, signed } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PlayerDetail } from "@/data/types";
import { PlayerFace } from "@/components/media";
import { ImpactCard } from "@/features/common/ImpactCard";
import type { Injury, Team } from "@/data/types";
import { useView } from "../view";
import { sportUi } from "@/data/sportUi";
import { PlayerInjuryHistory, TeamInjuryHistory } from "./InjuryHistory";

/**
 * Tonight's official report for both teams, each player's absences this season (from the daily
 * reports) and minutes once back, then regulars missing from recent box scores and what it did to usage.
 */
export function InjuriesSection({ data }: { data: PlayerDetail }) {
  const adapter = useAdapter();
  const { data: slate } = useSlate();
  const tz = useTimeZone();
  const view = useView();
  const injuries = useInjuries();
  const order = ["Out", "Doubtful", "Questionable", "Probable"];
  const reports = useAsync(
    () => Promise.all([adapter.getAbsences(data.team.id), adapter.getAbsences(data.opponent.id)]),
    [data.team.id, data.opponent.id],
  );
  const history = useAsync(
    () => Promise.all([data.team.id, data.opponent.id].map((t) => adapter.getInjuryHistory?.(t) ?? Promise.resolve([]))),
    [data.team.id, data.opponent.id],
  ).data;

  return (
    <>
      {[data.team, data.opponent].map((team) => {
        const listed = Object.entries(injuries?.players ?? {})
          .filter(([id]) => slate?.players[id]?.teamId === team.id)
          .sort((a, b) => order.indexOf(a[1].status) - order.indexOf(b[1].status));
        const filed = injuries?.teams.includes(team.id);
        return (
          <Card key={`r-${team.id}`}>
            <div className="flex items-baseline justify-between gap-2 px-4 pt-3.5 pb-2.5">
              <h3 className="text-base text-ink">{team.abbr} injury report <span className="text-xs text-ink-3">· impact with and without</span></h3>
              <span className="text-right text-xs text-ink-3">{injuries ? `NBA official · ${injuries.report}` : "NBA official"}</span>
            </div>
            {!injuries || !filed ? (
              (() => {
                // No report yet: fall back to regulars missing from their latest box scores.
                const missing = (reports.data?.[team.id === data.team.id ? 0 : 1] ?? []).map((x) => [x.playerId, { status: "Out", reason: `Missed the last ${x.missed} game${x.missed === 1 ? "" : "s"}`, short: "Missing" }] as [string, Injury]);
                return missing.length ? (
                  <>
                    <div className="border-t border-line px-4 py-2 text-xs text-ink-3">{injuries ? "Report not submitted yet for this game." : "No current report."} Missing from recent box scores:</div>
                    <ImpactList team={team} listed={missing} current={data.player.id} />
                  </>
                ) : <div className="border-t border-line px-4 py-4 text-sm text-ink-3">{injuries ? "Not submitted yet for this game." : "No current report."}</div>;
              })()
            ) : listed.length === 0 ? (
              <div className="border-t border-line px-4 py-4 text-sm text-ink-3">Nobody listed.</div>
            ) : (
              <ImpactList team={team} listed={listed} current={data.player.id} />
            )}
          </Card>
        );
      })}
      <PlayerInjuryHistory player={data.player} history={history?.[0] ?? null} />
      {[data.team, data.opponent].map((team, idx) => (
        <TeamInjuryHistory key={`h-${team.id}`} team={team} history={history?.[idx] ?? null} players={slate?.players} current={data.player.id} />
      ))}
      <p className="px-4 pb-2.5 text-xs text-ink-3">
        Missing from recent box scores, and what it did to teammates' {sportUi(adapter.sport).usage}.
      </p>
      {[data.team, data.opponent].map((team, idx) => (
        <Card key={team.id}>
          <div className="flex items-baseline justify-between px-4 pt-3.5 pb-2.5">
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
                          <Num>{adapter.sport === "nfl" ? `${Math.round(a.minutes)}%` : a.minutes.toFixed(1)}</Num>{adapter.sport === "nfl" ? " of snaps" : " min a game"}{a.lastPlayed ? <> · last played {shortDate(a.lastPlayed, tz)}</> : null}
                        </div>
                      </div>
                      {injuries?.players[a.playerId] ? <InjuryTag injury={injuries.players[a.playerId]} /> : <AbsentTag missed={a.missed} />}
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
                        <div className="label mb-1.5">{adapter.sport === "nfl" ? "Target share" : "Usage"} in games he missed</div>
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

/** Each listed player with the team's record with and without him; key players first. */
function ImpactList({ team, listed, current }: { team: Team; listed: [string, Injury][]; current: string }) {
  const adapter = useAdapter();
  const { data: slate } = useSlate();
  const ids = listed.map(([id]) => id).join(",");
  const impacts = useAsync(() => Promise.all(listed.map(([id]) => adapter.getInjuryImpact?.(team.id, id) ?? Promise.resolve(null))), [team.id, ids]).data;
  const rank = { key: 0, rotation: 1, minor: 2 } as const;
  const rows = listed.map(([id, inj], i) => ({ id, inj, imp: impacts?.[i] ?? null }))
    .sort((x, y) => (x.imp ? rank[x.imp.role.tier] : 3) - (y.imp ? rank[y.imp.role.tier] : 3) || (y.imp?.role.min ?? 0) - (x.imp?.role.min ?? 0));
  if (!impacts) return <Skeleton className="mx-4 mb-4 h-24" />;
  return (
    <div className="border-t border-line">
      {rows.map(({ id, inj, imp }) => {
        const p = slate?.players[id];
        const nm = <span className={id === current ? "text-accent" : undefined}>{p?.name ?? id}</span>;
        const st = <><InjuryTag injury={inj} reason={false} /> <span>{inj.reason}</span></>;
        return imp ? (
          <ImpactCard key={id} face={<PlayerFace player={p} team={team} size={36} />} name={nm} status={st} impact={imp} unit="pts"
            mateName={(m) => slate?.players[m]?.name ?? m} />
        ) : (
          <div key={id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
            <PlayerFace player={p} team={team} size={32} />
            <div className="min-w-0 flex-1"><div className="truncate text-sm text-ink">{nm}</div><div className="truncate text-xs text-ink-3">{inj.reason || inj.status} · no games for them yet</div></div>
            <InjuryTag injury={inj} reason={false} />
          </div>
        );
      })}
    </div>
  );
}
