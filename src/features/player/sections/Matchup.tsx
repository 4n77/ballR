import { useState } from "react";
import { Link } from "react-router-dom";
import { PlayerFace } from "@/components/media";
import { playerHref } from "@/lib/links";
import { useView } from "../view";
import { Card, Empty, InjuryTag, Num, Segmented, SectionHeader, Skeleton } from "@/components/ui";
import { useAdapter, useAsync, useInjuries, useSlate } from "@/data/hooks";
import { useTimeZone } from "@/store/settings";
import { ordinal, shortDate, shortName } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { DepthPlayer, PlayerDetail, TeamContext } from "@/data/types";

export function MatchupSection({ data }: { data: PlayerDetail }) {
  const adapter = useAdapter();
  const { data: slate } = useSlate();
  const { team, opponent, game, player } = data;
  const [side, setSide] = useState<string>(team.id);
  const tz = useTimeZone();
  const view = useView();

  const ctx = useAsync(
    () => Promise.all([adapter.getTeamContext(team.id, game.startsAt), adapter.getTeamContext(opponent.id, game.startsAt)]),
    [team.id, opponent.id],
  );
  const depth = useAsync(
    () => adapter.getDepthChart(side, game.id),
    [side],
  );

  const injuries = useInjuries();
  const teams = slate?.teams ?? {};
  const players = slate?.players ?? {};

  return (
    <>
      <Card>
        <SectionHeader title={`${team.abbr} recent results`} />
        {ctx.data ? (
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-4">
            {ctx.data[0].last.map((g) => (
              <div key={g.date} className="w-[74px] shrink-0 rounded-md border border-line bg-card-2 px-2 py-2 text-center">
                <div className="text-[10px] text-ink-3">{shortDate(g.date, tz)}</div>
                <div className="mt-0.5 text-sm text-ink">
                  {g.home ? "" : "@"}
                  {teams[g.opponentId]?.abbr ?? g.opponentId.toUpperCase()}
                </div>
                <div className={cn("mt-1 text-xs", g.result === "W" ? "text-pos" : "text-neg")}>
                  {g.result} <Num>{g.score}</Num>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Skeleton className="mx-4 mb-4 h-16" />
        )}
      </Card>

      <Card>
        <SectionHeader
          title="Depth chart"
          right={
            <Segmented
              size="sm"
              value={side}
              onChange={setSide}
              options={[{ value: team.id, label: team.abbr }, { value: opponent.id, label: opponent.abbr }]}
            />
          }
        />
        {depth.data ? (() => {
          const d = depth.data;
          const Cell = ({ dp }: { dp?: DepthPlayer }) => {
            if (!dp) return <span className="text-sm text-ink-3">-</span>;
            const id = dp.id;
            const p = players[id];
            const me = id === player.id;
            const mate = !me && p?.teamId === player.teamId;
            const off = view.filter.without.includes(id);
            const body = (
              <>
                <PlayerFace player={p} team={teams[p?.teamId ?? ""]} size={28} badge={false} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm leading-tight", me || off ? "text-accent" : "text-ink")}>{p ? shortName(p.name) : id}</span>
                  <span className="block text-[11px] leading-tight text-ink-3">
                    <Num>{`${dp.min} min`}</Num>
                    {!injuries?.players[id] && dp.missed === 1 ? <span className="text-warn"> · missed last</span> : null}
                  </span>
                  <span className="mt-1 block h-1 w-full max-w-[96px] overflow-hidden rounded-full bg-card-3" title={`${dp.min} of 48 minutes`}>
                    <span className={cn("block h-full rounded-full", injuries?.players[id]?.status === "Out" ? "bg-neg" : "bg-accent")} style={{ width: `${Math.min(100, (dp.min / 48) * 100)}%` }} />
                  </span>
                  {injuries?.players[id] && <span className="mt-1 block"><InjuryTag injury={injuries.players[id]} /></span>}
                </span>
              </>
            );
            const cls = "flex min-w-0 items-center gap-2 rounded-[6px] text-left";
            if (me) return <span className={cls}>{body}</span>;
            if (mate) return <button onClick={() => view.toggleWithout(id)} title={off ? "Remove the without filter" : `Show his games without ${p?.name}`} className={cn(cls, "hover:opacity-80")}>{body}</button>;
            return p ? <Link to={playerHref(adapter.sport, p)} className={cn(cls, "hover:opacity-80")}>{body}</Link> : <span className={cls}>{body}</span>;
          };
          const names = (list: DepthPlayer[], withMin: boolean) => list.map((x) => {
            const p = players[x.id];
            return `${p ? shortName(p.name) : x.id}${withMin ? ` ${x.min}` : ` (${x.missed})`}`;
          }).join(", ");
          return (
            <div className="border-t border-line">
              <div className="grid grid-cols-[36px_1fr_1fr] gap-2 border-b border-line px-4 py-2 text-[11px] text-ink-3">
                <span />
                <span>Starter</span>
                <span>Bench</span>
              </div>
              {d.slots.length === 0 ? <div className="px-4 py-5 text-sm text-ink-3">No box scores for this team yet.</div> : d.slots.map((slot) => (
                <div key={slot.position} className="grid grid-cols-[36px_1fr_1fr] items-center gap-2 border-b border-line px-4 py-2.5">
                  <span className="text-xs text-ink-2">{slot.position}</span>
                  <Cell dp={slot.starter} />
                  <Cell dp={slot.bench} />
                </div>
              ))}
              {d.others.length > 0 && (
                <div className="border-b border-line px-4 py-2.5 text-xs">
                  <span className="text-ink-3">Also in rotation: </span><span className="text-ink-2">{names(d.others, true)}</span>
                </div>
              )}
              {d.out.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-1 gap-y-1.5 border-b border-line px-4 py-2.5 text-xs">
                  <span className="text-warn">Out: </span>
                  {d.out.map((x, i) => {
                    const p = players[x.id];
                    const inj = injuries?.players[x.id];
                    return (
                      <span key={x.id} className="inline-flex items-center gap-1 text-ink-2">
                        {p ? shortName(p.name) : x.id}
                        {inj ? <InjuryTag injury={inj} /> : <span className="text-ink-3">({x.missed} missed)</span>}
                        {i < d.out.length - 1 && <span className="mr-1">,</span>}
                      </span>
                    );
                  })}
                </div>
              )}
              <p className="px-4 py-2.5 text-[11px] text-ink-3">
                Starters and minutes from the last 10 games{injuries?.teams.includes(side) ? <>, with the official injury report ({injuries.report})</> : null}. Minutes: projected, with players out shared out
                {d.spread !== null ? <>. Spread <Num>{`${d.spread > 0 ? "+" : ""}${d.spread}`}</Num>{d.estimated ? " (est.)" : ""}{d.blowout ? ": starters trimmed for blowout risk" : ": no blowout adjustment"}</> : null}.
              </p>
            </div>
          );
        })() : (
          <Skeleton className="mx-4 mb-4 h-48" />
        )}
      </Card>

      <Card>
        <SectionHeader title="Schedule context" />
        {ctx.data ? (
          <div className="grid grid-cols-2 gap-px border-t border-line bg-line">
            {ctx.data.map((c: TeamContext, i) => (
              <div key={c.teamId} className="bg-card px-4 py-3.5">
                <div className="mb-2.5 text-sm text-ink">{i === 0 ? team.abbr : opponent.abbr}</div>
                <dl className="space-y-2 text-sm">
                  <Row k="Record" v={<Num>{c.record}</Num>} />
                  <Row k="Rest" v={c.backToBack ? <span className="text-warn">Back-to-back</span> : `${c.restDays} day${c.restDays === 1 ? "" : "s"}`} />
                  <Row k="Pace" v={ordinal(c.paceRank)} />
                  <Row k="Points allowed" v={ordinal(c.defRank)} />
                </dl>
              </div>
            ))}
          </div>
        ) : (
          <Skeleton className="mx-4 mb-4 h-28" />
        )}
      </Card>

      {!slate && <Empty title="Loading" />}
    </>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-ink-3">{k}</dt>
      <dd className="text-ink">{v}</dd>
    </div>
  );
}
