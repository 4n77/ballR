import { useState } from "react";
import { Link } from "react-router-dom";
import { Minus, Plus } from "lucide-react";
import { PlayerFace } from "@/components/media";
import { playerHref } from "@/lib/links";
import { useView } from "../view";
import { sportUi } from "@/data/sportUi";
import { GameSheet } from "../GameSheet";
import { Card, Empty, InjuryTag, Num, ReturnTag, Segmented, SectionHeader, Skeleton } from "@/components/ui";
import { useAdapter, useAsync, useInjuries, useReturning, useSlate } from "@/data/hooks";
import { useTimeZone } from "@/store/settings";
import { ordinal, shortDate, shortName } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { DepthPlayer, PlayerDetail, TeamContext } from "@/data/types";

export function MatchupSection({ data }: { data: PlayerDetail }) {
  const adapter = useAdapter();
  const { data: slate } = useSlate();
  const { team, opponent, game, player } = data;
  const [side, setSide] = useState<string>(team.id);
  const [openGame, setOpenGame] = useState<string | null>(null);
  const tz = useTimeZone();
  const view = useView();
  const ui = sportUi(adapter.sport);
  const nfl = adapter.sport === "nfl";

  const ctx = useAsync(
    () => Promise.all([adapter.getTeamContext(team.id, game.startsAt), adapter.getTeamContext(opponent.id, game.startsAt)]),
    [team.id, opponent.id],
  );
  const depth = useAsync(
    () => adapter.getDepthChart(side, game.id),
    [side],
  );

  const injuries = useInjuries();
  const returning = useReturning();
  const teams = slate?.teams ?? {};
  const players = slate?.players ?? {};

  return (
    <>
      <Card>
        <SectionHeader title={`${team.abbr} recent results`} />
        {ctx.data ? (
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-4">
            {ctx.data[0].last.map((g) => (
              <button key={g.date} disabled={!g.gameId} onClick={() => g.gameId && setOpenGame(g.gameId)} className="w-[74px] shrink-0 rounded-md border border-line bg-card-2 px-2 py-2 text-center transition-colors enabled:hover:border-accent">
                <div className="text-[10px] text-ink-3">{shortDate(g.date, tz)}</div>
                <div className="mt-0.5 text-sm text-ink">
                  {g.home ? "" : "@"}
                  {teams[g.opponentId]?.abbr ?? g.opponentId.toUpperCase()}
                </div>
                <div className={cn("mt-1 text-xs", g.result === "W" ? "text-pos" : "text-neg")}>
                  {g.result} <Num>{g.score}</Num>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <Skeleton className="mx-4 mb-4 h-16" />
        )}
        {openGame && <GameSheet gameId={openGame} teamId={team.id} highlight={player.id} onClose={() => setOpenGame(null)} />}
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
            const w = view.filter.with.includes(id);
            const wo = view.filter.without.includes(id);
            const inj = injuries?.players[id];
            const href = p ? playerHref(adapter.sport, p, { market: view.market.id }) : null;
            // + shows only games with him, - only games without him; tapping the lit one clears it.
            const set = (mode: "with" | "without") => {
              const f = view.filter;
              const rest = { with: f.with.filter((x) => x !== id), without: f.without.filter((x) => x !== id) };
              const on = mode === "with" ? w : wo;
              view.patch(on ? rest : { ...rest, [mode]: [...rest[mode], id] });
            };
            const Go = ({ className, children }: { className?: string; children: React.ReactNode }) =>
              href && !me ? <Link to={href} className={cn(className, "hover:opacity-80")}>{children}</Link> : <span className={className}>{children}</span>;
            return (
              <div className="flex min-w-0 flex-col items-start text-left">
                <div className="flex w-full items-center justify-between gap-1">
                  <Go className="shrink-0 rounded-full"><PlayerFace player={p} team={teams[p?.teamId ?? ""]} size={28} badge={false} /></Go>
                  {mate && (
                    <span className="flex shrink-0 gap-0.5">
                      {(["with", "without"] as const).map((m) => {
                        const on = m === "with" ? w : wo;
                        return (
                          <button
                            key={m}
                            onClick={() => set(m)}
                            aria-pressed={on}
                            aria-label={on ? `Clear games ${m} ${p?.name}` : `Show games ${m} ${p?.name}`}
                            className={cn(
                              "relative flex h-4 w-4 items-center justify-center rounded-[3px] border transition-colors before:absolute before:-inset-x-px before:-inset-y-2.5 before:content-['']",
                              on ? (m === "with" ? "border-pos bg-pos-soft text-pos" : "border-neg bg-neg-soft text-neg") : "border-line-2 text-ink-3 hover:text-ink",
                            )}
                          >
                            {m === "with" ? <Plus size={9} strokeWidth={3} /> : <Minus size={9} strokeWidth={3} />}
                          </button>
                        );
                      })}
                    </span>
                  )}
                </div>
                <Go className="mt-1 block w-full min-w-0">
                  <span className={cn("block w-full truncate text-[12px] leading-tight", me ? "text-accent" : "text-ink")}>{p ? shortName(p.name) : id}</span>
                  <span className="block text-[10px] leading-tight text-ink-3">
                    <Num>{`${dp.min}${ui.min.unit}`}</Num>
                    {!inj && dp.missed === 1 ? <span className="text-warn"> · missed</span> : null}
                  </span>
                </Go>
                <span className="mt-1 block h-1 w-full overflow-hidden rounded-full bg-card-3" title={`${dp.min} of ${ui.min.max}${ui.min.unit === "%" ? "% of snaps" : " minutes"}`}>
                  <span className={cn("block h-full rounded-full", inj?.status === "Out" ? "bg-neg" : "bg-accent")} style={{ width: `${Math.min(100, (dp.min / ui.min.max) * 100)}%` }} />
                </span>
                {inj && <span className="mt-1 block"><InjuryTag injury={inj} tiny /></span>}
                {returning?.[id] && <span className="mt-1 block"><ReturnTag ret={returning[id]} tiny /></span>}
              </div>
            );
          };
          return (
            <div className="border-t border-line">
              <div className="grid grid-cols-[28px_1fr_1fr_1fr] gap-2.5 border-b border-line px-3.5 py-2 text-[11px] text-ink-3">
                <span />
                {ui.depthCols.map((c) => <span key={c}>{c}</span>)}
              </div>
              {d.slots.length === 0 ? <div className="px-4 py-5 text-sm text-ink-3">No box scores for this team yet.</div> : d.slots.map((slot) => (
                <div key={slot.position} className="grid grid-cols-[28px_1fr_1fr_1fr] items-start gap-2.5 border-b border-line px-3.5 py-3">
                  <span className="pt-2 text-xs text-ink-2">{slot.position}</span>
                  <Cell dp={slot.starter} />
                  <Cell dp={slot.bench[0]} />
                  <Cell dp={slot.bench[1]} />
                </div>
              ))}
              {d.out.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-1 gap-y-1.5 border-b border-line px-4 py-2.5 text-xs">
                  <span className="text-warn">Out: </span>
                  {d.out.map((x) => {
                    const p = players[x.id];
                    const inj = injuries?.players[x.id];
                    return (
                      <span key={x.id} className="mr-2 inline-flex items-center gap-1 text-ink-2">
                        {p ? <Link to={playerHref(adapter.sport, p, { market: view.market.id })} className="hover:text-ink">{shortName(p.name)}</Link> : x.id}
                        {inj ? <InjuryTag injury={inj} /> : <span className="text-ink-3">({x.missed} missed)</span>}
                        <OutImpact teamId={side} playerId={x.id} onOpen={() => view.setTab("injuries")} />
                      </span>
                    );
                  })}
                </div>
              )}
              <p className="px-4 py-2.5 text-[11px] text-ink-3">
                {nfl ? "Snap shares from the last three games, most snaps first" : "Starters and minutes from the last 10 games"}{injuries?.teams.includes(side) ? <>, with the {adapter.sport === "nba" ? "official " : ""}injury report ({injuries.report})</> : null}. Tap a player for his page; + and − filter the chart to games with or without him. {nfl ? "Snap share is his recent average" : "Backups can cover more than one position; minutes are his projected total. Players out have their minutes shared out"}
                {d.spread !== null ? <>. Spread <Num>{`${d.spread > 0 ? "+" : ""}${d.spread}`}</Num>{d.estimated ? " (est.)" : ""}{nfl ? "" : d.blowout ? ": starters trimmed for blowout risk" : ": no blowout adjustment"}</> : null}.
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
                  <Row k="Rest" v={c.backToBack ? <span className="text-warn">{ui.shortRest}</span> : ui.restWord(c.restDays, false)} />
                  <Row k={ui.offenceLabel} v={ordinal(c.paceRank)} />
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

/** A one-line read of the team without him: role, margin change and record, linking to the full card. */
function OutImpact({ teamId, playerId, onOpen }: { teamId: string; playerId: string; onOpen: () => void }) {
  const adapter = useAdapter();
  const imp = useAsync(() => adapter.getInjuryImpact?.(teamId, playerId) ?? Promise.resolve(null), [teamId, playerId]).data;
  if (!imp || imp.role.tier === "minor" || !imp.without.n) return null;
  const dm = imp.without.margin - imp.with.margin;
  return (
    <button onClick={onOpen} className={cn("inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[10px]", dm <= -2 ? "bg-neg-soft text-neg" : dm >= 2 ? "bg-pos-soft text-pos" : "bg-card-3 text-ink-2")}>
      {imp.role.tier === "key" ? "Key" : "Rotation"} · w/o <Num>{`${dm > 0 ? "+" : ""}${dm.toFixed(1)}`}</Num> margin, <Num>{`${imp.without.w}-${imp.without.l}`}</Num>
    </button>
  );
}
