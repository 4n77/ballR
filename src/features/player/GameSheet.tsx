import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Num, Segmented } from "@/components/ui";
import { PlayerFace, TeamLogo } from "@/components/media";
import { Sheet } from "@/components/Sheet";
import { useAdapter, useAsync, useSlate } from "@/data/hooks";
import { foulTrouble, sportUi } from "@/data/sportUi";
import { cn } from "@/lib/cn";
import { formatLine, shortDate, signed } from "@/lib/format";
import { playerHref } from "@/lib/links";
import { useTimeZone } from "@/store/settings";
import type { GameRecord } from "@/stats/engine";
import type { SportId } from "@/data/types";
import { useView } from "./view";

const TEXT = { over: "text-pos", under: "text-neg", push: "text-ink-3" } as const;

/**
 * A past game as a popup: the score, who was missing on each side and both box scores.
 * Opens on `teamId`'s side, highlights `highlight`, and shows `children` (such as one player's line) under the score.
 */
export function GameSheet({ gameId, teamId, highlight, children, onClose }: {
  gameId: string; teamId?: string; highlight?: string; children?: ReactNode; onClose: () => void;
}) {
  const adapter = useAdapter();
  const { data: slate } = useSlate();
  const tz = useTimeZone();
  const { data: box, loading } = useAsync(() => adapter.getGameBox?.(gameId) ?? Promise.resolve(null), [gameId, adapter.sport]);
  const [side, setSide] = useState<string | undefined>(teamId);
  const ui = sportUi(adapter.sport);
  const nfl = adapter.sport === "nfl";
  const team = (id: string) => slate?.teams[id];
  const sideIds = box ? [box.awayId, box.homeId] : [];
  const shown = box ? (side && box.sides[side] ? side : sideIds[0]) : undefined;
  const cur = shown ? box?.sides[shown] : undefined;
  const winner = box ? (box.homeScore > box.awayScore ? box.homeId : box.awayScore > box.homeScore ? box.awayId : null) : null;

  return (
    <Sheet open onClose={onClose} size="lg"
      title={box ? <span className="flex items-center gap-2"><TeamLogo team={team(box.awayId)} size={20} />{team(box.awayId)?.abbr} @ {team(box.homeId)?.abbr}<TeamLogo team={team(box.homeId)} size={20} /></span> : "Box score"}
      subtitle={box ? shortDate(box.date, tz) : undefined}>
      <div className="space-y-4 pb-2">
        {box && (
          <div className="flex items-center justify-center gap-4 rounded-lg bg-card-2 py-3">
            {sideIds.map((id, i) => {
              const sc = id === box.homeId ? box.homeScore : box.awayScore;
              return (
                <div key={id} className={cn("flex items-center gap-2", i === 1 && "flex-row-reverse")}>
                  <TeamLogo team={team(id)} size={30} />
                  <span className={cn("text-center", i === 1 && "text-right")}>
                    <span className="block text-[11px] text-ink-3">{team(id)?.abbr}{i === 1 ? " · home" : ""}</span>
                    <Num className={cn("block text-2xl", !winner || winner === id ? "text-ink" : "text-ink-3")}>{String(sc)}</Num>
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {children}

        {loading && !box ? <div className="h-40 animate-pulse rounded-lg bg-card-2" /> : !box ? (
          <p className="text-xs text-ink-3">No box score for this game in the data.</p>
        ) : (
          <>
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-sm text-ink">Missing</h3>
                <span className="text-[10px] text-ink-3">Regulars who didn't play</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {sideIds.map((id) => {
                  const list = box.sides[id]?.missing ?? [];
                  return (
                    <div key={id} className="rounded-lg bg-card-2 p-2.5">
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs text-ink-2"><TeamLogo team={team(id)} size={16} /> {team(id)?.abbr}</div>
                      {list.length ? (
                        <ul className="space-y-1">
                          {list.map((m) => {
                            const pl = slate?.players[m.playerId];
                            return (
                              <li key={m.playerId} className="flex items-center gap-2 text-xs">
                                <span className={cn("rounded-[3px] px-1 text-[9px] leading-4", m.status === "DNP" ? "bg-card-3 text-ink-2" : "bg-neg-soft text-neg")}>{m.status}</span>
                                {pl ? <Link to={playerHref(adapter.sport, pl)} onClick={onClose} className="min-w-0 flex-1 truncate text-ink hover:underline">{m.name}</Link> : <span className="min-w-0 flex-1 truncate text-ink">{m.name}</span>}
                                <span className="shrink-0 truncate text-[10px] text-ink-3">{m.reason ?? ""}</span>
                                <Num className="w-16 shrink-0 text-right text-[10px] text-ink-3">{nfl ? `${Math.round(m.mpg)}% snaps` : `${m.mpg} mpg`}</Num>
                              </li>
                            );
                          })}
                        </ul>
                      ) : <p className="text-[11px] text-ink-3">Full strength.</p>}
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-sm text-ink">Box score</h3>
                <Segmented size="sm" value={shown ?? ""} onChange={setSide} options={sideIds.map((id) => ({ value: id, label: team(id)?.abbr ?? id }))} />
              </div>
              <div className="-mx-1 overflow-x-auto">
                <table className="w-full min-w-[620px] text-xs">
                  <thead>
                    <tr className="border-b border-line text-[10px] text-ink-3">
                      <th className="py-1.5 pl-1 text-left font-normal">Player</th>
                      {[...ui.box.map((b) => b.label), ...(nfl ? [] : ["+/-"])].map((h) => <th key={h} className="px-1 text-right font-normal">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {(cur?.players ?? []).map((p, i, arr) => {
                      const st = p.stats;
                      const pl = slate?.players[p.playerId];
                      const mine = p.playerId === highlight;
                      return (
                        <tr key={p.playerId} className={cn("border-b border-line last:border-b-0", mine && "bg-accent-soft", !nfl && i > 0 && arr[i - 1].starter && !p.starter && "border-t-2 border-t-line-2")}>
                          <td className="py-1.5 pl-1"><span className="flex items-center gap-1">
                            {pl ? (
                              <Link to={playerHref(adapter.sport as SportId, pl)} onClick={onClose} className={cn("flex items-center gap-1.5 hover:underline", mine ? "text-accent" : "text-ink")}>
                                <PlayerFace player={pl} team={team(pl.teamId)} size={20} badge={false} /> <span className="max-w-32 truncate">{p.name}</span>
                              </Link>
                            ) : <span className="text-ink">{p.name}</span>}
                            {(p.starter || nfl) && <span className="text-[9px] text-ink-3">{p.position}</span>}
                          </span></td>
                          {ui.box.map((b) => b.get(st)).map((x, k) => (
                            <td key={k} className={cn("px-1 text-right tabular-nums", k === 1 ? "text-ink" : "text-ink-2")}><Num>{String(x ?? 0)}</Num></td>
                          ))}
                          {!nfl && <td className={cn("px-1 text-right tabular-nums", (st.pm ?? 0) > 0 ? "text-pos" : (st.pm ?? 0) < 0 ? "text-neg" : "text-ink-3")}><Num>{signed(Math.round(st.pm ?? 0), 0)}</Num></td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-1.5 text-[10px] text-ink-3">{nfl ? "Quarterbacks, backs, receivers and tight ends, most snaps first." : "Starters first, then the bench by minutes."} Tap a name to open that player.</p>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** One of the page player's games: his line against the line on screen above both box scores. */
export function PlayerGameSheet({ g, onClose }: { g: GameRecord; onClose: () => void }) {
  const v = useView();
  const ui = sportUi(v.sport);
  const nfl = v.sport === "nfl";
  const value = v.market.value(g.stats);
  const sd = value > v.line ? "over" : value < v.line ? "under" : "push";
  return (
    <GameSheet gameId={g.id} teamId={g.teamId} highlight={v.data.player.id} onClose={onClose}>
      <div className="rounded-lg border border-line px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] text-ink-3 uppercase">
          <span>{v.data.player.name}</span>
          <span className={g.win ? "text-pos" : "text-neg"}>{g.win ? "Won" : "Lost"} <Num>{`${g.teamScore}-${g.oppScore}`}</Num>{g.postseason ? " · playoffs" : ""}</span>
        </div>
        <div className="grid grid-cols-4 gap-x-2 gap-y-1.5 text-xs sm:grid-cols-9">
          <Cell k={v.market.short} val={formatLine(value)} tone={TEXT[sd]} />
          {ui.cells(g.stats, g).map(([k, val]) => <Cell key={k} k={k} val={val} tone={k === "Fouls" && !nfl && foulTrouble(g.stats) ? "text-warn" : undefined} />)}
          <Cell k="Opp DvP" val={`#${v.oppRank(g.opp)}`} />
          <Cell k="Rest" val={g.rest === null ? "-" : !nfl && g.rest === 0 ? "B2B" : nfl && g.rest >= 10 ? "Bye" : `${g.rest}d`} />
          <Cell k="Role" val={g.starter ? "Start" : "Bench"} />
        </div>
        {!nfl && foulTrouble(g.stats) && (
          <p className="mt-2 text-xs text-warn">
            Foul trouble{g.stats.q1pf != null ? `: ${g.stats.q1pf} in the first quarter, ${g.stats.h1pf ?? 0} by half-time, ${g.stats.pf ?? 0} in all.` : `: ${g.stats.pf ?? 0} fouls.`}
          </p>
        )}
      </div>
    </GameSheet>
  );
}

function Cell({ k, val, tone }: { k: string; val: string; tone?: string }) {
  return (
    <div>
      <div className="text-[10px] text-ink-3">{k}</div>
      <div className={tone ?? "text-ink"}><Num>{val}</Num></div>
    </div>
  );
}
