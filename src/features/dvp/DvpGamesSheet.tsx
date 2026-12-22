import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { Sheet } from "@/components/Sheet";
import { Num, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface DvpSheetGame {
  key: string;
  date: string;
  opp: ReactNode;
  score?: string;
  total: Record<string, number>;
  players: { id: string; name: string; href?: string; stats: Record<string, number> }[];
}

const fmt = (v: number | undefined) => (v == null ? "-" : Number.isInteger(v) ? String(v) : v.toFixed(1));

/**
 * The games behind a DvP row: each one with the group's total and every opposing player from the group,
 * so you can see who made up the average. The column tapped is highlighted.
 */
export function DvpGamesSheet({ open, onClose, title, subtitle, cols, focus, avg, games, loading, empty }: {
  open: boolean; onClose: () => void;
  title: ReactNode; subtitle?: ReactNode;
  cols: { key: string; label: string }[];
  focus?: string | null;
  avg: Record<string, number | undefined>;
  games: DvpSheetGame[] | null;
  loading?: boolean;
  empty?: string;
}) {
  const grid = { gridTemplateColumns: `minmax(190px,2.2fr) repeat(${cols.length}, minmax(38px,1fr))` };
  const cell = (k: string, v: number | undefined, strong?: boolean) => (
    <span key={k} className={cn("px-1 text-right", focus === k ? "rounded-[3px] bg-def-soft text-def" : strong ? "text-ink" : "text-ink-2")}><Num>{fmt(v)}</Num></span>
  );
  return (
    <Sheet open={open} onClose={onClose} title={title} subtitle={subtitle} size="lg">
      {loading || !games ? <Skeleton className="h-64" /> : !games.length ? <p className="py-6 text-sm text-ink-3">{empty ?? "No games in this window."}</p> : (
        <div className="-mx-1 overflow-x-auto">
          <div className="min-w-[600px] text-xs">
            <div className="grid items-center gap-x-1 border-b border-line px-1 pb-1.5 text-[10px] text-ink-3 uppercase" style={grid}>
              <span>Game</span>
              {cols.map((c) => <span key={c.key} className={cn("px-1 text-right", focus === c.key && "text-def")}>{c.label}</span>)}
            </div>
            <div className="grid items-center gap-x-1 border-b border-line bg-card-2 px-1 py-1.5" style={grid}>
              <span className="text-ink">Average a game</span>
              {cols.map((c) => cell(c.key, avg[c.key], true))}
            </div>
            {games.map((g) => (
              <div key={g.key} className="border-b border-line">
                <div className="grid items-center gap-x-1 px-1 pt-2 pb-1" style={grid}>
                  <span className="flex min-w-0 items-center gap-1.5 text-ink">
                    <span className="shrink-0 text-[10px] text-ink-3">{g.date}</span>
                    <span className="flex shrink-0 items-center gap-1">{g.opp}</span>
                    {g.score && <Num className="shrink-0 text-[10px] text-ink-3">{g.score}</Num>}
                  </span>
                  {cols.map((c) => cell(c.key, g.total[c.key], true))}
                </div>
                {g.players.map((p) => (
                  <div key={p.id} className="grid items-center gap-x-1 px-1 py-0.5 text-[11px]" style={grid}>
                    <span className="truncate pl-3 text-ink-3">
                      {p.href ? <Link to={p.href} className="hover:text-accent">{p.name}</Link> : p.name}
                    </span>
                    {cols.map((c) => <span key={c.key} className={cn("px-1 text-right text-ink-3", focus === c.key && "text-def/80")}><Num>{fmt(p.stats[c.key])}</Num></span>)}
                  </div>
                ))}
                <div className="h-1.5" />
              </div>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  );
}
