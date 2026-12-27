import type { ReactNode } from "react";
import { Num } from "@/components/ui";
import type { Team } from "@/data/types";
import { TeamLogo } from "@/components/media";
import { cn } from "@/lib/cn";

/** Text colour for a defence rank (1 allows the least): green when soft for the player, red when tough, grey in between. */
export function rankTone(rank: number | null | undefined, n: number) {
  if (rank == null) return "text-ink";
  const r = (rank * 30) / Math.max(1, n);
  return r >= 19 ? "text-pos" : r <= 11 ? "text-neg" : "text-ink-2";
}

/** Rank 1 allows the least. Green when soft for the player, red when tough. */
export function RankChip({ rank, n }: { rank: number; n: number }) {
  const r = (rank * 30) / Math.max(1, n);
  const cls = r >= 24 ? "bg-pos text-bg" : r >= 19 ? "bg-pos-soft text-pos" : r <= 6 ? "bg-neg text-bg" : r <= 11 ? "bg-neg-soft text-neg" : "bg-card-3 text-ink-2";
  return <span className={cn("inline-flex min-w-9 justify-center rounded-[4px] px-1 text-[11px] leading-5", cls)}><Num>{`#${rank}`}</Num></span>;
}

export function CardCell({ k, v, sub, tone }: { k: string; v: string; sub?: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[10px] text-ink-3">{k}</div>
      <div className={cn("text-sm", tone ?? "text-ink")}><Num>{v}</Num>{sub && <span className="ml-1 text-[9px] text-ink-3">{sub}</span>}</div>
    </div>
  );
}

export interface DefRow { key: string; label: string; allowed: number; rank: number; focus: boolean; digits?: number }

/** The coming-game card for sports with their own player pages: header, the pick, game numbers and the opponent's defence. */
export function NextCard({ opp, home, when, title, pick, game, defTitle, rows, n, note }: {
  opp: Team; home: boolean; when: string; title: string; pick: ReactNode; game?: ReactNode; defTitle: string; rows: DefRow[]; n: number; note: string;
}) {
  return (
    <div className="text-xs">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <TeamLogo team={opp} size={18} />
        <span className="min-w-0 flex-1 truncate text-ink">{home ? "v" : "@"} {opp.name}</span>
        <span className="shrink-0 text-[10px] text-ink-3"><Num>{when}</Num></span>
      </div>
      <div className="border-b border-line px-3 py-2">
        <div className="text-[10px] text-ink-3 uppercase">{title}</div>
        <div className="mt-1 grid grid-cols-3 gap-2">{pick}</div>
      </div>
      {game && <div className="grid grid-cols-2 gap-2 border-b border-line px-3 py-2">{game}</div>}
      <div className="px-3 py-2">
        <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-ink-3 uppercase">
          <span className="truncate">{defTitle}</span>
          <span className="shrink-0 normal-case">#1 toughest</span>
        </div>
        {rows.length === 0 ? <p className="text-[11px] text-ink-3">No defence split yet.</p> : (
          <ul className="space-y-0.5">
            {rows.map((r) => (
              <li key={r.key} className={cn("flex items-center gap-2 rounded px-1 py-0.5", r.focus && "bg-card-2")}>
                <span className={cn("min-w-0 flex-1 truncate", r.focus ? "text-ink" : "text-ink-2")}>{r.label} allowed</span>
                <Num className="w-10 text-right text-ink-2">{r.allowed.toFixed(r.digits ?? 2)}</Num>
                <RankChip rank={r.rank} n={n} />
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1.5 text-[10px] text-ink-3">{note}</p>
      </div>
    </div>
  );
}
