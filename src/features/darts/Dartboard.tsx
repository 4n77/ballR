import { useState } from "react";
import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formOf, type DModel, type Form } from "@/data/darts/model";
import type { DartsWorld } from "@/data/darts/world";
import { P1_C, P2_C, shortOf } from "./common";

/** Numbers round the board, clockwise from the top. */
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
/** Radii as a share of the double's outer edge (170 mm). */
const R = { bull: 6.35 / 170, outer: 15.9 / 170, t1: 99 / 170, t2: 107 / 170, d1: 162 / 170, d2: 1 };
const C = 150, S = 120; // centre and double radius in SVG units

type Ring = "bull" | "treble" | "outer" | "inner" | "double";
type Key = "r180" | "r140" | "r100" | "avg" | "co";
interface RingDef { ring: Ring; key: Key; name: string; label: string; what: string; fmt: (x: number) => string; market?: string }

/** Each ring of the board stands for one part of the game. */
const RINGS: RingDef[] = [
  { ring: "inner", key: "avg", name: "Inner single", label: "Overall level", what: "His 3-dart average: points per visit of three darts. Tour players sit near 93, the best go past 100.", fmt: (x) => x.toFixed(1), market: "hiavg" },
  { ring: "bull", key: "r180", name: "Bull", label: "Power", what: "180s a leg. A 180 is the top visit: three treble 20s. More of them means shorter legs.", fmt: (x) => x.toFixed(2), market: "m180" },
  { ring: "treble", key: "r140", name: "Treble", label: "Heavy scoring", what: "Visits of 140 to 179 a leg. Big visits leave short finishes.", fmt: (x) => x.toFixed(2) },
  { ring: "outer", key: "r100", name: "Outer single", label: "Steady scoring", what: "Visits of 100 to 139 a leg. Keeps the pressure on between the big ones.", fmt: (x) => x.toFixed(2) },
  { ring: "double", key: "co", name: "Double", label: "Finishing", what: "Checkout %: share of darts at a winning double that hit. A leg starts at 501 and must end on a double, so this wins legs.", fmt: (x) => `${x.toFixed(1)}%`, market: "hco" },
];

/* ---------------------------------------------------------------- field ranks */

const fieldCache = new WeakMap<DartsWorld, Record<Key, number[]>>();
/** Every player with 8+ matches with stats, his form on each key, sorted: the field he is ranked in. */
function fieldOf(w: DartsWorld) {
  let f = fieldCache.get(w);
  if (!f) {
    const forms = [...w.byPlayer.entries()].filter(([, ms]) => ms.filter((m) => m.stats).length >= 8).map(([id]) => formOf(w, id));
    f = Object.fromEntries((["r180", "r140", "r100", "avg", "co"] as Key[]).map((k) => [k, forms.map((x) => x[k]).sort((a, b) => a - b)])) as Record<Key, number[]>;
    fieldCache.set(w, f);
  }
  return f;
}
/** Share of the field he is better than, 0 to 1. */
function rankIn(xs: number[], v: number) {
  if (!xs.length) return 0.5;
  let lo = 0;
  while (lo < xs.length && xs[lo] < v) lo++;
  return lo / xs.length;
}
const median = (xs: number[]) => (xs.length ? xs[Math.floor(xs.length / 2)] : 0);
const topText = (p: number) => (p >= 0.5 ? `Top ${Math.max(1, Math.round((1 - p) * 100))}%` : `Bottom ${Math.max(1, Math.round(p * 100))}%`);
const verdict = (p: number) => (p >= 0.9 ? "Elite" : p >= 0.7 ? "Strong" : p >= 0.4 ? "Average" : p >= 0.2 ? "Below par" : "Weak");
/** Red below the field, amber around it, green above. */
const heatColor = (p: number) => `hsl(${Math.round(4 + p * 128)} ${62 + Math.abs(p - 0.5) * 30}% ${46 + (p > 0.5 ? 0 : 4)}%)`;

/** A one-line read of his game: his best part and his weakest, ranked in the field. */
function styleOf(ps: Record<Key, number>) {
  const ranked = RINGS.map((r) => ({ r, p: ps[r.key] })).sort((a, b) => b.p - a.p);
  const best = ranked[0], worst = ranked[ranked.length - 1];
  const b = `${best.r.label} is his strength (${topText(best.p).toLowerCase()})`;
  if (worst.p >= 0.6) return `${b}, and no weak spot: every part is in the top 40%.`;
  if (best.p < 0.5) return `Below the field middle in every part. Best: ${best.r.label.toLowerCase()} (${topText(best.p).toLowerCase()}).`;
  return `${b}. ${worst.r.label} is the weak spot (${topText(worst.p).toLowerCase()}).`;
}

function arc(r0: number, r1: number, a0: number, a1: number) {
  const p = (r: number, a: number) => `${C + r * Math.sin(a)},${C - r * Math.cos(a)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(r0, a0)} L${p(r1, a0)} A${r1},${r1} 0 ${large} 1 ${p(r1, a1)} L${p(r0, a1)} A${r0},${r0} 0 ${large} 0 ${p(r0, a0)} Z`;
}

