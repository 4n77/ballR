import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface SwitchPlayer {
  id: string;
  name: string;
  href: string;
  face: ReactNode;
  /** Which team button he falls under. */
  team: string;
  line: number | null;
  /** Price for the side being viewed, already formatted. */
  price?: string;
  /** For sorting: his expected output (line, or projection when there's no line). */
  rank: number;
}

export interface SwitchTeam { key: string; label: string; logo: ReactNode }

const surname = (n: string) => { const p = n.trim().split(/\s+/); return p.length > 1 ? p.slice(1).join(" ") : n; };

/**
 * Everyone in this game with a line on the stat being viewed, so you can hop between them without
 * losing the market. Both teams or one, biggest line first. Shown under the chart in place of the summary row.
 */
export function PlayerSwitch({ players, teams, current, stat }: { players: SwitchPlayer[]; teams: SwitchTeam[]; current: string; stat: string }) {
  const [team, setTeam] = useState<string>("all");
  const shown = players.filter((p) => team === "all" || p.team === team).sort((a, b) => b.rank - a.rank);
  const row = useRef<HTMLDivElement>(null);
  // Keep the player being viewed in sight when the page opens or the team changes.
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && row.current) row.current.scrollLeft = el.offsetLeft - row.current.clientWidth / 2 + el.clientWidth / 2;
  }, [team, current]);
  if (players.length < 2) return null;
  return (
    <div className="mt-2 rounded-md border border-line">
      <div className="flex items-center gap-2 border-b border-line px-2 py-1.5">
        <span className="min-w-0 flex-1 truncate text-[11px] text-ink-3">{stat} in this game</span>
        <div role="tablist" className="flex shrink-0 gap-1">
          {[{ key: "all", label: "Both", logo: null as ReactNode }, ...teams].map((t) => (
            <button key={t.key} role="tab" aria-selected={team === t.key} aria-label={t.label} onClick={() => setTeam(t.key)}
              className={cn("flex h-7 min-w-9 items-center justify-center gap-1 rounded-md border px-2 text-[11px]", team === t.key ? "border-accent bg-accent-soft text-ink" : "border-line text-ink-2")}>
              {t.logo ?? t.label}
            </button>
          ))}
        </div>
      </div>
      <div ref={row} className="no-scrollbar flex gap-1 overflow-x-auto px-1.5 py-2">
        {shown.map((p) => {
          const me = p.id === current;
          return (
            <Link key={p.id} to={p.href} replace aria-current={me ? "page" : undefined}
              className={cn("flex w-[68px] shrink-0 flex-col items-center gap-1 rounded-md px-1 py-1.5 text-center", me ? "bg-card-3" : "hover:bg-card-2")}>
              <span className="relative flex size-10 shrink-0 items-center justify-center leading-none">
                {me && <span aria-hidden className="pointer-events-none absolute -inset-[3px] rounded-full border-2 border-accent" />}
                <span className="relative flex">{p.face}</span>
              </span>
              <span className={cn("w-full truncate text-[11px] leading-tight", me ? "text-ink" : "text-ink-2")}>{surname(p.name)}</span>
              <span className="text-[10px] leading-none whitespace-nowrap">
                <Num className="text-ink">{p.line == null ? "-" : String(p.line)}</Num>
                {p.price && <Num className="ml-1 text-accent">{p.price}</Num>}
              </span>
            </Link>
          );
        })}
        {!shown.length && <p className="px-2 py-3 text-xs text-ink-3">No one on this side has a line for this stat.</p>}
      </div>
    </div>
  );
}
