import { useState } from "react";
import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Form } from "@/data/darts/model";
import type { DartsWorld } from "@/data/darts/world";
import { P1_C, P2_C } from "./common";

/** Numbers round the board, clockwise from the top. */
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
/** Radii as a share of the double's outer edge (170 mm). */
const R = { bull: 6.35 / 170, outer: 15.9 / 170, t1: 99 / 170, t2: 107 / 170, d1: 162 / 170, d2: 1 };

type Ring = "bull" | "inner" | "treble" | "outer" | "double";
interface RingStat { ring: Ring; label: string; note: string; a: number; b: number; league: number; fmt: (x: number) => string }

const C = 150, S = 120; // centre and double radius in SVG units

function arc(r0: number, r1: number, a0: number, a1: number) {
  const p = (r: number, a: number) => `${C + r * Math.sin(a)},${C - r * Math.cos(a)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(r0, a0)} L${p(r1, a0)} A${r1},${r1} 0 ${large} 1 ${p(r1, a1)} L${p(r0, a1)} A${r0},${r0} 0 ${large} 0 ${p(r0, a0)} Z`;
}

/** How strong a value is against the league, 0 to 1 (league average sits at 0.5). */
const heat = (x: number, league: number) => Math.max(0.06, Math.min(1, (x / Math.max(1e-6, league)) * 0.5));

/**
 * A dartboard as a scoring map: player 1 lights the left half, player 2 the right. Each ring is one
 * part of the game, brighter the more he does it against the field: the bull for 180s, the treble for
 * 140+ visits, the outer single for 100+ visits, the inner single for his average and the double for
 * his checkout rate. Tap a ring to read it.
 */
