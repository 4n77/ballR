import { rankBand } from "@/components/ui";
import type { PlayerShots, ShotCell, ShotData } from "@/data/types";

export const pct = (c: ShotCell | undefined) => (c && c[1] ? c[0] / c[1] : null);
export const fmtPct = (p: number | null) => (p === null ? "-" : `${Math.round(p * 100)}%`);

/** Same zones as scripts/build-shots.mjs. X sideways from the hoop, Y towards half court, in feet. */
export function zoneOf(X: number, Y: number, three: boolean) {
  const a = (Math.atan2(X, Y) * 180) / Math.PI;
  const side = a < -36 ? "L" : a > 36 ? "R" : "C";
  if (three) return Y <= 9 && Math.abs(X) >= 21 ? (X < 0 ? "c3L" : "c3R") : `ab3${side}`;
  if (Math.hypot(X, Y) <= 4) return "ra";
  if (Math.abs(X) <= 8 && Y <= 13.75) return "paint";
  return `mid${side}`;
}

export interface Dot { x: number; y: number; made: boolean; three: boolean; game: number }

/** A player's shots, optionally only from his last `last` games. */
export function dotsOf(p: PlayerShots, last = Infinity): Dot[] {
  const from = p.g - last;
  const out: Dot[] = [];
  for (let i = 0; i < p.s.length; i += 4) {
    if (p.s[i + 3] < from) continue;
    out.push({ x: p.s[i] / 2, y: p.s[i + 1] / 2, made: (p.s[i + 2] & 1) === 1, three: (p.s[i + 2] & 2) === 2, game: p.s[i + 3] });
  }
  return out;
}

export function zonesOf(zones: string[], dots: Dot[]): ShotCell[] {
  const z = zones.map((): ShotCell => [0, 0]);
  for (const d of dots) {
    const c = z[zones.indexOf(zoneOf(d.x, d.y, d.three))];
    if (!c) continue;
    c[1]++;
    if (d.made) c[0]++;
  }
  return z;
}

/** League rank of a defence for one cell (lower FG% allowed = rank 1, toughest). */
export function allowedRank(data: ShotData, teamId: string, pick: (t: ShotData["teams"][string]) => ShotCell | undefined) {
  const vals = Object.entries(data.teams).map(([id, t]) => [id, pct(pick(t))] as const).filter(([, v]) => v !== null) as [string, number][];
  const mine = vals.find(([id]) => id === teamId)?.[1];
  if (mine === undefined) return null;
  return { rank: vals.filter(([, v]) => v < mine).length + 1, of: vals.length, value: mine };
}

/** Colour band for a player's FG% against the league in the same zone: 0 well below, 4 well above. */
export function diffBand(mine: number, league: number) {
  const d = (mine - league) * 100;
  return d <= -8 ? 0 : d <= -3 ? 1 : d < 3 ? 2 : d < 8 ? 3 : 4;
}

/** Zones as the chart groups them: six areas a bettor reads at a glance. */
export const GROUPS = [
  { id: "ab3", label: "Above break 3", zones: ["ab3L", "ab3C", "ab3R"] },
  { id: "mid", label: "Mid-range", zones: ["midL", "midC", "midR"] },
  { id: "paint", label: "Paint", zones: ["paint"] },
  { id: "rim", label: "At the rim", zones: ["ra"] },
  { id: "c3L", label: "Left corner 3", zones: ["c3L"] },
  { id: "c3R", label: "Right corner 3", zones: ["c3R"] },
] as const;
export type GroupId = (typeof GROUPS)[number]["id"];

/** Sum per-zone cells into the six chart groups. */
export function groupCells(zones: string[], cells: ShotCell[] | undefined): ShotCell[] {
  return GROUPS.map((g) => g.zones.reduce<ShotCell>((a, z) => {
    const c = cells?.[zones.indexOf(z)];
    return c ? [a[0] + c[0], a[1] + c[1]] : a;
  }, [0, 0]));
}

/** Tough (or cold) to soft (or hot). Solid colours that read in both themes. */
export const ZONE_COLOURS = ["#e5534b", "#ef8a48", "#f0c04c", "#b5e05a", "#48c477"];

export interface ZoneView { band: number | null; main: string; pill: string }

/* Schematic half court for zones, hoop at the bottom. Not to scale, so every label fits its zone. */
const ZW = 100, ZH = 80;
const ZONE_SHAPES: Record<GroupId, string> = {
  ab3: `M0,0 H${ZW} V${ZH} H0 Z`,
  c3L: `M0,52 H17 V${ZH} H0 Z`,
  c3R: `M83,52 H${ZW} V${ZH} H83 Z`,
  mid: `M17,${ZH} V50 A33,33 0 0 1 83,50 V${ZH} Z`,
  paint: `M34,38 H66 V${ZH} H34 Z`,
  rim: `M41,${ZH} V68 A9,9 0 0 1 59,68 V${ZH} Z`,
};
const CHIP_AT: Record<GroupId, [number, number]> = {
  ab3: [50, 9], mid: [50, 27.5], paint: [50, 48], rim: [50, 70.5], c3L: [8.5, 66.5], c3R: [91.5, 66.5],
};
const PAINT_ORDER: GroupId[] = ["ab3", "c3L", "c3R", "mid", "paint", "rim"];