/**
 * A dartboard as a scouting map. Head to head: each ring is lit in the colour of whoever is better at
 * that part of the game, brighter for a bigger gap. One player: each ring is coloured by where he
 * ranks in the field, red at the bottom to green at the top. Tap a ring, or a row, to read it.
 */
export function ScoringBoard({ w, m, forms }: { w: DartsWorld; m: DModel; forms: [Form, Form] }) {
  const [view, setView] = useState<"h2h" | 0 | 1>("h2h");
  const [pick, setPick] = useState<Ring | null>(null);
  const field = fieldOf(w);
  const names = [shortOf(w, m.f.p[0]), shortOf(w, m.f.p[1])];
  const ps = forms.map((f) => Object.fromEntries(RINGS.map((r) => [r.key, rankIn(field[r.key], f[r.key])])) as Record<Key, number>);
  const byRing = Object.fromEntries(RINGS.map((r) => [r.ring, r])) as Record<Ring, RingDef>;
  const leader = (r: RingDef) => (forms[0][r.key] === forms[1][r.key] ? -1 : forms[0][r.key] > forms[1][r.key] ? 0 : 1);
  const wins = [0, 1].map((i) => RINGS.filter((r) => leader(r) === i).length);

  /** Colour and strength of one ring in the current view. */
  const paint = (ring: Ring): [string, number] => {
    const r = byRing[ring];
    if (view === "h2h") {
      const l = leader(r);
      if (l < 0) return ["#888", 0.3];
      const gap = Math.abs(ps[0][r.key] - ps[1][r.key]);
      return [l === 0 ? P1_C : P2_C, 0.35 + Math.min(1, gap * 1.6) * 0.6];
    }
    return [heatColor(ps[view][r.key]), 0.92];
  };
  const dim = (ring: Ring) => (pick && pick !== ring ? 0.18 : 1);

  const step = (2 * Math.PI) / 20;
  const segs: React.ReactNode[] = [];
  ORDER.forEach((num, i) => {
    const a0 = i * step - step / 2, a1 = a0 + step, mid = (a0 + a1) / 2;
    const dark = i % 2 === 0;
    const rings: [Ring, number, number, string][] = [
      ["inner", R.outer, R.t1, dark ? "#151515" : "#2a2a2a"],
      ["treble", R.t1, R.t2, dark ? "#3a1414" : "#123a20"],
      ["outer", R.t2, R.d1, dark ? "#151515" : "#2a2a2a"],
      ["double", R.d1, R.d2, dark ? "#3a1414" : "#123a20"],
    ];
    for (const [ring, r0, r1, base] of rings) {
      const [col, op] = paint(ring);
      segs.push(
        <g key={`${num}-${ring}`} onClick={() => setPick(pick === ring ? null : ring)} className="cursor-pointer">
          <path d={arc(r0 * S, r1 * S, a0, a1)} fill={base} />
          {/* Alternate segments a touch darker so it still reads as a board. */}
          <path d={arc(r0 * S, r1 * S, a0, a1)} fill={col} fillOpacity={op * dim(ring) * (dark ? 0.82 : 1)} stroke="#000" strokeOpacity={0.35} strokeWidth={0.5} />
        </g>,
      );
    }
    const tr = S * 1.1;
    segs.push(<text key={`n${num}`} x={C + tr * Math.sin(mid)} y={C - tr * Math.cos(mid)} textAnchor="middle" dominantBaseline="central" className="fill-ink-3" style={{ fontSize: 10 }}>{num}</text>);
  });
  const [bc, bo] = paint("bull");
  const focus = pick ? byRing[pick] : null;

  return (
    <div className="space-y-3">
      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-lg border border-line bg-card-2 p-1">
        {([["h2h", "Head to head"], [0, names[0]], [1, names[1]]] as const).map(([v, label]) => (
          <button key={String(v)} role="tab" aria-selected={view === v} onClick={() => setView(v)}
            className={cn("flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-md px-2 text-xs transition-colors", view === v ? "bg-card-3 text-ink" : "text-ink-3 hover:text-ink-2")}>
            {v !== "h2h" && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: v === 0 ? P1_C : P2_C }} />}
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {/* The headline for the view */}
      {view === "h2h" ? (
        <div className="flex items-center justify-center gap-3 text-center">
          <span className="text-2xl" style={{ color: P1_C }}><Num>{String(wins[0])}</Num></span>
          <span className="text-xs text-ink-2">{wins[0] === wins[1] ? "Even across the board" : `${names[wins[0] > wins[1] ? 0 : 1]} is better in ${Math.max(...wins)} of 5 parts`}</span>
          <span className="text-2xl" style={{ color: P2_C }}><Num>{String(wins[1])}</Num></span>
        </div>
      ) : (
        <p className="text-center text-xs text-ink-2">{styleOf(ps[view])}</p>
      )}

      <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,280px)_1fr]">
        <div className="relative">
          <svg viewBox="0 0 300 300" className="mx-auto w-full max-w-[300px] select-none" role="img" aria-label="Scouting board">
            <circle cx={C} cy={C} r={S * 1.2} className="fill-card-2" />
            {segs}
            <g onClick={() => setPick(pick === "bull" ? null : "bull")} className="cursor-pointer">
              <circle cx={C} cy={C} r={R.outer * S} fill="#123a20" />
              <circle cx={C} cy={C} r={R.outer * S} fill={bc} fillOpacity={bo * dim("bull") * 0.85} />
              <circle cx={C} cy={C} r={R.bull * S} fill={bc} fillOpacity={bo * dim("bull")} stroke="#000" strokeOpacity={0.4} strokeWidth={0.6} />
            </g>
          </svg>
          {focus && (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
              <span className="rounded-md bg-bg/85 px-2 py-1 text-center text-[11px] leading-tight text-ink shadow">
                {focus.label}<br /><span className="text-ink-3">{focus.name.toLowerCase()}</span>
              </span>
            </div>
          )}
        </div>

        <ul className="space-y-1">
          {RINGS.map((r) => {
            const open = pick === r.ring;
            const l = leader(r);
            const mk = r.market ? m.markets.find((x) => x.id === r.market) : undefined;
            return (
              <li key={r.ring}>
                <button onClick={() => setPick(open ? null : r.ring)} className={cn("block w-full rounded-md px-2.5 py-2 text-left transition-colors", open ? "bg-card-3" : "hover:bg-card-2", pick && !open && "opacity-50")}>
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ background: paint(r.ring)[0], opacity: paint(r.ring)[1] }} />
                    <span className="min-w-0 flex-1 truncate text-xs text-ink">{r.label} <span className="text-[10px] text-ink-3">· {r.name.toLowerCase()}</span></span>
                    {view === "h2h" ? (
                      <span className="flex shrink-0 items-baseline gap-1.5 text-xs">
                        <Num className={l === 0 ? "" : "text-ink-3"}>{r.fmt(forms[0][r.key])}</Num>
                        <span className="text-[10px] text-ink-3">v</span>
                        <Num className={l === 1 ? "" : "text-ink-3"}>{r.fmt(forms[1][r.key])}</Num>
                      </span>
                    ) : (
                      <span className="flex shrink-0 items-baseline gap-2 text-xs">
                        <Num className="text-ink">{r.fmt(forms[view][r.key])}</Num>
                        <span className="w-[72px] text-right text-[10px] leading-tight whitespace-nowrap" style={{ color: heatColor(ps[view][r.key]) }}>
                          {topText(ps[view][r.key])}<br /><span className="text-ink-3">{verdict(ps[view][r.key])}</span>
                        </span>
                      </span>
                    )}
                  </div>
                  {/* Where each sits in the field: 0 is the worst player, the end the best. */}
                  <FieldStrip a={ps[0][r.key]} b={ps[1][r.key]} only={view === "h2h" ? null : view} />
                  {open && (
                    <div className="mt-1.5 space-y-1 text-[11px] leading-snug text-ink-2">
                      <p>{r.what}</p>
                      <p className="text-ink-3">
                        Field middle {r.fmt(median(field[r.key]))}. {names[0]} {topText(ps[0][r.key]).toLowerCase()}, {names[1]} {topText(ps[1][r.key]).toLowerCase()}.
                      </p>
                      {mk && (
                        <p>
                          {mk.title}: {mk.outcomes.filter((o) => o.label !== "Tie").map((o) => `${o.label === "{1}" ? names[0] : names[1]} ${Math.round(o.p * 100)}%`).join(", ")}
                          <span className="text-ink-3"> (see Markets)</span>
                        </p>
                      )}
                    </div>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="text-[10px] leading-snug text-ink-3">
        {view === "h2h" ? "Each ring lights up in the colour of the better player at it, brighter for a bigger gap." : "Rings coloured by his rank in the field of tour players: red bottom, amber middle, green top."} Last 30 matches, ranked against {field.avg.length} players.
      </p>
    </div>
  );
}

/** A bar for the whole field with a dot for each player (or one), so the gap reads at a glance. */
function FieldStrip({ a, b, only }: { a: number; b: number; only: 0 | 1 | null }) {
  return (
    <div className="relative mt-1.5 h-2">
      <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full" style={{ background: "linear-gradient(90deg, hsl(4 70% 46% / .45), hsl(68 62% 46% / .45), hsl(132 70% 46% / .45))" }} />
      <div className="absolute top-0 h-2 w-px bg-ink-3" style={{ left: "50%" }} />
      {[a, b].map((p, i) => (only == null || only === i) && (
        <span key={i} className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card"
          style={{ left: `${Math.max(2, Math.min(98, p * 100))}%`, background: i === 0 ? P1_C : P2_C }} />
      ))}
    </div>
  );
}
