import { useMemo, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { Num, Segmented } from "@/components/ui";
import { cn } from "@/lib/cn";
import { dayMonth, formatLine } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import type { GameLogEntry, MarketDef, Team } from "@/data/types";

type Win = "5" | "10" | "20" | "all";

/**
 * The page's main picture: every recent game for this market against a line you can move.
 * Moving the line re-counts the hit rate, so alternate lines can be checked in place.
 */
export function GameLogChart({
  log, market, line, teams, opponentId,
}: {
  log: GameLogEntry[]; // newest first
  market: MarketDef;
  line: number;
  teams: Record<string, Team>;
  opponentId: string;
}) {
  const tz = useTimeZone();
  const [win, setWin] = useState<Win>("10");
  const [alt, setAlt] = useState<number | null>(null);
  const yes = market.kind === "yesno";
  const L = yes ? 0.5 : alt ?? line;

  const games = useMemo(() => {
    const list = win === "all" ? log : log.slice(0, Number(win));
    return list.slice().reverse().map((g) => ({ ...g, v: market.value(g.stats) }));
  }, [log, win, market]);

  const vals = games.map((g) => g.v);
  const hits = vals.filter((v) => v > L).length;
  const avg = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
  const sorted = vals.slice().sort((a, b) => a - b);
  const median = sorted.length ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : 0;
  const max = Math.max(L * 1.5, ...vals, 1);
  const dense = games.length > 20;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <div className="text-sm text-ink-3">
            {yes ? market.label : <>Over <Num>{formatLine(L)}</Num> {market.label.toLowerCase()}</>}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className={cn("text-3xl", hits / Math.max(1, vals.length) >= 0.6 ? "text-pos" : hits / Math.max(1, vals.length) <= 0.4 ? "text-neg" : "text-ink")}>
              <Num>{`${Math.round((hits / Math.max(1, vals.length)) * 100)}%`}</Num>
            </span>
            <span className="text-sm text-ink-2"><Num>{`${hits} of ${vals.length}`}</Num></span>
          </div>
        </div>
        <div className="flex gap-5 text-sm">
          <div><div className="text-xs text-ink-3">Average</div><div className="text-ink"><Num>{avg.toFixed(1)}</Num></div></div>
          <div><div className="text-xs text-ink-3">Median</div><div className="text-ink"><Num>{formatLine(median)}</Num></div></div>
          <div><div className="text-xs text-ink-3">High</div><div className="text-ink"><Num>{String(Math.max(0, ...vals))}</Num></div></div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          size="sm"
          value={win}
          onChange={setWin}
          options={[{ value: "5", label: "L5" }, { value: "10", label: "L10" }, { value: "20", label: "L20" }, { value: "all", label: "Season" }]}
        />
        {!yes && (
          <div className="flex items-center gap-1" aria-label="Test a different line">
            <span className="mr-1 text-xs text-ink-3">Line</span>
            <button onClick={() => setAlt(Math.max(0.5, L - 0.5))} aria-label="Lower line" className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-line-2 text-ink hover:border-accent">
              <Minus size={14} />
            </button>
            <span className={cn("w-12 text-center text-base", alt !== null && alt !== line ? "text-accent" : "text-ink")}><Num>{formatLine(L)}</Num></span>
            <button onClick={() => setAlt(L + 0.5)} aria-label="Raise line" className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-line-2 text-ink hover:border-accent">
              <Plus size={14} />
            </button>
            <button
              onClick={() => setAlt(null)}
              disabled={alt === null || alt === line}
              aria-label="Back to posted line"
              className="ml-1 flex h-8 w-8 items-center justify-center rounded-[6px] text-ink-3 hover:text-ink disabled:opacity-30"
            >
              <RotateCcw size={14} />
            </button>
          </div>
        )}
      </div>

      <div className="mt-4">
        <div className="relative flex h-44 items-end gap-[3px] sm:gap-1.5">
          <div className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-accent" style={{ bottom: `${(L / max) * 84}%` }}>
            <span className="absolute -top-2.5 right-0 bg-card px-1 text-[10px] leading-4 text-accent"><Num>{formatLine(L)}</Num></span>
          </div>
          {games.map((g, i) => {
            const over = g.v > L;
            const vsOpp = g.opponentId === opponentId;
            return (
              <div key={i} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${dayMonth(g.date, tz)} ${g.home ? "v" : "@"} ${teams[g.opponentId]?.abbr ?? ""}: ${g.v} (${g.minutes} min)`}>
                {!dense && <span className={cn("text-[10px]", over ? "text-pos" : "text-neg")}><Num>{String(g.v)}</Num></span>}
                <span
                  className={cn("w-full rounded-[2px] transition-[height] duration-200", over ? "bg-pos" : "bg-neg", vsOpp && "outline outline-2 outline-offset-1 outline-accent")}
                  style={{ height: `${Math.max(2, (g.v / max) * 84)}%` }}
                />
              </div>
            );
          })}
        </div>
        {!dense && (
          <div className="mt-1.5 flex gap-[3px] sm:gap-1.5">
            {games.map((g, i) => (
              <div key={i} className="min-w-0 flex-1 overflow-hidden text-center text-[9px] leading-3 text-ink-3">
                {g.home ? "" : "@"}{teams[g.opponentId]?.abbr ?? ""}
                <br />
                <Num>{dayMonth(g.date, tz)}</Num>
              </div>
            ))}
          </div>
        )}
        <div className="mt-2 flex items-center gap-2 text-xs text-ink-3">
          <span className="inline-block h-2.5 w-2.5 rounded-[2px] outline outline-2 outline-offset-1 outline-accent" />
          Games against {teams[opponentId]?.abbr ?? "tonight's opponent"}
        </div>
      </div>
    </div>
  );
}
