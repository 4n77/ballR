import { useMemo, useRef, useState } from "react";
import { BarChart3, Bookmark, LineChart, Minus, Plus, RotateCcw, SlidersHorizontal, Sigma, X } from "lucide-react";
import { Num, Segmented } from "@/components/ui";
import { TeamLogo } from "@/components/media";
import { Sheet } from "@/components/Sheet";
import { cn } from "@/lib/cn";
import { dayMonth, formatLine, shortDate, signed } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import { OVERLAYS, useChartPrefs, type ChartType, type Overlay } from "@/store/player";
import { RANGES, activeChips, summarise, type GameRecord } from "@/stats/engine";
import { useView } from "./view";

const PLOT_H = 176;

/**
 * The page's main picture: each game in the filtered set for the selected market, against a line
 * you can drag or step. Every number on screen is recomputed from the filtered games.
 */
export function HeroChart({ onOpenFilters }: { onOpenFilters: () => void }) {
  const v = useView();
  const tz = useTimeZone();
  const prefs = useChartPrefs();
  const { market, line, games, pool, filter } = v;
  const yes = market.kind === "yesno";
  const values = games.map((g) => market.value(g.stats));
  const sum = summarise(values, line);
  const chips = activeChips(filter, {
    team: (id) => v.teams[id]?.abbr ?? id,
    player: (id) => v.players[id]?.name.split(" ").slice(-1)[0] ?? id,
    stat: (k) => v.statLabel(k),
  });
  const [savingPreset, setSavingPreset] = useState(false);

  const rate = sum.n ? sum.hitRate : 0;
  const tone = !sum.n ? "text-ink" : rate >= 0.6 ? "text-pos" : rate <= 0.4 ? "text-neg" : "text-ink";
  const streak = sum.streak && sum.streak.count > 0
    ? `${sum.streak.count} ${sum.streak.side === "push" ? (sum.streak.count === 1 ? "push" : "pushes") : sum.streak.side + (sum.streak.count === 1 ? "" : "s")}`
    : "-";

  return (
    <div>
      {/* Headline */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <div className="text-sm text-ink-3">
            {yes ? market.label : <>Over <Num>{formatLine(line)}</Num> {market.label.toLowerCase()}</>}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className={cn("text-3xl", tone)}><Num>{sum.n ? `${Math.round(rate * 100)}%` : "-"}</Num></span>
            <span className="text-sm text-ink-2"><Num>{`${sum.hits} of ${sum.n}`}</Num>{sum.pushes ? <span className="text-ink-3"> · {sum.pushes} push</span> : null}</span>
          </div>
        </div>
        {!yes && <LineStepper />}
      </div>

      {/* Summary chips */}
      <dl className="mt-3 grid grid-cols-4 gap-px overflow-hidden rounded-md border border-line bg-line text-center">
        <Stat k="Average" v={sum.n ? sum.avg.toFixed(1) : "-"} />
        <Stat k="Median" v={sum.n ? formatLine(sum.median) : "-"} />
        <Stat k="Avg v line" v={sum.n && !yes ? signed(sum.diff) : "-"} tone={!sum.n || yes ? "" : sum.diff > 0 ? "text-pos" : sum.diff < 0 ? "text-neg" : ""} />
        <Stat k="Streak" v={streak} tone={sum.streak?.side === "over" ? "text-pos" : sum.streak?.side === "under" ? "text-neg" : ""} />
      </dl>

      {/* Range chips */}
      <div className="no-scrollbar -mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4">
        {RANGES.map((r) => (
          <button
            key={r.value}
            onClick={() => v.patch({ range: r.value, from: undefined, to: undefined })}
            className={cn(
              "h-8 shrink-0 rounded-[6px] border px-2.5 text-xs transition-colors",
              filter.range === r.value ? "border-accent text-accent" : "border-line-2 text-ink-2 hover:text-ink",
            )}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* Filters and chart controls */}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          onClick={onOpenFilters}
          className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-line-2 px-2.5 text-xs text-ink hover:border-accent"
        >
          <SlidersHorizontal size={14} /> Filters{chips.length ? <span className="text-accent">{chips.length}</span> : null}
        </button>
        <span className="text-xs text-ink-3"><Num>{`${games.length} of ${pool.length}`}</Num> games</span>
        <div className="ml-auto flex items-center gap-1.5">
          <Segmented
            size="sm"
            value={prefs.type}
            onChange={(t: ChartType) => prefs.set({ type: t })}
            options={[
              { value: "bar", label: <span className="inline-flex items-center gap-1" aria-label="Bar chart"><BarChart3 size={13} /></span> },
              { value: "line", label: <span className="inline-flex items-center gap-1" aria-label="Line chart"><LineChart size={13} /></span> },
              { value: "dist", label: <span className="inline-flex items-center gap-1" aria-label="Distribution"><Sigma size={13} /></span> },
            ]}
          />
        </div>
      </div>

      {chips.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button key={c.key} onClick={() => v.patch(c.clear)} className="inline-flex h-7 items-center gap-1 rounded-[6px] bg-accent-soft px-2 text-xs text-accent">
              {c.label} <X size={12} />
            </button>
          ))}
          <button onClick={v.reset} className="h-7 px-1.5 text-xs text-ink-3 underline-offset-2 hover:text-ink hover:underline">Reset all</button>
        </div>
      )}

      <div className="mt-4">
        {games.length === 0 ? (
          <div className="flex h-[200px] flex-col items-center justify-center rounded-md border border-dashed border-line-2 text-center">
            <p className="text-sm text-ink">No games match these filters</p>
            <button onClick={v.reset} className="mt-3 h-8 rounded-[6px] border border-line-2 px-3 text-xs text-ink hover:border-accent">Reset filters</button>
          </div>
        ) : prefs.type === "dist" ? (
          <Distribution values={values} />
        ) : (
          <TimeChart games={games} type={prefs.type} overlays={prefs.overlays} tz={tz} />
        )}
      </div>

      {/* Overlays */}
      {prefs.type !== "dist" && (
        <div className="no-scrollbar -mx-4 mt-3 flex items-center gap-1.5 overflow-x-auto px-4">
          <span className="shrink-0 text-[11px] text-ink-3">Overlay</span>
          {OVERLAYS.map((o, i) => {
            const on = prefs.overlays.includes(o.key);
            return (
              <button
                key={o.key}
                onClick={() => prefs.toggleOverlay(o.key)}
                aria-pressed={on}
                className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[6px] border px-2 text-[11px] transition-colors", on ? "border-line-2 bg-card-3 text-ink" : "border-line text-ink-3 hover:text-ink-2")}
              >
                <svg width="14" height="4" aria-hidden><line x1="0" y1="2" x2="14" y2="2" stroke="currentColor" strokeWidth="1.5" strokeDasharray={DASH[i]} /></svg>
                {o.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Presets */}
      <div className="no-scrollbar -mx-4 mt-3 flex items-center gap-1.5 overflow-x-auto px-4">
        <button onClick={() => setSavingPreset(true)} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[6px] border border-dashed border-line-2 px-2 text-[11px] text-ink-2 hover:text-ink">
          <Bookmark size={12} /> Save view
        </button>
        {prefs.presets.map((p) => (
          <span key={p.name} className="inline-flex h-7 shrink-0 items-center rounded-[6px] border border-line">
            <button
              onClick={() => { v.patch({ range: p.range }); prefs.set({ type: p.type, overlays: p.overlays }); }}
              className="h-full px-2 text-[11px] text-ink-2 hover:text-ink"
            >
              {p.name}
            </button>
            <button onClick={() => prefs.deletePreset(p.name)} aria-label={`Delete preset ${p.name}`} className="flex h-full w-6 items-center justify-center border-l border-line text-ink-3 hover:text-ink">
              <X size={11} />
            </button>
          </span>
        ))}
      </div>
      <PresetSheet open={savingPreset} onClose={() => setSavingPreset(false)} />
      <p className="mt-2 text-[11px] text-ink-3">
        Drag the chart or use the buttons to move the line. {games.some((g) => g.opp === v.data.opponent.id) && <>Outlined bars are games against {v.data.opponent.abbr}.</>}
      </p>
    </div>
  );
}

const DASH = ["", "4 3", "1.5 2.5", "7 3 1.5 3", "2 5"];

function Stat({ k, v, tone }: { k: string; v: string; tone?: string }) {
  return (
    <div className="bg-card px-1 py-2">
      <dt className="text-[10px] text-ink-3">{k}</dt>
      <dd className={cn("mt-0.5 text-sm", tone || "text-ink")}><Num>{v}</Num></dd>
    </div>
  );
}

function LineStepper() {
  const v = useView();
  const changed = v.line !== v.defaultLine;
  return (
    <div className="flex items-center gap-1" aria-label="Line">
      <span className="mr-1 text-xs text-ink-3">Line</span>
      <button onClick={() => v.setLine(Math.max(0, v.line - 0.5))} aria-label="Lower line" className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-line-2 text-ink hover:border-accent">
        <Minus size={14} />
      </button>
      <span className={cn("w-12 text-center text-base", changed ? "text-accent" : "text-ink")}><Num>{formatLine(v.line)}</Num></span>
      <button onClick={() => v.setLine(v.line + 0.5)} aria-label="Raise line" className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-line-2 text-ink hover:border-accent">
        <Plus size={14} />
      </button>
      <button
        onClick={() => v.setLine(v.defaultLine)}
        disabled={!changed}
        aria-label="Back to the model line"
        className="ml-1 flex h-8 w-8 items-center justify-center rounded-[6px] text-ink-3 hover:text-ink disabled:opacity-30"
      >
        <RotateCcw size={14} />
      </button>
    </div>
  );
}

const sideOf = (value: number, line: number) => (value > line ? "over" : value < line ? "under" : "push");
const FILL = { over: "bg-pos", under: "bg-neg", push: "bg-ink-3" } as const;
const TEXT = { over: "text-pos", under: "text-neg", push: "text-ink-3" } as const;

/** Drag handler that maps a pointer position to a line in 0.5 steps. */
function useDragLine(axis: "y" | "x", toValue: (frac: number) => number) {
  const v = useView();
  const el = useRef<HTMLDivElement>(null);
  // A press becomes a drag only after it moves a few pixels, so a tap still selects a game.
  const drag = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const dragged = useRef(false);
  const set = (e: React.PointerEvent) => {
    const r = el.current!.getBoundingClientRect();
    const frac = axis === "y" ? 1 - (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    v.setLine(Math.max(0, Math.round(toValue(Math.min(1, Math.max(0, frac))) * 2) / 2));
  };
  return {
    ref: el,
    handlers: v.market.kind === "yesno" ? {} : {
      onPointerDown: (e: React.PointerEvent) => { drag.current = { x: e.clientX, y: e.clientY, on: false }; },
      onPointerMove: (e: React.PointerEvent) => {
        const d = drag.current;
        if (!d) return;
        if (!d.on && Math.abs(axis === "y" ? e.clientY - d.y : e.clientX - d.x) > 5) {
          d.on = true;
          el.current?.setPointerCapture?.(e.pointerId);
        }
        if (d.on) set(e);
      },
      onPointerUp: () => { dragged.current = !!drag.current?.on; drag.current = null; },
      onPointerCancel: () => { drag.current = null; },
      onClickCapture: (e: React.MouseEvent) => {
        // Swallow the click that ends a drag.
        if (dragged.current) { e.stopPropagation(); dragged.current = false; }
      },
    },
  };
}

function overlayValue(o: Overlay, g: GameRecord, oppRank: (t: string) => number) {
  if (o === "min") return g.minutes;
  if (o === "dvp") return oppRank(g.opp);
  return g.stats[o] ?? 0;
}

function TimeChart({ games: newest, type, overlays, tz }: { games: GameRecord[]; type: ChartType; overlays: Overlay[]; tz: string }) {
  const v = useView();
  const { market, line } = v;
  const games = useMemo(() => newest.slice().reverse(), [newest]);
  const vals = games.map((g) => market.value(g.stats));
  const max = Math.max(line * 1.35, ...vals.map((x) => x * 1.15), 1);
  const n = games.length;
  const wide = n > 30;
  const showValues = n <= 30;
  const labelEvery = n <= 20 ? 1 : Math.ceil(n / 12);
  const [sel, setSel] = useState<number | null>(null);
  const drag = useDragLine("y", (f) => f * max);
  const pct = (x: number) => (x / max) * 100;
  const selected = sel !== null && sel < n ? games[sel] : null;

  return (
    <div>
      <div className={cn(wide && "no-scrollbar -mx-4 overflow-x-auto px-4")}>
        <div style={{ minWidth: wide ? n * 14 : undefined }}>
          <div
            ref={drag.ref}
            {...drag.handlers}
            className="relative touch-pan-x select-none"
            style={{ height: PLOT_H, cursor: market.kind === "ou" ? "ns-resize" : undefined }}
          >
            {/* Line */}
            <div className="pointer-events-none absolute inset-x-0 z-20 border-t border-dashed border-accent" style={{ bottom: `${pct(line)}%` }}>
              <span className="absolute -top-2.5 right-0 bg-bg px-1 text-[10px] leading-4 text-accent"><Num>{formatLine(line)}</Num></span>
            </div>

            {type === "bar" ? (
              <div className="absolute inset-0 flex items-end gap-[3px] sm:gap-1.5">
                {games.map((g, i) => {
                  const side = sideOf(vals[i], line);
                  const h2h = g.opp === v.data.opponent.id;
                  return (
                    <button
                      key={g.id}
                      onClick={() => setSel(sel === i ? null : i)}
                      aria-label={`${shortDate(g.date, tz)} ${g.home ? "v" : "@"} ${v.teams[g.opp]?.abbr ?? ""}: ${vals[i]}`}
                      className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end"
                    >
                      {showValues && <span className={cn("mb-0.5 text-[10px] leading-3", TEXT[side])}><Num>{String(vals[i])}</Num></span>}
                      <span
                        className={cn(
                          "w-full rounded-[2px] transition-[height] duration-200",
                          FILL[side],
                          h2h && "outline outline-2 outline-offset-1 outline-accent",
                          sel !== null && sel !== i && "opacity-40",
                        )}
                        style={{ height: `${Math.max(1.5, pct(vals[i]))}%` }}
                      />
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" aria-hidden>
                  <polyline
                    fill="none"
                    style={{ stroke: "var(--text-2)" }}
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                    points={vals.map((x, i) => `${i + 0.5},${100 - pct(x)}`).join(" ")}
                  />
                </svg>
                {games.map((g, i) => {
                  const side = sideOf(vals[i], line);
                  return (
                    <button
                      key={g.id}
                      onClick={() => setSel(sel === i ? null : i)}
                      aria-label={`${shortDate(g.date, tz)}: ${vals[i]}`}
                      className="absolute z-10 flex -translate-x-1/2 translate-y-1/2 flex-col items-center"
                      style={{ left: `${((i + 0.5) / n) * 100}%`, bottom: `${pct(vals[i])}%` }}
                    >
                      <span className={cn("block h-2.5 w-2.5 rounded-full border-2 border-bg", FILL[side], sel === i && "ring-2 ring-accent")} />
                    </button>
                  );
                })}
              </>
            )}

            {/* Overlays, each on its own scale */}
            {overlays.length > 0 && (
              <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible" viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" aria-hidden>
                {overlays.map((o) => {
                  const ov = games.map((g) => overlayValue(o, g, v.oppRank));
                  const top = o === "dvp" ? 30 : Math.max(1, ...ov) * 1.1;
                  return (
                    <polyline
                      key={o}
                      fill="none"
                      style={{ stroke: "var(--text)" }}
                      strokeOpacity="0.7"
                      strokeWidth="1.25"
                      strokeDasharray={DASH[OVERLAYS.findIndex((x) => x.key === o)]}
                      vectorEffect="non-scaling-stroke"
                      points={ov.map((x, i) => `${i + 0.5},${100 - (x / top) * 100}`).join(" ")}
                    />
                  );
                })}
              </svg>
            )}
          </div>

          {/* X axis: opponent and date */}
          <div className="mt-1.5 flex gap-[3px] sm:gap-1.5">
            {games.map((g, i) => (
              <div key={g.id} className="flex min-w-0 flex-1 flex-col items-center overflow-hidden text-center text-[9px] leading-3 text-ink-3">
                {i % labelEvery === 0 || i === n - 1 ? (
                  <>
                    {n <= 20 ? <TeamLogo team={v.teams[g.opp]} size={14} /> : null}
                    <span className="mt-0.5 whitespace-nowrap">{g.home ? "" : "@"}{v.teams[g.opp]?.abbr ?? ""}</span>
                    <Num>{dayMonth(g.date, tz)}</Num>
                  </>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>

      {overlays.length > 0 && (
        <p className="mt-2 text-[11px] text-ink-3">
          Overlays use their own scale.{" "}
          {overlays.map((o) => {
            const ov = games.map((g) => overlayValue(o, g, v.oppRank));
            const label = OVERLAYS.find((x) => x.key === o)!.label;
            return o === "dvp" ? `${label}: 1 (toughest) at the bottom, 30 at the top. ` : `${label} range ${Math.min(...ov).toFixed(0)} to ${Math.max(...ov).toFixed(0)}. `;
          })}
        </p>
      )}

      {selected && <GameDetail g={selected} value={vals[sel!]} tz={tz} onClose={() => setSel(null)} />}
    </div>
  );
}

function GameDetail({ g, value, tz, onClose }: { g: GameRecord; value: number; tz: string; onClose: () => void }) {
  const v = useView();
  const side = sideOf(value, v.line);
  const s = g.stats;
  return (
    <div className="anim-fade mt-3 rounded-md border border-line bg-card px-3 py-2.5">
      <div className="flex items-center gap-2">
        <TeamLogo team={v.teams[g.opp]} size={20} />
        <span className="text-sm text-ink">{g.home ? "v" : "@"} {v.teams[g.opp]?.abbr} · {shortDate(g.date, tz)}</span>
        <span className={cn("rounded-[4px] px-1.5 text-[10px] leading-5", g.win ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg")}>{g.win ? "W" : "L"} <Num>{`${g.teamScore}-${g.oppScore}`}</Num></span>
        <button onClick={onClose} aria-label="Close" className="ml-auto text-ink-3 hover:text-ink"><X size={14} /></button>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-y-1.5 text-xs sm:grid-cols-8">
        <Cell k={v.market.short} val={String(value)} tone={TEXT[side]} />
        <Cell k="Min" val={String(g.minutes)} />
        <Cell k="Usage" val={`${(s.usg ?? 0).toFixed(0)}%`} />
        <Cell k="FGA" val={String(s.fga ?? 0)} />
        <Cell k="3PA" val={String(s.fg3a ?? 0)} />
        <Cell k="Opp DvP" val={`#${v.oppRank(g.opp)}`} />
        <Cell k="Rest" val={g.rest === null ? "-" : g.rest === 0 ? "B2B" : `${g.rest}d`} />
        <Cell k="Role" val={g.starter ? "Start" : "Bench"} />
      </div>
    </div>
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

/** How often each result happened, with the line marked. */
function Distribution({ values }: { values: number[] }) {
  const v = useView();
  const { line } = v;
  const lo = Math.floor(Math.min(...values, line));
  const hi = Math.ceil(Math.max(...values, line));
  const step = Math.max(1, Math.ceil((hi - lo + 1) / 24));
  const buckets: { from: number; to: number; n: number }[] = [];
  for (let x = lo; x <= hi; x += step) buckets.push({ from: x, to: x + step - 1, n: 0 });
  for (const val of values) {
    const b = buckets[Math.min(buckets.length - 1, Math.floor((Math.floor(val) - lo) / step))];
    if (b) b.n++;
  }
  const top = Math.max(1, ...buckets.map((b) => b.n));
  const span = buckets.length;
  const drag = useDragLine("x", (f) => lo + f * span * step - 0.5);
  const linePos = ((line - lo + 0.5) / (span * step)) * 100;

  return (
    <div>
      <div ref={drag.ref} {...drag.handlers} className="relative flex touch-pan-y items-end gap-[3px] select-none" style={{ height: PLOT_H, cursor: "ew-resize" }}>
        {buckets.map((b) => {
          const side = b.from > line ? "over" : b.to < line ? "under" : step === 1 && b.from === line ? "push" : "push";
          return (
            <div key={b.from} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              {b.n > 0 && <span className={cn("mb-0.5 text-[10px] leading-3", TEXT[side])}><Num>{String(b.n)}</Num></span>}
              <span className={cn("w-full rounded-[2px]", b.n ? FILL[side] : "bg-card-2")} style={{ height: `${Math.max(1.5, (b.n / top) * 88)}%` }} />
            </div>
          );
        })}
        <div className="pointer-events-none absolute inset-y-0 z-10 border-l border-dashed border-accent" style={{ left: `${linePos}%` }}>
          <span className="absolute -top-1 left-1 bg-bg px-1 text-[10px] leading-4 text-accent"><Num>{formatLine(line)}</Num></span>
        </div>
      </div>
      <div className="mt-1.5 flex gap-[3px]">
        {buckets.map((b, i) => (
          <div key={b.from} className="min-w-0 flex-1 text-center text-[9px] text-ink-3">
            {i % Math.ceil(span / 12) === 0 ? <Num>{step === 1 ? String(b.from) : `${b.from}+`}</Num> : null}
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-ink-3">Games at each result. Green cleared the line, red fell short.</p>
    </div>
  );
}

function PresetSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const v = useView();
  const prefs = useChartPrefs();
  const [name, setName] = useState("");
  const save = () => {
    if (!name.trim()) return;
    prefs.savePreset({ name: name.trim(), range: v.filter.range === "custom" ? "all" : v.filter.range, type: prefs.type, overlays: prefs.overlays });
    setName("");
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Save chart view" subtitle="Keeps the range, chart type and overlays on this device.">
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex gap-2 pt-1">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name, e.g. L20 with minutes"
          className="h-10 min-w-0 flex-1 rounded-md border border-line-2 bg-card px-3 text-sm text-ink outline-none focus:border-accent"
        />
        <button type="submit" disabled={!name.trim()} className="h-10 rounded-md bg-accent px-4 text-sm text-accent-ink disabled:opacity-40">Save</button>
      </form>
    </Sheet>
  );
}