export function ZoneCourt({ values }: { values: Partial<Record<GroupId, ZoneView>> }) {
  return (
    <svg viewBox={`0 0 ${ZW} ${ZH}`} className="mx-auto block w-full max-w-[560px] select-none" role="img" aria-label="Shot zones">
      {PAINT_ORDER.map((id) => {
        const v = values[id];
        return (
          <path key={id} d={ZONE_SHAPES[id]} strokeWidth={1.1} strokeLinejoin="round"
            style={{ fill: v && v.band !== null ? ZONE_COLOURS[v.band] : "var(--card-3)", stroke: "var(--bg)" }} />
        );
      })}
      {PAINT_ORDER.map((id) => {
        const v = values[id];
        if (!v) return null;
        const [cx, cy] = CHIP_AT[id];
        const narrow = id === "rim" || id === "c3L" || id === "c3R";
        const fs = v.pill.length > 5 ? 2.9 : 3.4; // long pills such as 78/116 use smaller type
        const pillW = Math.max(11.5, v.pill.length * fs * 0.66 + 3);
        const w = Math.min(narrow ? 17 : 30, Math.max(15, v.main.length * 3.5 + 3.5, pillW + 3));
        return (
          <g key={id}>
            <rect x={cx - w / 2} y={cy - 7.25} width={w} height={14.5} rx={3.2} fill="rgba(0,0,0,0.4)" />
            <text x={cx} y={cy - 0.6} textAnchor="middle" fontSize={5.4} fontWeight={800} fill="#fff">{v.main}</text>
            <rect x={cx - pillW / 2} y={cy + 0.9} width={pillW} height={5.2} rx={2.6}
              style={{ fill: v.band !== null ? ZONE_COLOURS[v.band] : "var(--card-2)" }} />
            <text x={cx} y={cy + 3.55} textAnchor="middle" dominantBaseline="central" fontSize={fs} fontWeight={800}
              style={{ fill: v.band !== null ? "#111" : "var(--text)" }}>{v.pill}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Key under a zone court: what the big number and the pill mean, and the colour scale. */
export function ZoneLegend({ main, pill, ends }: { main: string; pill: string; ends: [string, string] }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-5 min-w-6 items-center justify-center rounded-[5px] bg-card-3 px-1 text-[11px] text-ink">%</span>{main}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-5 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] text-[#111]" style={{ background: ZONE_COLOURS[3] }}>#</span>{pill}
        </span>
      </div>
      <div className="flex items-center gap-2 text-[10px] text-ink-3">
        <span>{ends[0]}</span>
        <span className="flex h-1.5 flex-1 overflow-hidden rounded-full">
          {ZONE_COLOURS.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}
        </span>
        <span>{ends[1]}</span>
      </div>
    </div>
  );
}

/* Accurate half court for the shot dots, hoop at the bottom. X sideways, Y towards half court, in feet. */
const W = 50, H = 36.5;
const HOOP = { x: 25, y: H - 5.25 };
const C3 = 5.25 + Math.sqrt(23.75 ** 2 - 22 ** 2); // corner three meets the arc, feet from the baseline

export function Court({ dots }: { dots: Dot[] }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block w-full max-w-[560px] select-none" role="img" aria-label="Shot chart">
      <rect width={W} height={H} style={{ fill: "var(--card-2)" }} />
      <g fill="none" style={{ stroke: "var(--text-3)" }} strokeWidth={0.22} strokeOpacity={0.7}>
        <rect x={17} y={H - 19} width={16} height={19} />
        <path d={`M19,${H - 19} A6,6 0 0 1 31,${H - 19}`} />
        <path d={`M21,${HOOP.y} A4,4 0 0 1 29,${HOOP.y}`} />
        <path d={`M3,${H} V${H - C3} A23.75,23.75 0 0 1 47,${H - C3} V${H}`} />
        <line x1={22} y1={H - 4} x2={28} y2={H - 4} />
        <circle cx={HOOP.x} cy={HOOP.y} r={0.75} />
      </g>
      {dots.map((d, i) => {
        const cx = HOOP.x + d.x, cy = HOOP.y - d.y;
        if (cy < 0) return null;
        return d.made
          ? <circle key={i} cx={cx} cy={cy} r={0.48} style={{ fill: "var(--pos)" }} fillOpacity={0.85} />
          : <g key={i} style={{ stroke: "var(--neg)" }} strokeWidth={0.22} strokeOpacity={0.75}>
              <line x1={cx - 0.38} y1={cy - 0.38} x2={cx + 0.38} y2={cy + 0.38} />
              <line x1={cx - 0.38} y1={cy + 0.38} x2={cx + 0.38} y2={cy - 0.38} />
            </g>;
      })}
    </svg>
  );
}

export { rankBand };
