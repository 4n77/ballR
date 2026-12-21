import { useId } from "react";
import { BAND_LABELS, bandColour, rankBand } from "@/components/ui";
import type { PlayerShots, ShotCell, ShotData } from "@/data/types";

/** Court zones, in the order the data uses. Left and right are as drawn: hoop at the top. */
export const ZONE_LABELS: Record<string, string> = {
  ra: "At the rim", paint: "Paint", midL: "Mid left", midC: "Mid centre", midR: "Mid right",
  c3L: "Left corner 3", c3R: "Right corner 3", ab3L: "Left wing 3", ab3C: "Top of the key 3", ab3R: "Right wing 3",
};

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

export interface ZoneCellView { band: number | null; main: string; sub?: string }

const HOOP = { x: 25, y: 5.25 };
const W = 50, H = 36.5;
const deg = Math.PI / 180;
const dir = (a: number, r = 100) => [HOOP.x + Math.sin(a * deg) * r, HOOP.y + Math.cos(a * deg) * r];
const poly = (pts: number[][]) => pts.map((p) => p.join(",")).join(" ");
const WEDGE = {
  L: poly([[HOOP.x, HOOP.y], dir(-36), [-100, dir(-36)[1]], [-100, -10], [HOOP.x, -10]]),
  C: poly([[HOOP.x, HOOP.y], dir(-36), dir(36)]),
  R: poly([[HOOP.x, HOOP.y], dir(36), [150, dir(36)[1]], [150, -10], [HOOP.x, -10]]),
};
const C3Y = HOOP.y + Math.sqrt(23.75 ** 2 - 22 ** 2); // where the corner three meets the arc
const ARC = `M3,0 L3,${C3Y} A23.75,23.75 0 0 0 47,${C3Y} L47,0 Z`;
const LABEL: Record<string, [number, number]> = {
  ra: [0, 2.1], paint: [0, 9.6], midL: [-14.5, 6.5], midC: [0, 17.2], midR: [14.5, 6.5],
  c3L: [-23.5, 1.85], c3R: [23.5, 1.85], ab3L: [-18.5, 21.5], ab3C: [0, 27.5], ab3R: [18.5, 21.5],
};

/**
 * Half court, hoop at the top. Zones are filled by band (5-step scale, tough red to soft green),
 * or the court shows every shot as a dot.
 */
