import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GripHorizontal } from "lucide-react";
import { Num } from "@/components/ui";
import { TeamLogo } from "@/components/media";
import { cn } from "@/lib/cn";
import { dayMonth, formatLine } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import type { Team } from "@/data/types";

/** The game coming up: a dashed column after the bars, with a card of details on hover or tap. */
export interface NextBar {
  opp?: Team;
  home?: boolean;
  date: string;
  card: ReactNode;
  /** Where the Def line would sit for this opponent, 0 bottom to 1 top. */
  defY?: number;
  /** The defence line's height at the last game, so the line runs on to tonight's dot. */
  defFrom?: number;
}

export interface ChartBar {
  key: string;
  value: number;
  date: string;
  opp?: Team;
  home?: boolean;
  /** Marked with a dashed outline, e.g. games against tonight's opponent. */
  outline?: boolean;
  title?: string;
  /** A grey bar behind, e.g. targets behind receptions: the chances he had. */
  ghost?: number;
  ghostLabel?: string;
  /** Something that explains the game, e.g. foul trouble or a short night: a "!" under the date opens it. */
  flag?: { title: string; body: string };
}

/** A filled circle with an exclamation mark, drawn so the mark sits dead centre. */
function Bang({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className="block">
      <circle cx="8" cy="8" r="8" fill="currentColor" />
      <rect x="6.9" y="3.4" width="2.2" height="6.2" rx="1.1" fill="#0b0b0b" />
      <circle cx="8" cy="12" r="1.25" fill="#0b0b0b" />
    </svg>
  );
}

const side = (v: number, line: number) => (v > line ? "over" : v < line ? "under" : "push");
/** Colour by whether the bar hit the side picked: green hit, red missed, grey pushed. */
const toneFor = (pick: "over" | "under") => (s: "over" | "under" | "push") => (pick === "over" || s === "push" ? s : s === "over" ? "under" : "over");
const FILL = {
  over: "linear-gradient(180deg, var(--pos), color-mix(in srgb, var(--pos) 62%, transparent))",
  under: "linear-gradient(180deg, var(--neg), color-mix(in srgb, var(--neg) 62%, transparent))",
  push: "linear-gradient(180deg, var(--text-3), color-mix(in srgb, var(--text-3) 50%, transparent))",
};
/** Pixels of finger travel per half-point step when dragging the line: a steady pace whatever the chart's scale. */
export const STEP_PX = 9;

const TEXT = { over: "text-pos", under: "text-neg", push: "text-ink-3" } as const;
const DOT = { over: "bg-pos", under: "bg-neg", push: "bg-ink-3" } as const;

/** Round up to a tidy axis maximum and pick a tick step. A floor starts the axis above zero (e.g. darts averages). */
function axis(top: number, floor = 0) {
  const raw = Math.max(1, top - floor) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const min = Math.floor(floor / step) * step;
  const max = Math.ceil(top / step) * step;
  const ticks: number[] = [];
  for (let t = min; t <= max + 1e-9; t += step) ticks.push(Math.round(t * 100) / 100);
  return { max, min, ticks };
}

/** Font size so a label of this text fits a column: digits run about 0.62 em wide. */
const fitSize = (text: string, col: number, size: number) => (size <= 0 ? 0 : Math.min(size, Math.floor((col - 2) / (text.length * 0.62))));

/**
 * Bars (or a line) per game against a line you can drag. The line, bars and axis share one scale,
 * so the line sits exactly at its value. Green hit the side picked (over by default), red missed, grey landed on it.
 */
