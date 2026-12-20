import { useState } from "react";
import { Link } from "react-router-dom";
import { PlayerFace } from "@/components/media";
import { playerHref } from "@/lib/links";
import { useView } from "../view";
import { AbsentTag, Card, Empty, Num, Segmented, SectionHeader, Skeleton } from "@/components/ui";
import { useAdapter, useAsync, useSlate } from "@/data/hooks";
import { useTimeZone } from "@/store/settings";
import { ordinal, shortDate, shortName } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PlayerDetail, TeamContext } from "@/data/types";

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
    () => Promise.all([adapter.getDepthChart(side), adapter.getAbsences(side)]),
    [side],
  );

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
          title="Recent rotation"
          right={
            <Segmented
              size="sm"
              value={side}
              onChange={setSide}
              options={[{ value: team.id, label: team.abbr }, { value: opponent.id, label: opponent.abbr }]}
            />
          }
        />
        <p className="px-4 pb-3 text-xs text-ink-3">Starters from the last game, then the bench player with the most minutes at each position over five games. Tap a teammate to see his games without them.</p>
        {depth.data ? (
          <div className="border-t border-line">
            <div className="grid grid-cols-[44px_1fr_1fr] border-b border-line px-4 py-2 text-[11px] text-ink-3">
              <span />
              <span>Starter</span>
              <span>Next in</span>
            </div>
            {depth.data[0].length === 0 ? <div className="px-4 py-5 text-sm text-ink-3">No box scores for this team yet.</div> : depth.data[0].map((slot, si) => {
              const inj = Object.fromEntries(depth.data![1].map((a) => [a.playerId, a.missed]));
              const Cell = ({ id }: { id?: string }) => {
                if (!id) return <span className="text-sm text-ink-3">-</span>;
                const p = players[id];
                const me = id === player.id;
                const mate = !me && p?.teamId === player.teamId;
                const off = view.filter.without.includes(id);
                const body = (
                  <>
                    <PlayerFace player={p} team={teams[p?.teamId ?? ""]} size={28} badge={false} />
                    <span className={cn("truncate text-sm", me || off ? "text-accent" : "text-ink")}>{p ? shortName(p.name) : id}</span>
                    {inj[id] ? <AbsentTag missed={inj[id]} /> : null}
                  </>
                );
                const cls = "flex min-w-0 items-center gap-2 rounded-[6px] text-left";
                if (me) return <span className={cls}>{body}</span>;
                if (mate) return <button onClick={() => view.toggleWithout(id)} title={off ? "Remove the without filter" : `Show his games without ${p?.name}`} className={cn(cls, "hover:opacity-80")}>{body}</button>;
                return p ? <Link to={playerHref(adapter.sport, p)} className={cn(cls, "hover:opacity-80")}>{body}</Link> : <span className={cls}>{body}</span>;
              };
              return (
                <div key={`${slot.position}-${si}`} className="grid grid-cols-[44px_1fr_1fr] items-center gap-2 border-b border-line px-4 py-3 last:border-b-0">
                  <span className="text-xs text-ink-3">{slot.position}</span>
                  <Cell id={slot.starter} />
                  <Cell id={slot.second} />
                </div>
              );
            })}
          </div>
        ) : (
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
        <p className="px-4 py-3 text-xs text-ink-3">Ranks out of 30. Pace: 1st plays fastest (estimated possessions, last 20 games). Points allowed: 1st allows the fewest.</p>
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
