import { useMemo, useState } from "react";
import { Num, PANEL, Segmented, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ordinal } from "@/lib/format";
import { useAsync } from "@/data/hooks";
import { soccerShots, type SoccerWorld } from "@/data/soccer/world";
import { ZONES, shotProfiles, zoneOf, type ZoneKey } from "@/data/soccer/analysis";
import type { RawFixture, Shot } from "@/data/soccer/types";
import { heatN } from "../SoccerDvp";
import { clubName } from "../common";
import { PanelHead } from "./parts";

export const W = 68;   // pitch width, metres
export const H = 36;   // depth shown from the goal line, metres
export const LEN = 1.05; // x is a percent of a 105 m pitch
export const WID = 0.68;

/**
 * Where a side shoots from, or where it lets opponents shoot from, on a half pitch: zones shaded
 * by where they rank in the league, and every shot as a dot. Goals are filled.
 */
/** Shot marks: red cross off target or blocked, green ring on target. Bright enough to read on the zone colours. */
export const MISS = "#ff5c5c";
export const ON = "#3ee08f";

export function ShotMap({ w, f }: { w: SoccerWorld; f: RawFixture }) {
  const shots = useAsync(() => soccerShots(f.l), [f.l]);
  const [team, setTeam] = useState<"h" | "a">("a");
  const [mode, setMode] = useState<"against" | "for">("against");
  const [view, setView] = useState<"zones" | "shots">("zones");
  const [showDots, setShowDots] = useState(true);
  const [only, setOnly] = useState<"all" | "target" | "goals">("all");
  const [zone, setZone] = useState<ZoneKey | null>(null);
  const tid = team === "h" ? f.h : f.a;
  const other = team === "h" ? f.a : f.h;
  const profiles = useMemo(() => (shots.data ? shotProfiles(w, shots.data, f.l, mode === "against") : null), [w, shots.data, f.l, mode]);
  const opp = useMemo(() => (shots.data ? shotProfiles(w, shots.data, f.l, mode !== "against") : null), [w, shots.data, f.l, mode]);
  // League average per zone, for the marker on each bar.
  const avg = useMemo(() => {
    if (!profiles?.size) return null;
    const list = [...profiles.values()];
    return Object.fromEntries(ZONES.map((z) => [z.key, list.reduce((s, p) => s + p.zones[z.key].shots, 0) / list.length])) as Record<ZoneKey, number>;
  }, [profiles]);
  const p = profiles?.get(tid);
  const o = opp?.get(other);
  const name = (id: number) => clubName(w.teams.get(id)?.name ?? "");
  const verb = mode === "against" ? "allows" : "takes";
  const top = p ? Math.max(...ZONES.map((z) => Math.max(p.zones[z.key].shots, avg?.[z.key] ?? 0))) : 1;
  const dots = p ? p.shots.filter((s) => s[0] * LEN <= H && (only === "all" || (only === "goals" ? s[4] === 0 : s[4] <= 1)) && (!zone || zoneOf(s[0], s[1]) === zone)) : [];

  return (
    <section className={PANEL}>
      <PanelHead
        title="Shot map"
        note={`Where ${name(tid)} ${mode === "against" ? "let opponents shoot from" : "shoot from"}, per game in this competition, ranked against every side in the league.`}
      />
      <div className="flex flex-wrap items-center gap-2 px-3.5 pt-3">
        <Segmented size="sm" value={team} onChange={(t) => { setTeam(t); setZone(null); }} options={[{ value: "h", label: name(f.h) }, { value: "a", label: name(f.a) }]} />
        <Segmented size="sm" value={mode} onChange={(m) => { setMode(m); setZone(null); }} options={[{ value: "against", label: "Allowed" }, { value: "for", label: "Taken" }]} />
        <Segmented size="sm" value={view} onChange={setView} options={[{ value: "zones", label: "Zones" }, { value: "shots", label: "Shots only" }]} />
        {view === "zones" && (
          <button onClick={() => setShowDots(!showDots)} aria-pressed={showDots} className={cn("h-7 rounded-full border px-2.5 text-[11px]", showDots ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2")}>
            {showDots ? "Shots on" : "Shots off"}
          </button>
        )}
      </div>
      {shots.loading ? <Skeleton className="m-3.5 h-64" /> : !p ? (
        <p className="px-3.5 py-6 text-sm text-ink-3">{shots.data ? "Not enough games with shot data in this competition yet." : "Shot maps arrive with the next data refresh."}</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 p-3.5 md:grid-cols-[1fr_260px]">
          <div>
            {(view === "shots" || showDots) && (
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                {(["all", "target", "goals"] as const).map((k) => (
                  <button key={k} onClick={() => setOnly(k)} className={cn("h-7 rounded-full border px-2.5 text-[11px]", only === k ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2")}>
                    {{ all: "All shots", target: "On target", goals: "Goals" }[k]}
                  </button>
                ))}
                <span className="ml-auto text-[10px] text-ink-3"><Num>{String(dots.length)}</Num> shots in <Num>{String(p.games)}</Num> games</span>
              </div>
            )}
            <svg viewBox={`-1 -1 ${W + 2} ${H + 2}`} className="block w-full rounded-md" style={{ background: view === "zones" ? "var(--card-2)" : "color-mix(in srgb, var(--pos) 7%, var(--card-2))" }} role="img" aria-label="Shot map">
              {view === "zones" && ZONES.map((z) => {
                const r = p.zones[z.key];
                const x0 = z.y[0] * WID, x1 = z.y[1] * WID, y0 = z.x[0] * LEN, y1 = Math.min(H, z.x[1] * LEN);
                const dim = zone && zone !== z.key;
                return (
                  <g key={z.key} onClick={() => setZone(zone === z.key ? null : z.key)} className="cursor-pointer" opacity={dim ? 0.35 : 1}>
                    <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={heatN(r.n + 1 - r.rank, r.n).background} style={{ stroke: "var(--card)" }} strokeWidth={0.7} />
                    {zone === z.key && <rect x={x0 + 0.5} y={y0 + 0.5} width={x1 - x0 - 1} height={y1 - y0 - 1} fill="none" style={{ stroke: "var(--accent)" }} strokeWidth={0.5} />}
                  </g>
                );
              })}
              <PitchLines strong={view === "zones"} />
              {/* Numbers on top of the lines */}
              {view === "zones" && ZONES.map((z) => {
                const r = p.zones[z.key];
                const x0 = z.y[0] * WID, x1 = z.y[1] * WID, y0 = z.x[0] * LEN, y1 = Math.min(H, z.x[1] * LEN);
                const on = showDots;
                // With shots drawn, the number shrinks to a tag at the top of the zone so it covers fewer of them.
                const small = z.key === "six" || on;
                const cx = (x0 + x1) / 2, cy = on && z.key !== "six" ? y0 + 2.4 : (y0 + y1) / 2;
                return (
                  <g key={z.key} pointerEvents="none" opacity={zone && zone !== z.key ? 0.35 : 1}>
                    <rect x={cx - (on && z.key !== "six" ? 5.4 : small ? 3.4 : 4.6)} y={cy - (small ? 1.6 : 2.9)} width={on && z.key !== "six" ? 10.8 : small ? 6.8 : 9.2} height={small ? 3.2 : 5.8} rx={1} style={{ fill: "var(--card)" }} opacity={on ? 0.8 : 0.92} />
                    <text x={cx} y={small ? cy + 0.1 : cy - 0.9} textAnchor="middle" dominantBaseline="middle" fontSize={small ? 1.8 : 2.6} style={{ fill: "var(--text)" }}>{on && z.key !== "six" ? `${r.shots.toFixed(1)} · ${ordinal(r.rank)}` : r.shots.toFixed(1)}</text>
                    {!small && <text x={cx} y={cy + 1.6} textAnchor="middle" dominantBaseline="middle" fontSize={1.5} style={{ fill: "var(--text-2)" }}>{ordinal(r.rank)}</text>}
                  </g>
                );
              })}
              {(view === "shots" || showDots) && <ShotMarks dots={dots} />}
            </svg>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-ink-3">
              {view === "zones" && (
                <>
                  <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: heatN(1, 20).background }} />Fewest in the league</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: heatN(20, 20).background }} />Most</span>
                  <span>Number: shots a game. Tap a zone.</span>
                </>
              )}
              {(view === "shots" || showDots) && (
                <>
                  <span className="inline-flex items-center gap-1"><svg viewBox="0 0 21 21" className="h-3.5 w-3.5"><use href="#sm-ball" x={0} y={0} width={21} height={21} /></svg>Goal</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border-[2px]" style={{ borderColor: ON }} />On target</span>
                  <span className="inline-flex items-center gap-1"><span className="text-[12px] leading-none" style={{ color: MISS }}>✕</span>Off target or blocked</span>
                  <span>Penalties left out.</span>
                </>
              )}
            </div>
          </div>
          <div>
            <div className="mb-1.5 flex items-baseline justify-between border-b border-line pb-1.5 text-xs">
              <span className="text-ink">All shots a game</span>
              <span><Num className="text-ink">{p.total.shots.toFixed(1)}</Num> <span className="text-ink-3">· xG <Num>{p.total.xg.toFixed(2)}</Num> · {ordinal(p.total.rank)}/{p.total.n}</span></span>
            </div>
            <ul className="space-y-1.5">
              {ZONES.map((z) => {
                const r = p.zones[z.key];
                const ro = o?.zones[z.key];
                const heat = heatN(r.n + 1 - r.rank, r.n);
                return (
                  <li key={z.key}>
                    <button onClick={() => setZone(zone === z.key ? null : z.key)} className={cn("w-full rounded-md px-1.5 py-1 text-left", zone === z.key ? "bg-card-2" : "hover:bg-card-2")}>
                      <span className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="truncate text-ink-2">{z.label}</span>
                        <span className="shrink-0"><Num className="text-ink">{r.shots.toFixed(1)}</Num> <span className="rounded-[3px] px-1 text-[10px]" style={heat}>{ordinal(r.rank)}</span></span>
                      </span>
                      <span className="relative mt-1 block h-1.5 rounded-full bg-card-3">
                        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(r.shots / top) * 100}%`, background: heat.background }} />
                        {avg && <span className="absolute -top-0.5 h-2.5 w-0.5 rounded-full bg-ink" style={{ left: `${(avg[z.key] / top) * 100}%` }} title="League average" />}
                      </span>
                    </button>
                    {zone === z.key && ro && (
                      <p className="px-1.5 pt-1 pb-1 text-[11px] leading-snug text-ink-3">
                        {name(tid)} {verb} <Num className="text-ink">{r.shots.toFixed(1)}</Num> a game here (xG <Num>{r.xg.toFixed(2)}</Num>), {ordinal(r.rank)} most of {r.n}.
                        {" "}{name(other)} {mode === "against" ? "take" : "allow"} <Num className="text-ink">{ro.shots.toFixed(1)}</Num> from here, {ordinal(ro.rank)} most.
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[10px] text-ink-3">White tick: league average.</p>
          </div>
        </div>
      )}
    </section>
  );
}

/** Penalty area, six-yard box, D and goal on the half pitch drawn. */
export function PitchLines({ strong }: { strong: boolean }) {
  return (
              <g fill="none" style={{ stroke: strong ? "var(--text)" : "var(--text-3)" }} strokeOpacity={strong ? 0.35 : 1} strokeWidth={0.25} pointerEvents="none">
                <rect x={0} y={0} width={W} height={H + 1} />
                <rect x={(W - 40.3) / 2} y={0} width={40.3} height={16.5} />
                <rect x={(W - 18.3) / 2} y={0} width={18.3} height={5.5} />
                <path d={`M ${W / 2 - 7.3} 16.5 A 9.15 9.15 0 0 0 ${W / 2 + 7.3} 16.5`} />
                <circle cx={W / 2} cy={11} r={0.3} style={{ fill: "var(--text-3)" }} />
                <rect x={(W - 7.32) / 2} y={-1} width={7.32} height={1} style={{ fill: "var(--text-3)" }} />
              </g>
  );
}

/** Every shot as a mark: red cross off target or blocked, green ring on target, a football for a goal. */
export function ShotMarks({ dots, id = "sm" }: { dots: Shot[]; id?: string }) {
  return (
                <g pointerEvents="none">
                  <defs>
                    {/* A small football for goals. */}
                    <symbol id={`${id}-ball`} viewBox="-10.5 -10.5 21 21">
                      <clipPath id={`${id}-clip`}><circle r={9.4} /></clipPath>
                      <circle r={9.4} fill="#fff" />
                      <g clipPath={`url(#${id}-clip)`} fill="#111">
                        <path d="M0.00 -3.50 L3.33 -1.08 L2.06 2.83 L-2.06 2.83 L-3.33 -1.08 Z" />
                        <path d="M0.00 -6.50 L-2.95 -8.64 L-1.82 -12.11 L1.82 -12.11 L2.95 -8.64 Z M6.18 -2.01 L7.31 -5.47 L10.95 -5.47 L12.08 -2.01 L9.13 0.13 Z M3.82 5.26 L7.46 5.26 L8.59 8.72 L5.64 10.87 L2.69 8.72 Z M-3.82 5.26 L-2.69 8.72 L-5.64 10.87 L-8.59 8.72 L-7.46 5.26 Z M-6.18 -2.01 L-9.13 0.13 L-12.08 -2.01 L-10.95 -5.47 L-7.31 -5.47 Z" />
                      </g>
                      <path d="M0.00 -3.50 L0.00 -7.00 M3.33 -1.08 L6.66 -2.16 M2.06 2.83 L4.11 5.66 M-2.06 2.83 L-4.11 5.66 M-3.33 -1.08 L-6.66 -2.16" stroke="#111" strokeWidth={1} />
                      <circle r={9.4} fill="none" stroke="#111" strokeWidth={1.4} />
                    </symbol>
                  </defs>
                  {/* Off target or blocked: a cross. */}
                  {dots.filter((s) => s[4] > 1).map((s, i) => {
                    const x = s[1] * WID, y = s[0] * LEN, d = 0.42;
                    const dd = `M${x - d} ${y - d}L${x + d} ${y + d}M${x + d} ${y - d}L${x - d} ${y + d}`;
                    return <g key={`x${i}`}><path d={dd} stroke="#0b0b0b" strokeOpacity={0.7} strokeWidth={0.38} strokeLinecap="round" /><path d={dd} stroke={MISS} strokeWidth={0.2} strokeLinecap="round" /></g>;
                  })}
                  {/* On target, saved: a ring. */}
                  {dots.filter((s) => s[4] === 1).map((s, i) => (
                    <g key={`o${i}`}><circle cx={s[1] * WID} cy={s[0] * LEN} r={0.48} fill="none" stroke="#0b0b0b" strokeOpacity={0.7} strokeWidth={0.38} /><circle cx={s[1] * WID} cy={s[0] * LEN} r={0.48} fill="none" stroke={ON} strokeWidth={0.2} /></g>
                  ))}
                  {/* Goals: a ball. */}
                  {dots.filter((s) => s[4] === 0).map((s, i) => (
                    <use key={`g${i}`} href={`#${id}-ball`} x={s[1] * WID - 0.8} y={s[0] * LEN - 0.8} width={1.6} height={1.6} />
                  ))}
                </g>
  );
}
