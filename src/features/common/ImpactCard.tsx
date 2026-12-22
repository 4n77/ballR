import { useState, type ReactNode } from "react";
import { ChevronDown, TrendingDown, TrendingUp } from "lucide-react";
import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Impact, ImpactSide } from "@/stats/impact";

const TIER = {
  key: { label: "Key player", cls: "bg-neg-soft text-neg" },
  rotation: { label: "Rotation", cls: "bg-yellow-soft text-yellow" },
  minor: { label: "Fringe", cls: "bg-card-3 text-ink-3" },
} as const;

/**
 * One absent player: who he is to them (minutes and output), the team's results with and without him
 * from real games, who picks up the slack, and a plain read with its sample size. Fringe players
 * stay folded: their absence rarely moves anything.
 */
export function ImpactCard({ face, name, status, impact, unit, mateName, extraRows }: {
  face: ReactNode;
  name: ReactNode;
  status: ReactNode;
  impact: Impact;
  /** "pts", "goals". */
  unit: string;
  mateName: (id: string) => ReactNode;
  /** Sport-specific rows under the result rows, e.g. shots for and against. */
  extraRows?: { label: string; with: number; without: number; better: "up" | "down"; dp?: number }[];
}) {
  const { role, with: a, without: b, verdict } = impact;
  const [open, setOpen] = useState(role.tier !== "minor");
  const t = TIER[role.tier];
  const draws = a.d + b.d > 0;
  const rec = (s: ImpactSide) => (draws ? `${s.w}-${s.d}-${s.l}` : `${s.w}-${s.l}`);
  const rows: { label: string; with: number; without: number; better: "up" | "down"; dp?: number; pct?: boolean }[] = [
    { label: "Win rate", with: a.winPct * 100, without: b.winPct * 100, better: "up", dp: 0, pct: true },
    { label: `${cap(unit)} scored`, with: a.for, without: b.for, better: "up" },
    { label: `${cap(unit)} allowed`, with: a.against, without: b.against, better: "down" },
    { label: "Margin", with: a.margin, without: b.margin, better: "up" },
    ...(extraRows ?? []),
  ];
  return (
    <div className="border-b border-line last:border-b-0">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-card-2">
        {face}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm text-ink">{name}</span>
            <span className={cn("shrink-0 rounded-[4px] px-1.5 py-0.5 text-[9px] tracking-wide uppercase", t.cls)}>{t.label}</span>
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-ink-3">
            {status}
            <span><Num className="text-ink-2">{role.min.toFixed(0)}</Num> min</span>
            {role.line.map((x) => <span key={x.label}><Num className="text-ink-2">{x.value.toFixed(1)}</Num> {x.label}</span>)}
          </span>
        </span>
        {b.n > 0 && (
          <span className={cn("shrink-0 text-right text-xs", verdict.tone === "neg" ? "text-neg" : verdict.tone === "pos" ? "text-pos" : "text-ink-2")}>
            <Num className="block">{`${b.margin - a.margin > 0 ? "+" : ""}${(b.margin - a.margin).toFixed(1)}`}</Num>
            <span className="block text-[9px] text-ink-3">margin w/o</span>
          </span>
        )}
        <ChevronDown size={14} className={cn("shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-3 px-4 pb-4">
          {b.n > 0 ? (
            <>
              <div className="grid grid-cols-[minmax(0,1fr)_64px_64px_58px] items-center gap-x-2 gap-y-1.5 rounded-lg bg-card-2 px-3 py-2.5 text-xs">
                <span className="text-[10px] text-ink-3 uppercase">Team</span>
                <span className="text-right text-[10px] text-ink-3 uppercase">With</span>
                <span className="text-right text-[10px] text-ink-3 uppercase">Without</span>
                <span className="text-right text-[10px] text-ink-3 uppercase">Change</span>
                <span className="text-ink-2">Record</span>
                <Num className="text-right text-ink">{rec(a)}</Num>
                <Num className="text-right text-ink">{rec(b)}</Num>
                <span />
                {rows.map((r) => {
                  const d = r.without - r.with;
                  const good = r.better === "up" ? d > 0 : d < 0;
                  const dp = r.dp ?? 1;
                  const big = Math.abs(d) >= (r.pct ? 5 : 1);
                  return (
                    <Row key={r.label} label={r.label}
                      a={`${r.with.toFixed(dp)}${r.pct ? "%" : ""}`} b={`${r.without.toFixed(dp)}${r.pct ? "%" : ""}`}
                      d={`${d > 0 ? "+" : ""}${d.toFixed(dp)}${r.pct ? "%" : ""}`}
                      tone={!big ? "text-ink-3" : good ? "text-pos" : "text-neg"} icon={big ? (d > 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />) : null} />
                  );
                })}
              </div>
              <WinBars a={a.winPct} b={b.winPct} />
            </>
          ) : null}
          <p className={cn("text-xs leading-snug", verdict.tone === "neg" ? "text-neg" : verdict.tone === "pos" ? "text-pos" : "text-ink-2")}>
            {verdict.text}{verdict.small && b.n > 0 ? <span className="text-ink-3"> Small sample: treat as a hint, not proof.</span> : null}
          </p>
          <div className="flex flex-wrap gap-1.5 text-[10px] text-ink-3">
            {impact.bySeason.map((s) => (
              <span key={s.season} className="rounded-[4px] bg-card-2 px-1.5 py-0.5">
                {s.season === "current" ? "This season" : "Last season"}: <Num className="text-ink-2">{String(s.with)}</Num> with, <Num className="text-ink-2">{String(s.without)}</Num> without
              </span>
            ))}
          </div>
          {impact.mates.length > 0 && (
            <div>
              <div className="mb-1 text-[10px] tracking-wider text-ink-3 uppercase">Who picks it up</div>
              <ul className="space-y-1">
                {impact.mates.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate text-ink-2">{mateName(m.id)}</span>
                    <span className="text-ink-3"><Num>{m.with.toFixed(1)}</Num> → <Num className="text-ink">{m.without.toFixed(1)}</Num> {m.stat}</span>
                    <Num className={cn("w-12 text-right", m.delta > 0 ? "text-pos" : "text-neg")}>{`${m.delta > 0 ? "+" : ""}${m.delta.toFixed(1)}`}</Num>
                    <span className="w-9 text-right text-[10px] text-ink-3"><Num>{String(m.games)}</Num>g</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function Row({ label, a, b, d, tone, icon }: { label: string; a: string; b: string; d: string; tone: string; icon: ReactNode }) {
  return (
    <>
      <span className="text-ink-2">{label}</span>
      <Num className="text-right text-ink">{a}</Num>
      <Num className="text-right text-ink">{b}</Num>
      <span className={cn("inline-flex items-center justify-end gap-0.5", tone)}>{icon}<Num>{d}</Num></span>
    </>
  );
}

function WinBars({ a, b }: { a: number; b: number }) {
  return (
    <div className="space-y-1">
      {[["With", a, "bg-accent"], ["Without", b, b < a - 0.05 ? "bg-neg" : "bg-ink-3"]].map(([l, p, c]) => (
        <div key={l as string} className="flex items-center gap-2 text-[10px] text-ink-3">
          <span className="w-12">{l as string}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-card-3"><span className={cn("block h-full rounded-full", c as string)} style={{ width: `${Math.max(2, (p as number) * 100)}%` }} /></span>
          <Num className="w-9 text-right text-ink-2">{`${Math.round((p as number) * 100)}%`}</Num>
        </div>
      ))}
    </div>
  );
}