export function Court({ zones, cells, dots }: { zones: string[]; cells?: ZoneCellView[]; dots?: Dot[] }) {
  const clip = useId().replace(/:/g, "");
  const fill = (id: string) => {
    const c = cells?.[zones.indexOf(id)];
    return c && c.band !== null ? `color-mix(in srgb, ${bandColour(c.band)} 90%, var(--card-2))` : "var(--card-2)";
  };
  const zone = (id: string, el: React.ReactElement<React.SVGProps<SVGElement>>) => (
    <g key={id} style={{ fill: fill(id), stroke: "var(--bg)" }} strokeWidth={0.55} strokeLinejoin="round">{el}</g>
  );
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full select-none" role="img" aria-label="Shot chart">
      <defs>
        <clipPath id={`in3-${clip}`}><path d={ARC} /></clipPath>
        <clipPath id={`court-${clip}`}><rect width={W} height={H} /></clipPath>
      </defs>
      <rect width={W} height={H} style={{ fill: "var(--card-2)" }} />
      {cells && (
        <g clipPath={`url(#court-${clip})`}>
          {zone("ab3L", <polygon points={WEDGE.L} />)}
          {zone("ab3C", <polygon points={WEDGE.C} />)}
          {zone("ab3R", <polygon points={WEDGE.R} />)}
          {zone("c3L", <rect x={0} y={0} width={3} height={C3Y} />)}
          {zone("c3R", <rect x={47} y={0} width={3} height={C3Y} />)}
          <g clipPath={`url(#in3-${clip})`}>
            {zone("midL", <polygon points={WEDGE.L} />)}
            {zone("midC", <polygon points={WEDGE.C} />)}
            {zone("midR", <polygon points={WEDGE.R} />)}
          </g>
          {zone("paint", <rect x={17} y={0} width={16} height={19} />)}
          {zone("ra", <circle cx={HOOP.x} cy={HOOP.y} r={4} />)}
        </g>
      )}

      {/* Court lines */}
      <g fill="none" style={{ stroke: cells ? "var(--bg)" : "var(--text-3)" }} strokeWidth={cells ? 0.35 : 0.22} strokeOpacity={cells ? 0.85 : 0.7}>
        <rect x={0.11} y={0.11} width={W - 0.22} height={H} />
        <rect x={17} y={0} width={16} height={19} />
        <path d={`M19,19 A6,6 0 0 0 31,19`} />
        <path d={`M21,${HOOP.y} A4,4 0 0 0 29,${HOOP.y}`} />
        <path d={`M3,0 L3,${C3Y} A23.75,23.75 0 0 0 47,${C3Y} L47,0`} />
        <line x1={22} y1={4} x2={28} y2={4} />
        <circle cx={HOOP.x} cy={HOOP.y} r={0.75} />
      </g>

      {dots?.map((d, i) => {
        const cx = HOOP.x + d.x, cy = HOOP.y + d.y;
        if (cy > H) return null;
        return d.made
          ? <circle key={i} cx={cx} cy={cy} r={0.48} style={{ fill: "var(--pos)" }} fillOpacity={0.85} />
          : <g key={i} style={{ stroke: "var(--neg)" }} strokeWidth={0.22} strokeOpacity={0.75}>
              <line x1={cx - 0.38} y1={cy - 0.38} x2={cx + 0.38} y2={cy + 0.38} />
              <line x1={cx - 0.38} y1={cy + 0.38} x2={cx + 0.38} y2={cy - 0.38} />
            </g>;
      })}

      {cells && zones.map((id, i) => {
        const at = LABEL[id];
        const c = cells[i];
        if (!at || !c) return null;
        const x = HOOP.x + at[0], y = HOOP.y + at[1];
        // Bold white figures with a dark outline, readable on every zone colour in both themes.
        const ink = { fill: "#fff", stroke: "rgba(0,0,0,0.55)", paintOrder: "stroke" as const, fontWeight: 800 };
        if (id.startsWith("c3")) {
          // Corners are a 3 ft strip: one line, turned to run along it.
          return (
            <text key={id} x={x} y={y} transform={`rotate(-90 ${x} ${y})`} textAnchor="middle" dominantBaseline="central" fontSize={1.55} strokeWidth={0.35} strokeLinejoin="round" style={ink}>
              {c.sub ? `${c.main} · ${c.sub}` : c.main}
            </text>
          );
        }
        return (
          <g key={id} textAnchor="middle" strokeLinejoin="round" style={ink}>
            <text x={x} y={y} fontSize={id === "ra" ? 2 : 2.4} strokeWidth={0.45}>{c.main}</text>
            {c.sub && <text x={x} y={y + (id === "ra" ? 1.6 : 2)} fontSize={id === "ra" ? 1.25 : 1.5} strokeWidth={0.35} fillOpacity={0.9}>{c.sub}</text>}
          </g>
        );
      })}
    </svg>
  );
}

/** Five-step legend under a court. */
export function BandLegend({ labels }: { labels?: string[] }) {
  const l = labels ?? BAND_LABELS;
  return (
    <div className="flex items-center gap-1 text-[10px] text-ink-3">
      {l.map((t, i) => (
        <span key={t} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
          <span className="h-1.5 w-full rounded-full" style={{ background: bandColour(i), opacity: 0.8 }} />
          <span className="truncate">{t}</span>
        </span>
      ))}
    </div>
  );
}

export { rankBand };