export function BarChart({
  bars, line, onLine, maxLine = Infinity, type = "bar", height = 200, avg, selected, onSelect, layers, compact, pick = "over", next, defAxis, floor = 0, step = 0.5, reach,
}: {
  /** A value the axis must reach though no bar does, e.g. marks drawn in a layer. */
  reach?: number;
  /** Start the axis here instead of at zero, so close values (darts averages) can be told apart. */
  floor?: number;
  /** How far one drag step moves the line. */
  step?: number;
  next?: NextBar;
  bars: ChartBar[]; // oldest first
  line: number;
  onLine?: (n: number) => void;
  /** Ceiling for the line, e.g. 50 for points. */
  maxLine?: number;
  type?: "bar" | "line";
  height?: number;
  avg?: number;
  selected?: number | null;
  onSelect?: (i: number | null) => void;
  /** Extra SVG layers drawn over the plot, in a 0..n by 0..100 viewBox, from the axis's min to max. */
  layers?: (max: number, min: number) => ReactNode;
  /** A blue scale on the right for the defence line: labels at the bottom, middle and top. */
  defAxis?: [string, string, string];
  compact?: boolean;
  /** The side being bet: bars that hit it are green. */
  pick?: "over" | "under";
}) {
  const tz = useTimeZone();
  const tone = toneFor(pick);
  const n = bars.length;
  const [dragging, setDragging] = useState(false);
  const top = Math.max(Math.min(line, maxLine), avg ?? 0, reach ?? 0, ...bars.map((b) => Math.max(b.value, b.ghost ?? 0)));
  const { max, min, ticks } = axis(floor > 0 ? top + (top - floor) * 0.12 : top * 1.12 || 1, floor);
  const pct = (v: number) => Math.min(100, Math.max(0, ((v - min) / Math.max(1e-9, max - min)) * 100));
  const scroll = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const hits = bars.filter((b) => (pick === "over" ? b.value > line : b.value < line)).length;

  // Every game fits the width, however many there are. Column width decides how much text each bar
  // can carry: value labels shrink then go, and the opponent and date thin to every k-th game.
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const col = width && n ? width / (n + (next ? 1 : 0)) : 40;
  const nextW = col;
  const [nextOpen, setNextOpenRaw] = useState(false);
  const [flagOpen, setFlagOpen] = useState<number | null>(null);
  const flagged = flagOpen != null ? bars[flagOpen] : undefined;
  const nextRef = useRef<HTMLDivElement>(null);
  const closeT = useRef<number | undefined>(undefined);
  // A short grace period so the pointer can travel from the column to the card.
  const setNextOpen = (o: boolean | ((x: boolean) => boolean)) => { window.clearTimeout(closeT.current); setNextOpenRaw(o); };
  const closeSoon = () => { window.clearTimeout(closeT.current); closeT.current = window.setTimeout(() => setNextOpenRaw(false), 120); };
  const valueSize = compact ? (col >= 14 ? 9 : 0) : col >= 24 ? 13 : col >= 15 ? 10 : 0;
  // The grey bar's number: a touch smaller than the bar's own, the unit only where the column is wide enough for it.
  const ghostSize = Math.max(8, valueSize - 2);
  const ghostUnit = !compact && col >= 46;
  const ghostName = (() => {
    const l = bars.find((b) => b.ghost != null && b.ghostLabel)?.ghostLabel;
    return l ? ({ tgt: "targets", att: "attempts" } as Record<string, string>)[l] ?? l : null;
  })();
  // Under 15 games: logo, team and date under every bar. 15 to 20: logos only. Past 20: just the bars.
  const teams = n <= 20;
  const text = n < 15;
  const axisPx = Math.min(compact ? 8 : 9, Math.max(6, Math.floor(col / 3.6)));
  const logoPx = Math.min(compact ? 12 : 16, Math.max(8, Math.floor(col * 0.55)));
  const bangPx = Math.min(compact ? 12 : 16, Math.max(7, Math.floor(col * 0.55)));

  // Dragging moves the line with the finger, on the chart's own scale, from where the press started.
  // Each step takes between 4 and 9 px of travel, so big stats keep up and small ones stay controllable.
  // A step only changes once the finger is well past the halfway point, so a resting finger never flickers.
  const pxPerStep = Math.min(STEP_PX, Math.max(4, (step * height) / Math.max(max, step)));
  const stepFrom = (start: { y: number; line: number; last?: number }, clientY: number) => {
    const raw = (start.y - clientY) / pxPerStep;
    const last = start.last ?? 0;
    // Change only once the finger is 2 px past the halfway point, so finger tremor can't flip it back and forth.
    if (Math.abs(raw - last) < 0.5 + 2 / pxPerStep) return;
    const steps = Math.round(raw);
    start.last = steps;
    onLine?.(Math.min(maxLine, Math.max(0.5, start.line + steps * step)));
  };

  // The line moves only from its handle, so a stray touch on the chart can't shift it.
  // While the handle is held, keep the browser from scrolling the page, which would drop the drag.
  const root = useRef<HTMLDivElement>(null);
  const draggable = !!onLine;
  useEffect(() => {
    const el = root.current;
    if (!el || !draggable) return;
    let start: { x: number; y: number; lock: boolean | null } | null = null;
    const down = (e: TouchEvent) => {
      const t = e.touches[0];
      const onHandle = (e.target as Element).closest?.('[role="slider"]');
      start = t && onHandle ? { x: t.clientX, y: t.clientY, lock: true } : null;
    };
    const move = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!start || !t) return;
      if (start.lock === null) {
        const dx = Math.abs(t.clientX - start.x), dy = Math.abs(t.clientY - start.y);
        if (dx < 4 && dy < 4) return;
        start.lock = dy > dx;
      }
      if (start.lock && e.cancelable) e.preventDefault();
    };
    const end = () => { start = null; };
    el.addEventListener("touchstart", down, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", down);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [draggable]);

  const yAxisW = compact ? 0 : 28;
  const defW = defAxis && !compact ? 34 : 0;

  return (
    <div ref={root} className="relative select-none">
      <div className="flex">
        {/* Y axis */}
        {!compact && (
          <div className="relative shrink-0" style={{ width: yAxisW, height }}>
            {ticks.map((t) => (
              <span key={t} className="absolute right-1.5 translate-y-1/2 text-[10px] leading-none text-ink-3" style={{ bottom: `${pct(t)}%` }}>
                <Num>{formatLine(t)}</Num>
              </span>
            ))}
          </div>
        )}

        <div ref={scroll} className="relative flex min-w-0 flex-1">
          {/* Over and under zones and the grid, under the bars and the next game alike. */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 overflow-hidden rounded-[4px]" style={{ height }}>
            <div className={cn("absolute inset-x-0 top-0", pick === "over" ? "bg-pos/[0.06]" : "bg-neg/[0.06]")} style={{ bottom: `${pct(line)}%` }} />
            <div className={cn("absolute inset-x-0 bottom-0", pick === "over" ? "bg-neg/[0.06]" : "bg-pos/[0.06]")} style={{ height: `${pct(line)}%` }} />
            {!compact && ticks.map((t) => (
              <div key={t} className={cn("absolute inset-x-0 border-t", t === 0 ? "border-line-2" : "border-line")} style={{ bottom: `${pct(t)}%` }} />
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div
              ref={plot}
              className="relative rounded-[4px]"
              style={{ height }}
            >
              {/* Average */}
              {avg !== undefined && avg > 0 && !compact && (
                <div className="pointer-events-none absolute inset-x-0 z-[5] border-t border-dotted border-ink-2" style={{ bottom: `${pct(avg)}%` }}>
                  {/* The label hides when it would sit on the prop line; the dotted rule still shows. */}
                  {Math.abs(pct(avg) - pct(line)) / 100 * height >= 12 && (
                    <span className="absolute -top-2 left-1 rounded-[3px] bg-card/90 px-1 text-[9px] leading-4 tracking-wide text-ink-2">
                      AVG <Num>{avg.toFixed(1)}</Num>
                    </span>
                  )}
                </div>
              )}

              {type === "bar" ? (
                <div className="absolute inset-0 flex">
                  {bars.map((b, i) => {
                    const s = tone(side(b.value, line));
                    const h = pct(b.value);
                    // Inside the coloured bar whenever it fits, else just above it. Above it on a grey bar reads dark, like inside.
                    const inside = (h / 100) * height >= valueSize + 10;
                    const onGhost = !inside && b.ghost != null && b.ghost > b.value && ((pct(b.ghost) - h) / 100) * height >= valueSize + 6;
                    return (
                      <button
                        key={b.key}
                        type="button"
                        title={b.title}
                        aria-label={b.title ?? `${b.value}`}
                        onClick={() => onSelect?.(selected === i ? null : i)}
                        className="group relative h-full min-w-0 flex-1"
                      >
                        {b.ghost != null && b.ghost > b.value && (
                          <>
                            <span
                              aria-hidden
                              className={cn(
                                "absolute bottom-0 left-1/2 block -translate-x-1/2 rounded-t-[4px]",
                                compact ? "w-[calc(100%-4px)] max-w-[40px]" : "w-[calc(100%-3px)] max-w-[56px] rounded-t-[5px] sm:w-[calc(100%-8px)]",
                                selected != null && selected !== i && "opacity-35",
                              )}
                              style={{ height: `${pct(b.ghost)}%`, background: "color-mix(in srgb, var(--text-2) 55%, transparent)" }}
                            />
                            {valueSize > 0 && (
                              // Always just above the grey bar, one size and colour, on one line. The unit only fits wide columns.
                              <span className="absolute inset-x-0 text-center leading-none whitespace-nowrap text-ink-2"
                                style={{ fontSize: fitSize(String(b.ghost), col, ghostSize), bottom: `${Math.max((pct(b.ghost) / 100) * height + 3, inside || onGhost ? 0 : (h / 100) * height + valueSize + 6)}px` }}>
                                <Num>{String(b.ghost)}</Num>{ghostUnit && b.ghostLabel ? <span className="text-[0.75em]"> {b.ghostLabel}</span> : ""}
                              </span>
                            )}
                          </>
                        )}
                        <span
                          className={cn(
                            "absolute bottom-0 left-1/2 block -translate-x-1/2 rounded-t-[4px]",
                            compact ? "w-[calc(100%-4px)] max-w-[40px]" : "w-[calc(100%-3px)] max-w-[56px] sm:w-[calc(100%-8px)]",
                            !compact && "rounded-t-[5px]",
                            " transition-[height,opacity] duration-200 ease-[var(--ease-out)] group-hover:brightness-110",
                            selected != null && selected !== i && "opacity-35",
                            b.outline && "outline-2 outline-offset-2 outline-accent outline-dashed",
                          )}
                          style={{ height: `${Math.max(h, 0.8)}%`, background: FILL[s] }}
                        />
                        {valueSize > 0 && (
                          <span
                            className={cn("absolute inset-x-0 text-center leading-none whitespace-nowrap", inside || onGhost ? "text-[#0b0b0b]" : TEXT[s])}
                            style={{ fontSize: fitSize(formatLine(b.value), col, valueSize), bottom: inside ? `calc(${h}% - ${valueSize + 5}px)` : `calc(${h}% + 3px)` }}
                          >
                            <Num>{formatLine(b.value)}</Num>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <>
                  <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" aria-hidden>
                    <polygon
                      points={`0.5,100 ${bars.map((b, i) => `${i + 0.5},${100 - pct(b.value)}`).join(" ")} ${n - 0.5},100`}
                      style={{ fill: "color-mix(in srgb, var(--text) 6%, transparent)" }}
                    />
                    <polyline
                      fill="none"
                      style={{ stroke: "var(--text-2)" }}
                      strokeWidth="1.75"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                      points={bars.map((b, i) => `${i + 0.5},${100 - pct(b.value)}`).join(" ")}
                    />
                  </svg>
                  {bars.map((b, i) => {
                    const s = tone(side(b.value, line));
                    return (
                      <button
                        key={b.key}
                        type="button"
                        title={b.title}
                        onClick={() => onSelect?.(selected === i ? null : i)}
                        className="absolute z-10 flex -translate-x-1/2 translate-y-1/2 flex-col items-center"
                        style={{ left: `${((i + 0.5) / n) * 100}%`, bottom: `${pct(b.value)}%` }}
                      >
                        {valueSize > 0 && <span className={cn("absolute bottom-3 leading-none", TEXT[s])} style={{ fontSize: Math.min(11, valueSize) }}><Num>{formatLine(b.value)}</Num></span>}
                        <span className={cn("block h-3 w-3 rounded-full border-2 border-bg", DOT[s], selected === i && "ring-2 ring-accent", b.outline && "outline-2 outline-offset-2 outline-accent outline-dashed")} />
                      </button>
                    );
                  })}
                </>
              )}

              {layers && (
                <svg className="pointer-events-none absolute inset-0 z-[6] h-full w-full overflow-visible" viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" aria-hidden>
                  {layers(max, min)}
                </svg>
              )}
            </div>

            {/* X axis: opponent and date under every game */}
            <div className="mt-1.5 flex">
              {bars.map((b, i) => (
                <div key={b.key} className="flex min-w-0 flex-1 flex-col items-center gap-0.5 overflow-visible text-center leading-none">
                  {teams && b.opp && <TeamLogo team={b.opp} size={logoPx} />}
                  {text && <span className="whitespace-nowrap text-ink-2" style={{ fontSize: axisPx }}>
                    {b.home === false ? "@" : ""}{b.opp?.abbr ?? ""}
                  </span>}
                  {text && <span className="whitespace-nowrap text-ink-3" style={{ fontSize: axisPx }}><Num>{dayMonth(b.date, tz)}</Num></span>}
                  {b.flag && (
                    <button type="button" onClick={() => setFlagOpen(flagOpen === i ? null : i)} aria-label={`${b.flag.title}: what happened`} aria-expanded={flagOpen === i} title={b.flag.title}
                      className={cn("mt-0.5 shrink-0 rounded-full transition-transform", flagOpen === i ? "scale-110 text-ink" : "text-warn hover:scale-110")}><Bang size={bangPx} /></button>
                  )}
                </div>
              ))}
            </div>
            {flagged?.flag && (
              <div className="anim-fade mt-2 flex items-start gap-2 rounded-md border border-warn/40 bg-warn-soft px-2.5 py-2 text-xs">
                <span className="mt-px shrink-0 text-warn"><Bang size={16} /></span>
                <div className="min-w-0 flex-1">
                  <div className="text-warn">{flagged.flag.title} · {flagged.home === false ? "@" : "v "}{flagged.opp?.abbr ?? ""} <Num>{dayMonth(flagged.date, tz)}</Num></div>
                  <div className="mt-0.5 text-ink-2">{flagged.flag.body}</div>
                </div>
                <button type="button" onClick={() => setFlagOpen(null)} aria-label="Close" className="shrink-0 px-1 text-ink-3 hover:text-ink">✕</button>
              </div>
            )}
          </div>
          {next && (
            <div ref={nextRef} className="group/next relative shrink-0" style={{ width: nextW }} onPointerEnter={(e) => e.pointerType === "mouse" && setNextOpen(true)} onPointerLeave={(e) => e.pointerType === "mouse" && closeSoon()}>
              <button type="button" aria-label="Next game details" aria-expanded={nextOpen} onClick={() => setNextOpen(true)} className="relative block w-full" style={{ height }}>
                <span
                  className={cn("absolute bottom-0 left-1/2 flex -translate-x-1/2 items-start justify-center rounded-t-[5px] border-2 border-b-0 border-dashed border-ink-3 transition-colors group-hover/next:border-accent", compact ? "w-[calc(100%-4px)] max-w-[40px]" : "w-[calc(100%-3px)] max-w-[56px] sm:w-[calc(100%-8px)]", nextOpen && "border-accent")}
                  style={{ height: `${Math.max(pct(line), 12)}%` }}
                >
                  <span className={cn("mt-1 leading-none text-ink-2", compact ? "text-[10px]" : "text-sm")}>?</span>
                </span>
                {next.defY != null && next.defFrom != null && (
                  <svg aria-hidden className="pointer-events-none absolute top-0 z-[5] h-full overflow-visible" style={{ left: "-50%", width: "100%" }} viewBox="0 0 1 100" preserveAspectRatio="none">
                    <line x1="0" x2="1" y1={97 - next.defFrom * 94} y2={97 - next.defY * 94} stroke="var(--def)" strokeWidth="2.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
                  </svg>
                )}
                {next.defY != null && (
                  <span aria-hidden className="absolute left-1/2 z-[6] h-2.5 w-2.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-bg" style={{ bottom: `${3 + next.defY * 94}%`, background: "var(--def)" }} />
                )}
              </button>
              <div className="mt-1.5 flex flex-col items-center gap-0.5 text-center leading-none">
                {next.opp && <TeamLogo team={next.opp} size={logoPx} />}
                {text && <span className="whitespace-nowrap text-accent" style={{ fontSize: axisPx }}>{next.home === false ? "@" : ""}{next.opp?.abbr ?? ""}</span>}
                {text && <span className="whitespace-nowrap text-ink-3" style={{ fontSize: axisPx }}><Num>{dayMonth(next.date, tz)}</Num></span>}
              </div>
              {nextOpen && <NextPopover anchor={nextRef} onEnter={() => setNextOpen(true)} onLeave={closeSoon} onClose={() => setNextOpen(false)}>{next.card}</NextPopover>}
            </div>
          )}
        </div>
              {defAxis && !compact && (
          // The defence line's own scale: three marks, styled like the left axis but in the line's colour.
          <div aria-hidden className="relative shrink-0" style={{ width: defW, height }}>
            {defAxis.map((t, j) => (
              <span key={j} className="absolute right-0 left-1 flex translate-y-1/2 items-center gap-1 text-[10px] leading-none text-def/80" style={{ bottom: `${3 + j * 47}%` }}>
                <span className="h-px w-1.5 shrink-0 bg-def/50" />
                <Num>{t}</Num>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* The line, kept in view while the bars scroll underneath. */}
      <div className="pointer-events-none absolute top-0 z-20" style={{ left: yAxisW, right: (next ? nextW : 0) + defW, height }}>
        <div className="absolute inset-x-0 border-t-2 border-dashed border-accent" style={{ bottom: `${pct(line)}%`, marginBottom: -1 }}>
          {onLine ? (
            <LineHandle line={line} max={max} ceiling={maxLine} onLine={onLine} dragging={dragging} setDragging={setDragging} stepFrom={stepFrom} hits={hits} n={n} compact={compact} />
          ) : (
            <span className="absolute -top-2.5 right-0 rounded-[3px] bg-accent px-1 text-[10px] leading-4 text-accent-ink"><Num>{formatLine(line)}</Num></span>
          )}
        </div>
      </div>
      {!compact && type === "bar" && !ghostUnit && ghostName && (
        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-3" style={{ paddingLeft: yAxisW }}>
          <span aria-hidden className="inline-block size-2.5 rounded-[2px]" style={{ background: "color-mix(in srgb, var(--text-2) 55%, transparent)" }} />
          Grey bar and number: {ghostName}
        </p>
      )}
    </div>
  );
}

function LineHandle({ line, max, ceiling, onLine, dragging, setDragging, stepFrom, hits, n, compact }: {
  line: number; max: number; ceiling: number; onLine: (n: number) => void; dragging: boolean; setDragging: (b: boolean) => void;
  stepFrom: (start: { y: number; line: number; last?: number }, clientY: number) => void; hits: number; n: number; compact?: boolean;
}) {
  const start = useRef<{ y: number; line: number; last?: number } | null>(null);
  return (
    <span
      role="slider"
      tabIndex={0}
      aria-label="Line"
      aria-valuenow={line}
      aria-valuemin={0.5}
      aria-valuemax={Math.min(Math.max(max, line), ceiling)}
      onKeyDown={(e) => {
        const step = e.key === "PageUp" || e.key === "PageDown" ? 2.5 : 0.5;
        if (e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); onLine(Math.min(ceiling, line + step)); }
        if (e.key === "ArrowDown" || e.key === "PageDown") { e.preventDefault(); onLine(Math.max(0.5, line - step)); }
      }}
      onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); (e.currentTarget as Element).setPointerCapture(e.pointerId); start.current = { y: e.clientY, line }; setDragging(true); }}
      onPointerMove={(e) => { if (start.current) { e.stopPropagation(); stepFrom(start.current, e.clientY); } }}
      onPointerUp={() => { start.current = null; setDragging(false); }}
      onPointerCancel={() => { start.current = null; setDragging(false); }}
      className={cn(
        "pointer-events-auto absolute right-0 flex -translate-y-1/2 cursor-ns-resize before:absolute before:-inset-x-2 before:-inset-y-3 before:content-[''] items-center gap-1 rounded-full bg-accent text-accent-ink shadow-[0_2px_10px_rgb(0_0_0/0.35)] outline-none focus-visible:ring-2 focus-visible:ring-ink",
        compact ? "h-5 px-1.5 text-[10px]" : "h-7 px-2 text-xs",
        dragging && "scale-105",
      )}
      style={{ top: -1, touchAction: "none" }}
    >
      <GripHorizontal size={compact ? 10 : 13} />
      <Num>{formatLine(line)}</Num>
      {dragging && <span className="opacity-75"><Num>{`· ${hits}/${n}`}</Num></span>}
    </span>
  );
}

/** Compact over/under switch for chart toolbars. */
export function SideToggle({ side, onSide, yesNo }: { side: "over" | "under"; onSide: (s: "over" | "under") => void; yesNo?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Over or under" className="inline-flex h-8 shrink-0 rounded-[6px] border border-line-2 p-0.5">
      {(["over", "under"] as const).map((s) => (
        <button key={s} role="radio" aria-checked={side === s} onClick={() => onSide(s)} title={s === "over" ? (yesNo ? "Yes" : "Over") : yesNo ? "No" : "Under"}
          className={cn("w-7 rounded-[4px] text-xs transition-colors", side === s ? (s === "over" ? "bg-pos text-bg" : "bg-neg text-bg") : "text-ink-3 hover:text-ink")}>
          {s === "over" ? (yesNo ? "Y" : "O") : yesNo ? "N" : "U"}
        </button>
      ))}
    </div>
  );
}

/**
 * The next-game card, drawn over the page (not inside the chart's scroll box) so it shows in full.
 * It sits left of the column and is nudged up or down to stay on screen.
 */
function NextPopover({ anchor, children, onEnter, onLeave, onClose }: { anchor: React.RefObject<HTMLDivElement | null>; children: ReactNode; onEnter: () => void; onLeave: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const el = box.current;
      if (!a || !el) return;
      const w = el.offsetWidth, h = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
      const left = Math.max(8, Math.min(a.left - w - 6, vw - w - 8));
      const top = Math.max(8, Math.min(a.top, vh - h - 8));
      setPos({ left, top });
    };
    place();
    const ro = new ResizeObserver(place);
    if (box.current) ro.observe(box.current);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    // A tap anywhere else closes it.
    const away = (e: PointerEvent) => { const t = e.target as Node; if (!box.current?.contains(t) && !anchor.current?.contains(t)) onClose(); };
    window.addEventListener("keydown", esc);
    document.addEventListener("pointerdown", away);
    return () => { ro.disconnect(); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); window.removeEventListener("keydown", esc); document.removeEventListener("pointerdown", away); };
  }, [anchor, onClose]);
  return createPortal(
    <div
      ref={box}
      onPointerEnter={onEnter}
      onPointerLeave={(e) => e.pointerType === "mouse" && onLeave()}
      onClick={(e) => e.stopPropagation()}
      className="anim-fade fixed z-50 max-h-[calc(100vh-16px)] w-[min(340px,calc(100vw-16px))] overflow-y-auto rounded-lg border border-line-2 bg-card shadow-xl"
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}
    >
      {children}
    </div>,
    document.body,
  );
}
