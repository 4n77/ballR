import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check, X } from "lucide-react";
import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";
import { bandLabel, type Band, type MinRange } from "@/stats/bands";

/* ------------------------------------------------------------------ shell */

/**
 * A filter button that says what it is and what it's set to, on two lines, and opens a panel
 * under it. Clear it with the small cross without opening it.
 */
export function FilterButton({ icon, label, value, active, onClear, children, width = 300 }: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  active: boolean;
  onClear?: () => void;
  children: (close: () => void) => ReactNode;
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; max: number; w: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const place = () => {
      const r = btn.current!.getBoundingClientRect();
      const w = Math.min(width, window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
      const below = window.innerHeight - r.bottom - 82, above = r.top - 70;
      setPos(below >= 360 || below >= above ? { left, top: r.bottom + 6, max: below, w } : { left, bottom: window.innerHeight - r.top + 6, max: above, w });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open, width]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (panel.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [open]);

  return (
    <>
      <span className={cn("relative inline-flex shrink-0 items-stretch rounded-[7px] border transition-colors", active ? "border-accent bg-accent-soft" : open ? "border-ink-3 bg-card-2" : "border-line-2 hover:border-ink-3")}>
        <button ref={btn} onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex h-10 items-center gap-2 pr-2 pl-2.5 text-left">
          <span className={cn("shrink-0", active ? "text-accent" : "text-ink-3")}>{icon}</span>
          <span className="leading-none">
            <span className={cn("block text-[9px] tracking-wider uppercase", active ? "text-accent" : "text-ink-3")}>{label}</span>
            <span className={cn("mt-1 block text-xs whitespace-nowrap", active ? "text-ink" : "text-ink-2")}>{value}</span>
          </span>
          {!(active && onClear) && <ChevronDown size={13} className={cn("shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />}
        </button>
        {active && onClear && (
          <button onClick={onClear} aria-label={`Clear ${label}`} className="flex items-center pr-2 text-accent hover:text-ink"><X size={13} /></button>
        )}
      </span>
      {open && pos && createPortal(
        <div ref={panel} style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.w, maxHeight: pos.max }} className="anim-fade fixed z-50 overflow-y-auto overscroll-contain rounded-xl border border-line-2 bg-card p-3 shadow-2xl shadow-black/50">
          {children(() => setOpen(false))}
        </div>,
        document.body,
      )}
    </>
  );
}

export function PanelLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return <div className="mb-1.5 flex items-center justify-between text-[10px] tracking-wider text-ink-3 uppercase"><span>{children}</span>{right}</div>;
}

function Pill({ on, onClick, children, className }: { on: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={cn("h-8 rounded-md border px-2.5 text-xs transition-colors", on ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2 hover:text-ink", className)}>
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ dual range */

/** Two handles on one track. Values snap to `step`. */
export function DualRange({ min, max, step, value, onChange, marks, fmt }: {
  min: number; max: number; step: number;
  value: [number, number];
  onChange: (v: [number, number]) => void;
  marks?: number[];
  fmt: (n: number) => string;
}) {
  const [lo, hi] = value;
  const pct = (x: number) => ((x - min) / (max - min)) * 100;
  const thumb = "pointer-events-none absolute inset-0 h-6 w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-accent [&::-webkit-slider-thumb]:bg-card [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-accent [&::-moz-range-thumb]:bg-card";
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <Num className="text-lg text-ink">{fmt(lo)}</Num>
        <span className="text-[10px] text-ink-3">to</span>
        <Num className="text-lg text-ink">{fmt(hi)}</Num>
      </div>
      <div className="relative h-6">
        <div className="absolute top-1/2 h-1 w-full -translate-y-1/2 rounded-full bg-card-3" />
        <div className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-accent" style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }} />
        <input type="range" aria-label="Minimum" min={min} max={max} step={step} value={lo} onChange={(e) => onChange([Math.min(Number(e.target.value), hi), hi])} className={thumb} />
        <input type="range" aria-label="Maximum" min={min} max={max} step={step} value={hi} onChange={(e) => onChange([lo, Math.max(Number(e.target.value), lo)])} className={thumb} />
      </div>
      {marks && (
        <div className="relative mt-1 h-3 text-[9px] text-ink-3">
          {marks.map((m) => <span key={m} className="absolute -translate-x-1/2" style={{ left: `${pct(m)}%` }}><Num>{fmt(m)}</Num></span>)}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ minutes */

/**
 * Minutes (or TOI) played: drag a window in minutes, or as a share of his average. One button
 * for both, with a few presets.
 */
export function MinutesButton({ label, icon, value, onChange, maxMin, avg, games, fmtMin, count, minLabel }: {
  label: string;
  icon: ReactNode;
  value: MinRange | null;
  onChange: (v: MinRange | null) => void;
  /** Top of the minutes scale. */
  maxMin: number;
  avg: number;
  /** Minutes each game, to show how many fall in the window. */
  games: number[];
  fmtMin?: (n: number) => string;
  /** A second absolute measure, such as snaps played next to snap share. */
  count?: { label: string; games: number[]; avg: number; max: number };
  /** Name of the main measure in the toggle. */
  minLabel?: string;
}) {
  const unit = value?.unit ?? "min";
  const fm0 = fmtMin ?? ((n: number) => `${Math.round(n)}`);
  const fm = unit === "count" ? (n: number) => `${Math.round(n)}` : fm0;
  if (unit === "count" && count) { avg = count.avg; games = count.games; }
  const scale = unit === "pct" ? { min: 0, max: 150, step: 5 } : unit === "count" && count ? { min: 0, max: Math.ceil(count.max / 5) * 5, step: 1 } : { min: 0, max: Math.ceil(maxMin), step: maxMin > 40 ? 5 : 1 };
  const cur: [number, number] = value ? [value.lo, value.hi] : [scale.min, scale.max];
  const set = (u: MinRange["unit"], lo: number, hi: number) => {
    const top = u === "pct" ? 150 : u === "count" && count ? Math.ceil(count.max / 5) * 5 : Math.ceil(maxMin);
    onChange(lo <= 0 && hi >= top ? null : { unit: u, lo, hi });
  };
  const inWin = (m: number) => {
    const x = unit === "pct" ? (avg ? (m / avg) * 100 : 0) : m;
    return x >= cur[0] && x <= cur[1];
  };
  const n = games.filter(inWin).length;
  const shown = value
    ? value.unit === "pct" ? `${value.lo}-${value.hi}% avg` : value.hi >= scale.max ? `${fm(value.lo)}+` : value.lo <= 0 ? `Under ${fm(value.hi)}` : `${fm(value.lo)}-${fm(value.hi)}`
    : `Any · avg ${fm(avg)}`;
  const pctPresets: [string, number, number][] = [["Normal", 85, 115], ["Heavy", 110, 150], ["Light", 0, 85]];
  const minPresets: [string, number, number][] = [
    [`${fm(Math.round(avg * 0.9))}+`, Math.round(avg * 0.9), scale.max],
    [`Under ${fm(Math.round(avg * 0.8))}`, 0, Math.round(avg * 0.8)],
  ];
  return (
    <FilterButton icon={icon} label={label} value={shown} active={!!value} onClear={() => onChange(null)}>
      {() => (
        <div className="space-y-3">
          <div className={cn("grid gap-1 rounded-lg bg-card-2 p-1", count ? "grid-cols-3" : "grid-cols-2")}>
            {(count ? (["min", "count", "pct"] as const) : (["min", "pct"] as const)).map((u) => (
              <button key={u} onClick={() => u !== unit && (u === "pct" ? set("pct", 80, 150) : u === "count" && count ? set("count", Math.round(count.avg * 0.8), Math.ceil(count.max / 5) * 5) : set("min", Math.round(avg * 0.8), Math.ceil(maxMin)))}
                className={cn("h-7 truncate whitespace-nowrap rounded-md px-1 text-xs", unit === u ? "bg-card text-ink shadow" : "text-ink-3")}>
                {u === "min" ? minLabel ?? (label === "TOI" ? "Minutes on ice" : "Minutes") : u === "count" ? count!.label : count ? "% of avg" : "% of his average"}
              </button>
            ))}
          </div>
          <DualRange
            min={scale.min} max={scale.max} step={scale.step} value={cur}
            onChange={([lo, hi]) => set(unit, lo, hi)}
            fmt={(x) => (unit === "pct" ? `${x}%` : fm(x))}
            marks={unit === "pct" ? [0, 50, 100, 150] : [0, Math.round(scale.max / 2), scale.max]}
          />
          <div className="flex flex-wrap gap-1.5">
            {(unit === "pct" ? pctPresets : minPresets).map(([l, lo, hi]) => (
              <Pill key={l} on={cur[0] === lo && cur[1] === hi} onClick={() => set(unit, lo, hi)}>{l}</Pill>
            ))}
          </div>
          <p className="text-[11px] text-ink-3">
            <Num className="text-ink-2">{`${n}/${games.length}`}</Num> games in this window. His average is <Num className="text-ink-2">{fm(avg)}</Num>.
          </p>
        </div>
      )}
    </FilterButton>
  );
}

/* ------------------------------------------------------------------ opponent */

export interface OppTeam { id: string; abbr: string; name: string; logo?: ReactNode; dvp?: number; table?: number }

/**
 * Who he played: hardest or softest defences against this stat, top or bottom of the table, or
 * any teams you pick.
 */
export function OpponentButton({ icon, teams, ids, band, next, hasTable, onChange, n = 30 }: {
  icon: ReactNode;
  teams: OppTeam[];
  ids: string[];
  band: Band | null;
  next?: string | null;
  hasTable: boolean;
  onChange: (p: { ids: string[]; band: Band | null }) => void;
  n?: number;
}) {
  const [by, setBy] = useState<"dvp" | "table">(band?.by ?? "dvp");
  const [size, setSize] = useState(band?.n ?? 8);
  const sizes = [3, 5, 8, 10].filter((x) => x < n);
  const name = (id: string) => teams.find((t) => t.id === id)?.abbr ?? id;
  const shown = band ? bandLabel(band) : ids.length === 1 ? `v ${name(ids[0])}` : ids.length ? `${ids.length} teams` : "Any team";
  const sorted = [...teams].sort((a, b) => (by === "dvp" ? (a.dvp ?? 99) - (b.dvp ?? 99) : (a.table ?? 99) - (b.table ?? 99)));
  const setBand = (side: "top" | "bottom", s = size, b = by) => onChange({ ids: [], band: band && band.side === side && band.by === b && band.n === s ? null : { by: b, side, n: s } });
  return (
    <FilterButton icon={icon} label="Opponent" value={shown} active={!!band || ids.length > 0} onClear={() => onChange({ ids: [], band: null })} width={340}>
      {() => (
        <div className="space-y-3">
          {hasTable && (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-card-2 p-1">
              {(["dvp", "table"] as const).map((b) => (
                <button key={b} onClick={() => { setBy(b); if (band) setBand(band.side, size, b); }} className={cn("h-7 rounded-md text-xs", by === b ? "bg-card text-ink shadow" : "text-ink-3")}>
                  {b === "dvp" ? "Defence v this stat" : "League table"}
                </button>
              ))}
            </div>
          )}
          <div>
            <PanelLabel right={
              <span className="flex gap-1">
                {sizes.map((s) => (
                  <button key={s} onClick={() => { setSize(s); if (band) setBand(band.side, s); }} className={cn("h-5 min-w-5 rounded px-1 text-[10px]", size === s ? "bg-accent-soft text-accent" : "text-ink-3 hover:text-ink")}>{s}</button>
                ))}
              </span>
            }>{by === "dvp" ? "Defence band" : "Table band"}</PanelLabel>
            <div className="grid grid-cols-2 gap-1.5">
              {(["top", "bottom"] as const).map((side) => (
                <Pill key={side} on={band?.side === side && band.by === by && band.n === size} onClick={() => setBand(side)}>
                  {by === "dvp" ? (side === "top" ? `Hardest ${size}` : `Softest ${size}`) : side === "top" ? `Top ${size}` : `Bottom ${size}`}
                </Pill>
              ))}
            </div>
          </div>
          <div>
            <PanelLabel right={ids.length ? <button onClick={() => onChange({ ids: [], band })} className="normal-case tracking-normal text-ink-3 hover:text-ink">Clear</button> : null}>
              Pick teams{by === "dvp" ? " · hardest first" : " · table order"}
            </PanelLabel>
            {next && (
              <button onClick={() => onChange({ ids: ids.length === 1 && ids[0] === next ? [] : [next], band: null })}
                className={cn("mb-1.5 flex h-8 w-full items-center gap-2 rounded-md border px-2 text-xs", ids.length === 1 && ids[0] === next ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2")}>
                {teams.find((t) => t.id === next)?.logo} Next opponent: {name(next)}
              </button>
            )}
            <div className="grid max-h-56 grid-cols-3 gap-1 overflow-y-auto pr-0.5">
              {sorted.map((t) => {
                const on = ids.includes(t.id);
                const rank = by === "dvp" ? t.dvp : t.table;
                return (
                  <button key={t.id} onClick={() => onChange({ ids: on ? ids.filter((x) => x !== t.id) : [...ids, t.id], band: null })}
                    className={cn("relative flex h-9 items-center gap-1.5 rounded-md border px-1.5 text-left text-[11px]", on ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:border-line-2")}>
                    <span className="shrink-0">{t.logo}</span>
                    <span className="min-w-0 flex-1 truncate">{t.abbr}</span>
                    {rank != null && <Num className="text-[9px] text-ink-3">{`#${rank}`}</Num>}
                    {on && <Check size={10} className="absolute top-0.5 right-0.5" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </FilterButton>
  );
}

/* ------------------------------------------------------------------ choice groups */

export interface ChoiceGroup<K extends string = string> { title?: string; options: { key: K; label: string; on: boolean; toggle: () => void }[] }

/** A button holding one or more groups of toggles, e.g. venue, rest, result. */
export function ChoiceButton({ icon, label, groups, empty, onClear }: { icon: ReactNode; label: string; groups: ChoiceGroup[]; empty: string; onClear: () => void }) {
  const on = groups.flatMap((g) => g.options.filter((o) => o.on).map((o) => o.label));
  return (
    <FilterButton icon={icon} label={label} value={on.length ? on.join(", ") : empty} active={on.length > 0} onClear={onClear} width={280}>
      {() => (
        <div className="space-y-3">
          {groups.map((g, i) => (
            <div key={i}>
              {g.title && <PanelLabel>{g.title}</PanelLabel>}
              <div className="flex flex-wrap gap-1.5">
                {g.options.map((o) => <Pill key={o.key} on={o.on} onClick={o.toggle}>{o.label}</Pill>)}
              </div>
            </div>
          ))}
        </div>
      )}
    </FilterButton>
  );
}