export function ScoringBoard({ w, forms, names }: { w: DartsWorld; forms: [Form, Form]; names: [string, string] }) {
  const L = w.league;
  const stats: RingStat[] = [
    { ring: "bull", label: "180s", note: "a leg", a: forms[0].r180, b: forms[1].r180, league: L.per180, fmt: (x) => x.toFixed(2) },
    { ring: "treble", label: "140+ visits", note: "a leg", a: forms[0].r140, b: forms[1].r140, league: L.per140, fmt: (x) => x.toFixed(2) },
    { ring: "outer", label: "100+ visits", note: "a leg", a: forms[0].r100, b: forms[1].r100, league: L.per100, fmt: (x) => x.toFixed(2) },
    { ring: "inner", label: "3-dart average", note: "", a: forms[0].avg, b: forms[1].avg, league: L.avg, fmt: (x) => x.toFixed(1) },
    { ring: "double", label: "Checkout %", note: "", a: forms[0].co, b: forms[1].co, league: L.co, fmt: (x) => `${x.toFixed(1)}%` },
  ];
  const [pick, setPick] = useState<Ring | null>(null);
  const by = Object.fromEntries(stats.map((s) => [s.ring, s])) as Record<Ring, RingStat>;
  // The average is shaded on its spread, not its size: 90 v 100 is a big gap though the ratio is small.
  const level = (s: RingStat, v: number) => (s.ring === "inner" ? Math.max(0.06, Math.min(1, 0.5 + (v - L.avg) / (4 * L.avgSd))) : heat(v, s.league));
  const segs: React.ReactNode[] = [];
  const step = (2 * Math.PI) / 20;
  ORDER.forEach((num, i) => {
    const a0 = i * step - step / 2, a1 = a0 + step;
    const mid = (a0 + a1) / 2;
    // Which player's half: the 20 and 3 sit on the dividing line, split by angle.
    const left = Math.sin(mid) < 0;
    const color = left ? P1_C : P2_C;
    const dark = i % 2 === 0;
    const rings: [Ring, number, number, string][] = [
      ["inner", R.outer, R.t1, dark ? "#1b1b1b" : "#d9d2bd"],
      ["treble", R.t1, R.t2, dark ? "#a32424" : "#1c7a3e"],
      ["outer", R.t2, R.d1, dark ? "#1b1b1b" : "#d9d2bd"],
      ["double", R.d1, R.d2, dark ? "#a32424" : "#1c7a3e"],
    ];
    for (const [ring, r0, r1, base] of rings) {
      const s = by[ring];
      const op = level(s, left ? s.a : s.b) * (pick && pick !== ring ? 0.25 : 0.9);
      segs.push(
        <g key={`${num}-${ring}`} onClick={() => setPick(pick === ring ? null : ring)} className="cursor-pointer">
          <path d={arc(r0 * S, r1 * S, a0, a1)} fill={base} />
          <path d={arc(r0 * S, r1 * S, a0, a1)} fill={color} fillOpacity={op} stroke="#8a8a8a" strokeOpacity={0.35} strokeWidth={0.4} />
        </g>,
      );
    }
    const tr = S * 1.11;
    segs.push(<text key={`n${num}`} x={C + tr * Math.sin(mid)} y={C - tr * Math.cos(mid)} textAnchor="middle" dominantBaseline="central" className="fill-ink-3" style={{ fontSize: 10 }}>{num}</text>);
  });
  const bull = by.bull;
  const half = (r: number, leftSide: boolean) => `M${C},${C - r} A${r},${r} 0 0 ${leftSide ? 0 : 1} ${C},${C + r} Z`;
  const shown = pick ? [by[pick]] : stats;
  return (
    <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,260px)_1fr]">
      <svg viewBox="0 0 300 300" className="mx-auto w-full max-w-[280px] select-none" role="img" aria-label="Scoring board: each ring shaded by how often each player does it">
        <circle cx={C} cy={C} r={S * 1.2} className="fill-card-2" />
        {segs}
        {[true, false].map((lf) => (
          <g key={String(lf)} onClick={() => setPick(pick === "bull" ? null : "bull")} className="cursor-pointer">
            <path d={half(R.outer * S, lf)} fill="#1c7a3e" />
            <path d={half(R.outer * S, lf)} fill={lf ? P1_C : P2_C} fillOpacity={level(bull, lf ? bull.a : bull.b) * (pick && pick !== "bull" ? 0.25 : 0.9)} />
            <path d={half(R.bull * S, lf)} fill="#a32424" />
            <path d={half(R.bull * S, lf)} fill={lf ? P1_C : P2_C} fillOpacity={level(bull, lf ? bull.a : bull.b) * (pick && pick !== "bull" ? 0.25 : 0.9)} />
          </g>
        ))}
        <line x1={C} y1={C - S * 1.04} x2={C} y2={C + S * 1.04} stroke="var(--bg)" strokeWidth={1.5} />
      </svg>
      <div className="min-w-0">
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <span className="truncate" style={{ color: P1_C }}>◧ {names[0]}</span>
          <span className="truncate" style={{ color: P2_C }}>{names[1]} ◨</span>
        </div>
        <ul className="space-y-1.5">
          {shown.map((s) => {
            const tot = s.a + s.b || 1;
            return (
              <li key={s.ring}>
                <button onClick={() => setPick(pick === s.ring ? null : s.ring)} className={cn("block w-full rounded-md px-2 py-1.5 text-left", pick === s.ring ? "bg-card-3" : "hover:bg-card-2")}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <Num className={cn(s.a >= s.b ? "text-ink" : "text-ink-2")}>{s.fmt(s.a)}</Num>
                    <span className="truncate text-[11px] text-ink-3">{s.label}{s.note ? ` ${s.note}` : ""} · <RingName ring={s.ring} /></span>
                    <Num className={cn(s.b >= s.a ? "text-ink" : "text-ink-2")}>{s.fmt(s.b)}</Num>
                  </div>
                  <div className="mt-1 flex h-1.5 gap-0.5 overflow-hidden rounded-full">
                    <span style={{ width: `${(s.a / tot) * 100}%`, background: P1_C }} />
                    <span style={{ width: `${(s.b / tot) * 100}%`, background: P2_C }} />
                  </div>
                  {pick === s.ring && <p className="mt-1 text-[10px] text-ink-3">Field average {s.fmt(s.league)}. Brighter than the board's middle shade means better than the field.</p>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function RingName({ ring }: { ring: Ring }) {
  return <>{{ bull: "bull", inner: "inner single", treble: "treble", outer: "outer single", double: "double" }[ring]}</>;
}
