import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ordinal } from "@/lib/format";

/** Colours for the two sides, used everywhere on the match page so each team reads at a glance. */
export const HOME_C = "var(--accent)";
export const AWAY_C = "#9d7bff";

export const pctS = (x: number) => `${Math.round(x * 100)}%`;
export const fmtV = (v: number, fmt?: "pct" | "int" | "dec") => (fmt === "pct" ? pctS(v) : fmt === "int" ? String(Math.round(v)) : v.toFixed(v >= 10 ? 1 : 2));

/** Green when the rank is good for the side, red when it is bad, by quarters of the table. */
export function rankTone(rank: number, n: number, better: "high" | "low") {
  const q = Math.ceil(n / 4);
  const good = better === "high" ? rank <= q : rank > n - q;
  const bad = better === "high" ? rank > n - q : rank <= q;
  return good ? "text-pos" : bad ? "text-neg" : "text-ink-3";
}

export function RankTag({ rank, n, better, className }: { rank: number; n: number; better: "high" | "low"; className?: string }) {
  return <span className={cn("text-[10px]", rankTone(rank, n, better), className)} title={`${ordinal(rank)} most of ${n}`}>{ordinal(rank)}</span>;
}

/** Two values from the middle out, each side's bar as its share of the pair. */
export function Compare({ label, a, b, ra, rb, fmt, better = "high", colors = [HOME_C, AWAY_C] }: {
  label: string; a: number | null; b: number | null; ra?: [number, number]; rb?: [number, number]; fmt?: "pct" | "int" | "dec"; better?: "high" | "low"; colors?: [string, string];
}) {
  const sa = a ?? 0, sb = b ?? 0;
  const tot = sa + sb || 1;
  const aWins = better === "high" ? sa > sb : sa < sb;
  const bWins = better === "high" ? sb > sa : sb < sa;
  return (
    <div className="py-1.5">
      <div className="mb-1 grid grid-cols-[1fr_auto_1fr] items-baseline gap-2 text-xs">
        <span className="flex items-baseline gap-1.5">
          <Num className={cn("text-sm", aWins ? "text-ink" : "text-ink-2")}>{a == null ? "-" : fmtV(a, fmt)}</Num>
          {ra && <RankTag rank={ra[0]} n={ra[1]} better={better} />}
        </span>
        <span className="text-center text-[11px] text-ink-3">{label}</span>
        <span className="flex items-baseline justify-end gap-1.5">
          {rb && <RankTag rank={rb[0]} n={rb[1]} better={better} />}
          <Num className={cn("text-sm", bWins ? "text-ink" : "text-ink-2")}>{b == null ? "-" : fmtV(b, fmt)}</Num>
        </span>
      </div>
      <div className="flex h-1.5 gap-1">
        <span className="flex flex-1 justify-end overflow-hidden rounded-l-full bg-card-3">
          <span className="h-full rounded-l-full" style={{ width: `${(sa / tot) * 100}%`, background: colors[0], opacity: aWins ? 1 : 0.45 }} />
        </span>
        <span className="flex flex-1 overflow-hidden rounded-r-full bg-card-3">
          <span className="h-full rounded-r-full" style={{ width: `${(sb / tot) * 100}%`, background: colors[1], opacity: bWins ? 1 : 0.45 }} />
        </span>
      </div>
    </div>
  );
}

/** A chance as a bar: the fill is the probability, coloured by how likely. */
export function ChanceBar({ p, className }: { p: number; className?: string }) {
  return (
    <span className={cn("block h-1 overflow-hidden rounded-full bg-card-3", className)}>
      <span className={cn("block h-full rounded-full", p >= 0.6 ? "bg-pos" : p >= 0.4 ? "bg-accent" : p >= 0.25 ? "bg-warn" : "bg-neg")} style={{ width: `${Math.min(100, p * 100)}%` }} />
    </span>
  );
}

export function PanelHead({ title, note, right }: { title: string; note?: string; right?: React.ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-2 border-b border-line px-3.5 py-2.5">
      <div className="min-w-0">
        <h2 className="text-sm text-ink">{title}</h2>
        {note && <p className="mt-0.5 text-[11px] leading-snug text-ink-3">{note}</p>}
      </div>
      {right}
    </header>
  );
}
