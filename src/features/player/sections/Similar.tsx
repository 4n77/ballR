import { useState } from "react";
import { BookBadge, Card, Chip, Empty, Num, Select, Skeleton } from "@/components/ui";
import { useAdapter, useAsync, useSlate } from "@/data/hooks";
import { formatLine, shortName, signed } from "@/lib/format";
import { cn } from "@/lib/cn";
import { bookMeta } from "../../feed/PropCard";
import { PlayerFace } from "@/components/media";
import { GameSheet } from "../GameSheet";
import type { MarketDef, PlayerDetail } from "@/data/types";


export function SimilarSection({ data, market }: { data: PlayerDetail; market: MarketDef }) {
  const adapter = useAdapter();
  const { data: slate } = useSlate();
  const [pos, setPos] = useState(data.player.position);
  const [open, setOpen] = useState<{ gameId: string; playerId: string; teamId?: string } | null>(null);
  const rows = useAsync(() => adapter.getSimilar(data.player.id, data.opponent.id, pos, market.id), [data.player.id, pos, market.id]);
  const opp = data.opponent.abbr;

  const withLine = rows.data?.filter((r) => r.line !== null) ?? [];
  const overs = withLine.filter((r) => r.value > (r.line ?? 0)).length;
  const avgDiff = withLine.length ? withLine.reduce((a, r) => a + (r.value - (r.line ?? 0)), 0) / withLine.length : 0;
  const avgLine = withLine.length ? withLine.reduce((a, r) => a + (r.line ?? 0), 0) / withLine.length : 1;

  return (
    <Card>
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <div>
          <h3 className="text-base text-ink">
            Other {adapter.positionNames[pos] ?? `${pos}s`} vs {opp}
          </h3>
          <p className="mt-0.5 text-xs text-ink-3">{market.label}, last 40 days, players with similar output</p>
        </div>
        <Select label="Position" value={pos} onChange={setPos} options={adapter.positions.map((p) => ({ value: p, label: p }))} className="w-24" />
      </div>
      {withLine.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-4 pt-3">
          <Chip tone={overs / withLine.length >= 0.5 ? "pos" : "neg"}>
            {overs}/{withLine.length} beat their average
          </Chip>
          <Chip tone={avgDiff >= 0 ? "pos" : "neg"}>
            Avg diff {signed(avgDiff)} ({signed((avgDiff / avgLine) * 100)}%)
          </Chip>
        </div>
      )}

      {!rows.data ? (
        <Skeleton className="m-4 h-64" />
      ) : rows.data.length === 0 ? (
        <Empty title={`No similar ${adapter.positionNames[pos] ?? pos} against ${opp} lately`} body="Try another position." />
      ) : (
        <div className="mt-3 border-t border-line">
          <div className="grid grid-cols-[1fr_44px_104px] px-4 py-2.5 text-[11px] text-ink-3">
            <span>Player</span>
            <span className="text-right">Min</span>
            <span className="text-right">Result</span>
          </div>
          {rows.data.map((r, i) => {
            const p = slate?.players[r.playerId];
            const team = p ? slate?.teams[p.teamId] : null;
            const over = r.line !== null && r.value > r.line;
            const b = r.book && r.book !== "model" ? bookMeta(adapter.books, r.book) : null;
            const pctBar = r.line ? Math.min(100, (r.value / (r.line * 1.6)) * 100) : 0;
            return (
              <button key={i} disabled={!r.gameId} onClick={() => r.gameId && setOpen({ gameId: r.gameId, playerId: r.playerId, teamId: p?.teamId })} className="grid w-full grid-cols-[1fr_44px_104px] items-center border-t border-line px-4 py-3 text-left transition-colors enabled:hover:bg-card-2">
                <div className="flex min-w-0 items-center gap-3">
                  <PlayerFace player={p} team={team} size={36} />
                  <div className="min-w-0">
                    <div className="truncate text-sm text-ink">
                      {p ? shortName(p.name) : r.playerId} <span className="text-xs text-ink-3">{team?.abbr}</span>
                    </div>
                    <div className="text-xs text-ink-3">
                      {r.daysAgo === 1 ? "a day" : `${r.daysAgo} days`} ago {r.home ? "vs" : "@"} {opp}
                      {r.result && <span className={r.result === "W" ? "text-pos" : "text-neg"}> · {r.result}</span>}
                    </div>
                  </div>
                </div>
                <div className="text-right text-sm text-ink-2"><Num>{adapter.sport === "nfl" ? `${r.minutes}%` : `${r.minutes}m`}</Num></div>
                <div className="flex flex-col items-end">
                  <span className={cn("text-base", r.line === null ? "text-ink" : over ? "text-pos" : "text-neg")}>
                    <Num>{formatLine(r.value)}</Num> <span className="text-[10px] text-ink-3">{market.short}</span>
                  </span>
                  <div className="relative mt-1 h-1 w-20 rounded-full bg-card-3">
                    {r.line !== null && (
                      <>
                        <div className={cn("h-full rounded-full", over ? "bg-pos" : "bg-neg")} style={{ width: `${pctBar}%` }} />
                        <div className="absolute -top-0.5 h-2 w-0.5 bg-ink" style={{ left: `${100 / 1.6}%` }} />
                      </>
                    )}
                  </div>
                  <span className="mt-1 flex items-center gap-1 whitespace-nowrap text-[11px] text-ink-3">
                    {r.line === null ? "No avg" : <>Avg <Num>{formatLine(r.line)}</Num></>}
                    {b && <BookBadge code={b.code} name={b.name} size={14} />}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
      {open && <GameSheet gameId={open.gameId} teamId={open.teamId} highlight={open.playerId} onClose={() => setOpen(null)} />}
      <div className="flex justify-center gap-5 border-t border-line px-4 py-3 text-xs text-ink-3">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-pos" /> Beat their average</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-neg" /> Fell short</span>
      </div>
    </Card>
  );
}
