import { useMemo, useState } from "react";
import { Num, PANEL, Segmented, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ordinal } from "@/lib/format";
import { useAsync } from "@/data/hooks";
import { soccerShots, type SoccerWorld } from "@/data/soccer/world";
import { ZONES, shotProfiles, type ZoneKey } from "@/data/soccer/analysis";
import type { RawFixture } from "@/data/soccer/types";
import { heatN } from "../SoccerDvp";
import { clubName } from "../common";
import { PanelHead } from "./parts";

const W = 68;   // pitch width, metres
const H = 36;   // depth shown from the goal line, metres
const LEN = 1.05; // x is a percent of a 105 m pitch
const WID = 0.68;

/**
 * Where a side shoots from, or where it lets opponents shoot from, on a half pitch: zones shaded
 * by where they rank in the league, and every shot as a dot. Goals are filled.
 */
export function ShotMap({ w, f }: { w: SoccerWorld; f: RawFixture }) {
  const shots = useAsync(() => soccerShots(), []);
  const [team, setTeam] = useState<"h" | "a">("a");
  const [mode, setMode] = useState<"against" | "for">("against");
  const [zone, setZone] = useState<ZoneKey | null>(null);
  const tid = team === "h" ? f.h : f.a;
  const other = team === "h" ? f.a : f.h;
  const profiles = useMemo(() => (shots.data ? shotProfiles(w, shots.data, f.l, mode === "against") : null), [w, shots.data, f.l, mode]);
  const opp = useMemo(() => (shots.data ? shotProfiles(w, shots.data, f.l, mode !== "against") : null), [w, shots.data, f.l, mode]);
  const p = profiles?.get(tid);
  const o = opp?.get(other);
  const name = (id: number) => clubName(w.teams.get(id)?.name ?? "");
  const verb = mode === "against" ? "allows" : "takes";

  return (
    <section className={PANEL}>
      <PanelHead
        title="Shot map"
        note={`Where ${name(tid)} ${mode === "against" ? "let opponents shoot from" : "shoot from"}, per game in this competition. Shading ranks every zone in the league: greener is more shots.`}
      />
      <div className="flex flex-wrap items-center gap-2 px-3.5 pt-3">
        <Segmented size="sm" value={team} onChange={(t) => { setTeam(t); setZone(null); }} options={[{ value: "h", label: name(f.h) }, { value: "a", label: name(f.a) }]} />
        <Segmented size="sm" value={mode} onChange={(m) => { setMode(m); setZone(null); }} options={[{ value: "against", label: "Allowed" }, { value: "for", label: "Taken" }]} />
      </div>
      {shots.loading ? <Skeleton className="m-3.5 h-64" /> : !p ? (
        <p className="px-3.5 py-6 text-sm text-ink-3">{shots.data ? "Not enough games with shot data in this competition yet." : "Shot maps arrive with the next data refresh."}</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 p-3.5 md:grid-cols-[1fr_240px]">
          <div>
            <svg viewBox={`-1 -1 ${W + 2} ${H + 2}`} className="block w-full rounded-md" style={{ background: "color-mix(in srgb, var(--pos) 6%, var(--card-2))" }} role="img" aria-label="Shot map">
              {ZONES.map((z) => {
                const r = p.zones[z.key];
                const x0 = z.y[0] * WID, x1 = z.y[1] * WID, y0 = z.x[0] * LEN, y1 = Math.min(H, z.x[1] * LEN);
                return (
                  <g key={z.key} onClick={() => setZone(zone === z.key ? null : z.key)} className="cursor-pointer">
                    <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} style={{ stroke: zone === z.key ? "var(--accent)" : "transparent" }} strokeWidth={0.4} fill={heatN(r.n + 1 - r.rank, r.n).background} />
                    <text x={(x0 + x1) / 2} y={(y0 + y1) / 2 - (z.key === "six" ? 0 : 0.6)} textAnchor="middle" dominantBaseline="middle" fontSize={z.key === "six" ? 1.7 : 2.4} style={{ fill: "var(--text)" }}>{r.shots.toFixed(1)}</text>
                    {z.key !== "six" && <text x={(x0 + x1) / 2} y={(y0 + y1) / 2 + 2} textAnchor="middle" dominantBaseline="middle" fontSize={1.5} style={{ fill: "var(--text-2)" }}>{ordinal(r.rank)}</text>}
                  </g>
                );
              })}
              {/* Pitch lines */}
              <g fill="none" style={{ stroke: "var(--text-3)" }} strokeWidth={0.25} pointerEvents="none">
                <rect x={0} y={0} width={W} height={H + 1} />
                <rect x={(W - 40.3) / 2} y={0} width={40.3} height={16.5} />
                <rect x={(W - 18.3) / 2} y={0} width={18.3} height={5.5} />
                <path d={`M ${W / 2 - 7.3} 16.5 A 9.15 9.15 0 0 0 ${W / 2 + 7.3} 16.5`} />
                <circle cx={W / 2} cy={11} r={0.3} style={{ fill: "var(--text-3)" }} />
                <rect x={(W - 7.32) / 2} y={-1} width={7.32} height={1} style={{ fill: "var(--text-3)" }} />
              </g>
              {/* Every shot */}
              <g pointerEvents="none">
                {p.shots.filter((s) => s[0] * LEN <= H).map((s, i) => (
                  <circle key={i} cx={s[1] * WID} cy={s[0] * LEN} r={0.25 + Math.sqrt(s[2] / 100) * 1.1}
                    style={s[4] === 0 ? { fill: "var(--accent)" } : { fill: "none", stroke: "var(--text)", strokeOpacity: 0.35 }} strokeWidth={0.12} />
                ))}
              </g>
            </svg>
            <p className="mt-1.5 text-[10px] text-ink-3">Number: shots a game. Under it: league rank, 1st is most. Dot size is xG; filled dots are goals. Penalties left out.</p>
          </div>
          <ul className="space-y-1">
            <li className="flex items-baseline justify-between border-b border-line pb-1.5 text-xs">
              <span className="text-ink">All shots</span>
              <span><Num className="text-ink">{p.total.shots.toFixed(1)}</Num> <span className="text-ink-3">· xG <Num>{p.total.xg.toFixed(2)}</Num> · {ordinal(p.total.rank)}/{p.total.n}</span></span>
            </li>
            {ZONES.map((z) => {
              const r = p.zones[z.key];
              const ro = o?.zones[z.key];
              return (
                <li key={z.key}>
                  <button onClick={() => setZone(zone === z.key ? null : z.key)} className={cn("flex w-full items-baseline justify-between gap-2 rounded-[4px] px-1 py-0.5 text-left text-xs", zone === z.key && "bg-card-2")}>
                    <span className="truncate text-ink-2">{z.label}</span>
                    <span className="shrink-0"><Num className="text-ink">{r.shots.toFixed(1)}</Num> <span className="text-[10px] text-ink-3">{ordinal(r.rank)}</span></span>
                  </button>
                  {zone === z.key && ro && (
                    <p className="px-1 pb-1 text-[11px] leading-snug text-ink-3">
                      {name(tid)} {verb} <Num className="text-ink">{r.shots.toFixed(1)}</Num> a game here (xG <Num>{r.xg.toFixed(2)}</Num>), {ordinal(r.rank)} most of {r.n}.
                      {" "}{name(other)} {mode === "against" ? "take" : "allow"} <Num className="text-ink">{ro.shots.toFixed(1)}</Num> from here, {ordinal(ro.rank)} most.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
