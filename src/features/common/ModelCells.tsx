import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface ModelCell { k: string; v: string; tone?: string }

/** The model's numbers in one compact row, sat inside the pick card. */
export function ModelCells({ cells, note, className }: { cells: ModelCell[]; note?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dl className="grid gap-px overflow-hidden rounded-md border border-line bg-line text-center" style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}>
        {cells.map((c) => (
          <div key={c.k} className="bg-card-2 px-1 py-1">
            <dt className="truncate text-[10px] text-ink-3">{c.k}</dt>
            <dd className={cn("text-sm leading-tight", c.tone ?? "text-ink")}><Num>{c.v}</Num></dd>
          </div>
        ))}
      </dl>
      {note && <p className="mt-1 truncate text-[10px] text-ink-3">{note}</p>}
    </div>
  );
}

/** Colour for a chance on the side on screen. */
export const chanceTone = (p: number) => (p >= 0.55 ? "text-pos" : p <= 0.45 ? "text-neg" : "text-ink");

/**
 * The defence line's yellow scale (bottom, middle, top) from cells that know both their value and
 * their height on the chart: height = (value - lo) / (hi - lo), so two different cells give lo and hi.
 */
export function defAxisFrom(cells: ({ allowed: number; y: number } | null | undefined)[], digits = 2): [string, string, string] | undefined {
  const xs = cells.filter((c): c is { allowed: number; y: number } => !!c);
  const a = xs[0];
  const b = xs.find((c) => Math.abs(c.y - (a?.y ?? 0)) > 0.05);
  if (!a || !b) return undefined;
  const range = (a.allowed - b.allowed) / (a.y - b.y);
  const lo = a.allowed - a.y * range;
  const f = (x: number) => x.toFixed(digits);
  return [f(lo), f(lo + range / 2), f(lo + range)];
}
