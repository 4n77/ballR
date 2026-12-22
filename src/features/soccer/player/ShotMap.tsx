import { useMemo, useState } from "react";
import { Num, PANEL, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ordinal } from "@/lib/format";
import { useAsync } from "@/data/hooks";
import { soccerShots } from "@/data/soccer/world";
import { ZONES, shotProfiles, zoneOf, type ZoneKey } from "@/data/soccer/analysis";
import type { Shot } from "@/data/soccer/types";
import { surname } from "@/features/common/StatWeb";
import { heatN } from "../SoccerDvp";
import { H, LEN, MISS, ON, PitchLines, ShotMarks, W, WID } from "../match/ShotMap";
import { useSv } from "./view";

const OUTSIDE: ZoneKey[] = ["edge", "wideL", "wideR", "long"];
/** Rank 1 allows the most shots. */
const allowWords = (rank: number, n: number) => (rank <= n / 2 ? `${ordinal(rank)} most of ${n}` : `${ordinal(n + 1 - rank)} fewest of ${n}`);

/**
 * His shots this season, drawn over where the next opponent lets opponents shoot from. Zones are
 * shaded by the opponent's league rank (green: allows lots there), so you can see whether the spots
 * he shoots from are ones they give up.
 */
export function PlayerShotMap() {
  const v = useSv();
  const league = v.next?.l ?? v.all[0]?.league ?? null;
  const shots = useAsync(() => (league == null ? Promise.resolve(null) : soccerShots(league)), [league]);
  const [only, setOnly] = useState<"all" | "target" | "goals">(v.stat.key === "goals" ? "all" : v.stat.key === "shots" ? "all" : "target");
  const [zone, setZone] = useState<ZoneKey | null>(null);
  const opp = v.nextOpp;

  const mine = useMemo(() => {
    if (!shots.data || league == null) return null;
    const games = v.all.filter((g) => g.league === league && shots.data!.shots[g.match]);
    const list: Shot[] = [];
    for (const g of games) for (const s of shots.data.shots[g.match]) if (s[6] === v.pid && s[5] !== 3) list.push(s);
    const mins = games.reduce((a, g) => a + g.min, 0);
    const zones = Object.fromEntries(ZONES.map((z) => [z.key, { n: 0, sot: 0, goals: 0 }])) as Record<ZoneKey, { n: number; sot: number; goals: number }>;
    for (const s of list) { const z = zones[zoneOf(s[0], s[1])]; z.n++; if (s[4] <= 1) z.sot++; if (s[4] === 0) z.goals++; }
    return { games: games.length, mins, list, zones };
  }, [shots.data, league, v.all, v.pid]);
  const profiles = useMemo(() => (shots.data && league != null ? shotProfiles(v.w, shots.data, league, true) : null), [v.w, shots.data, league]);
  const them = opp != null ? profiles?.get(opp) : undefined;
  const avg = useMemo(() => {
    if (!profiles?.size) return null;
    const list = [...profiles.values()];
    return Object.fromEntries(ZONES.map((z) => [z.key, list.reduce((s, p) => s + p.zones[z.key].shots, 0) / list.length])) as Record<ZoneKey, number>;
  }, [profiles]);

  const last = surname(v.player?.name);
  const oppName = opp != null ? v.asTeam(opp).abbr : null;
  if (league == null) return null;
  const total = mine?.list.length ?? 0;
  const dots = (mine?.list ?? []).filter((s) => s[0] * LEN <= H && (only === "all" || (only === "goals" ? s[4] === 0 : s[4] <= 1)) && (!zone || zoneOf(s[0], s[1]) === zone));
  const share = (k: ZoneKey) => (total ? (mine!.zones[k].n / total) * 100 : 0);
  const order = ZONES.map((z) => z.key).sort((a, b) => (mine?.zones[b].n ?? 0) - (mine?.zones[a].n ?? 0));
  const main = order[0];
  const outN = OUTSIDE.reduce((a, k) => a + (mine?.zones[k].n ?? 0), 0);
  const outSot = OUTSIDE.reduce((a, k) => a + (mine?.zones[k].sot ?? 0), 0);
  // What the opponent allows outside the box, ranked across the league.
  const outRank = (() => {
    if (!profiles || opp == null || !them) return null;
    const val = (p: { zones: Record<ZoneKey, { shots: number }> }) => OUTSIDE.reduce((a, k) => a + p.zones[k].shots, 0);
    const all = [...profiles.values()].map(val).sort((a, b) => b - a);
    const me = val(them);
    return { allowed: me, rank: all.indexOf(me) + 1, n: all.length };
  })();
  const per90 = (x: number) => (mine && mine.mins ? (x / mine.mins) * 90 : 0);

  return (
    <section className={PANEL}>
      <header className="border-b border-line px-3.5 py-2.5">
        <h2 className="text-sm text-ink">Shot map{oppName ? ` v ${oppName}` : ""}</h2>
        <p className="mt-0.5 text-[11px] text-ink-3">
          {last}'s shots in this competition{oppName ? `, over where ${oppName} let opponents shoot from. Green zones: ${oppName} allow a lot there; red: very few` : ""}.
        </p>
      </header>
      {shots.loading ? <Skeleton className="m-3.5 h-64" /> : !mine || !mine.games ? (
        <p className="px-3.5 py-6 text-sm text-ink-3">{shots.data ? "No shot maps for his games in this competition yet." : "Shot maps arrive with the next data refresh."}</p>
      ) : (
        <div className="p-3.5">
          <div className="grid grid-cols-3 gap-2">
            <Tile label="His main spot" value={total ? ZONES.find((z) => z.key === main)!.label : "No shots"} sub={total ? `${share(main).toFixed(0)}% of his shots` : ""} />
            <Tile
              label={oppName ? `${oppName} there` : "League"}
              value={them ? `${them.zones[main].shots.toFixed(1)} a game` : "-"}
              sub={them ? allowWords(them.zones[main].rank, them.zones[main].n) : ""}
              tone={them ? (them.zones[main].rank <= them.zones[main].n / 3 ? "pos" : them.zones[main].rank > (2 * them.zones[main].n) / 3 ? "neg" : undefined) : undefined}
            />
            <Tile
              label="Outside the box"
              value={`${per90(outSot).toFixed(2)} SOT /90`}
              sub={`${total ? ((outN / total) * 100).toFixed(0) : 0}% of his shots${outRank ? `. ${oppName}: ${allowWords(outRank.rank, outRank.n)}` : ""}`}
              tone={outRank ? (outRank.rank <= outRank.n / 3 ? "pos" : outRank.rank > (2 * outRank.n) / 3 ? "neg" : undefined) : undefined}
            />
          </div>

          <div className="mt-3 mb-2 flex flex-wrap items-center gap-1.5">
            {(["all", "target", "goals"] as const).map((k) => (
              <button key={k} onClick={() => setOnly(k)} className={cn("h-7 rounded-full border px-2.5 text-[11px]", only === k ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2")}>
                {{ all: "All shots", target: "On target", goals: "Goals" }[k]}
              </button>
            ))}
            <span className="ml-auto text-[10px] text-ink-3"><Num>{String(total)}</Num> shots in <Num>{String(mine.games)}</Num> games</span>
          </div>

          <svg viewBox={`-1 -1 ${W + 2} ${H + 2}`} className="block w-full rounded-md bg-card-2" role="img" aria-label={`${last} shot map`}>
            {ZONES.map((z) => {
              const r = them?.zones[z.key];
              const x0 = z.y[0] * WID, x1 = z.y[1] * WID, y0 = z.x[0] * LEN, y1 = Math.min(H, z.x[1] * LEN);
              return (
                <g key={z.key} onClick={() => setZone(zone === z.key ? null : z.key)} className="cursor-pointer" opacity={zone && zone !== z.key ? 0.35 : 1}>
                  <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={r ? heatN(r.n + 1 - r.rank, r.n).background : "transparent"} style={{ stroke: "var(--card)" }} strokeWidth={0.7} />
                  {zone === z.key && <rect x={x0 + 0.5} y={y0 + 0.5} width={x1 - x0 - 1} height={y1 - y0 - 1} fill="none" style={{ stroke: "var(--accent)" }} strokeWidth={0.5} />}
                </g>
              );
            })}
            <PitchLines strong />
            {/* His share of shots from each zone, as a small tag at the top of the zone. */}
            {ZONES.filter((z) => z.key !== "six" && (mine.zones[z.key].n > 0)).map((z) => {
              const cx = ((z.y[0] + z.y[1]) / 2) * WID, cy = z.x[0] * LEN + 2.4;
              return (
                <g key={z.key} pointerEvents="none" opacity={zone && zone !== z.key ? 0.35 : 1}>
                  <rect x={cx - 3} y={cy - 1.6} width={6} height={3.2} rx={1} style={{ fill: "var(--card)" }} opacity={0.85} />
                  <text x={cx} y={cy + 0.1} textAnchor="middle" dominantBaseline="middle" fontSize={1.8} style={{ fill: "var(--text)" }}>{share(z.key).toFixed(0)}%</text>
                </g>
              );
            })}
            <ShotMarks dots={dots} id="psm" />
          </svg>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-ink-3">
            <span className="inline-flex items-center gap-1"><svg viewBox="0 0 21 21" className="h-3.5 w-3.5"><use href="#psm-ball" x={0} y={0} width={21} height={21} /></svg>Goal</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border-[2px]" style={{ borderColor: ON }} />On target</span>
            <span className="inline-flex items-center gap-1"><span className="text-[12px] leading-none" style={{ color: MISS }}>✕</span>Off target or blocked</span>
            <span>%: share of his shots. Penalties left out.</span>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[300px] text-xs">
              <thead>
                <tr className="border-b border-line text-[10px] text-ink-3 uppercase">
                  <th className="py-1.5 text-left font-normal">Zone</th>
                  <th className="px-1 text-right font-normal">His shots</th>
                  <th className="px-1 text-right font-normal">SOT /90</th>
                  {them && <th className="pl-1 text-right font-normal text-def">{oppName} allow</th>}
                </tr>
              </thead>
              <tbody>
                {order.map((k) => {
                  const z = ZONES.find((x) => x.key === k)!;
                  const m = mine.zones[k];
                  const r = them?.zones[k];
                  const heat = r ? heatN(r.n + 1 - r.rank, r.n) : undefined;
                  return (
                    <tr key={k} onClick={() => setZone(zone === k ? null : k)} className={cn("cursor-pointer border-b border-line", zone === k ? "bg-card-2" : "hover:bg-card-2")}>
                      <td className="py-1.5 text-ink-2">{z.label}</td>
                      <td className="px-1 text-right"><Num className="text-ink">{String(m.n)}</Num> <span className="text-ink-3">· {share(k).toFixed(0)}%</span></td>
                      <td className="px-1 text-right"><Num className="text-ink">{per90(m.sot).toFixed(2)}</Num></td>
                      {them && (
                        <td className="pl-1 text-right">
                          <Num className="text-ink">{r!.shots.toFixed(1)}</Num>
                          {avg && <span className="hidden text-ink-3 sm:inline"> v <Num>{avg[k].toFixed(1)}</Num></span>}
                          {" "}<span className="rounded-[3px] px-1 text-[10px]" style={heat}>{ordinal(r!.rank)}</span>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {them && <p className="mt-1.5 text-[10px] text-ink-3">{oppName} allow: shots a game they let opponents take from there<span className="hidden sm:inline">, v the league average</span>. 1st allows the most.</p>}
          </div>
        </div>
      )}
    </section>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "pos" | "neg" }) {
  return (
    <div className="min-w-0 rounded-md border border-line bg-card-2 px-2.5 py-2">
      <p className="truncate text-[10px] text-ink-3">{label}</p>
      <p className={cn("mt-0.5 line-clamp-2 text-xs leading-tight sm:text-sm", tone === "pos" ? "text-pos" : tone === "neg" ? "text-neg" : "text-ink")}>{value}</p>
      <p className="mt-0.5 line-clamp-3 text-[10px] leading-snug text-ink-3">{sub}</p>
    </div>
  );
}
