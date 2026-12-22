import { useMemo, useState } from "react";
import { Num, PANEL, Segmented, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ordinal } from "@/lib/format";
import type { NhlWorld } from "@/data/nhl/world";
import type { RawFixture } from "@/data/nhl/types";
import { ZONES, posKey, shotProfiles, zoneOf, type PosKey, type ZoneKey } from "@/data/nhl/analysis";
import { heatN } from "@/features/soccer/SoccerDvp";
import { PanelHead } from "@/features/soccer/match/parts";
import { nick, useNhlShots } from "../common";

/*
 * Half a rink, the net at the top. Rink feet: x runs from the blue line (25) to the end boards (100),
 * y across (-42.5 to 42.5). Drawn with y > 0 on the left, as the shooter faces the net.
 */
const W = 85, H = 75;
const px = (y: number) => W / 2 - y;
const py = (x: number) => 100 - x;
const GOAL = py(89);

type Box = [number, number, number, number]; // y0, y1, x0, x1
const SHAPES: Record<Exclude<ZoneKey, "long">, Box[]> = {
  crease: [[-6, 6, 80, 100]],
  slot: [[-9, 9, 69, 80], [6, 9, 80, 100], [-9, -6, 80, 100]],
  high: [[-9, 9, 54, 69]],
  circL: [[9, 22, 54, 100]],
  circR: [[-22, -9, 54, 100]],
  lowL: [[22, 42.5, 54, 100]],
  lowR: [[-42.5, -22, 54, 100]],
  point: [[-42.5, 42.5, 25, 54]],
};
const LABEL_AT: Record<Exclude<ZoneKey, "long">, [number, number]> = {
  crease: [0, 84.5], slot: [0, 74.5], high: [0, 61.5], circL: [15.5, 72], circR: [-15.5, 72], lowL: [32, 72], lowR: [-32, 72], point: [0, 39],
};
const rect = ([y0, y1, x0, x1]: Box) => ({ x: px(y1), y: py(x1), width: y1 - y0, height: x1 - x0 });
/** The rink's outline: straight sides, corners of radius 28 at the end boards. */
const OUTLINE = `M 0 ${H} L 0 28 Q 0 0 28 0 L ${W - 28} 0 Q ${W} 0 ${W} 28 L ${W} ${H} Z`;

/** Where a team shoots from, or lets opponents shoot from: zones shaded by league rank, or the goals and recent shots as dots. */
export function Rink({ w, f, dvp }: { w: NhlWorld; f?: RawFixture; dvp?: { team: number; pos: PosKey; plural: string; teams?: { id: number; label: string }[]; onTeam?: (id: number) => void } }) {
  const shots = useNhlShots();
  const [team, setTeam] = useState<"h" | "a">("a");
  const [modeSel, setMode] = useState<"against" | "for">("against");
  // On the DvP page: one team, what it allows to one position.
  const mode = dvp ? "against" : modeSel;
  const [view, setView] = useState<"zones" | "goals" | "recent">("zones");
  const [zone, setZone] = useState<ZoneKey | null>(null);
  const tid = dvp ? dvp.team : team === "h" ? f!.h : f!.a;
  const other = dvp ? null : team === "h" ? f!.a : f!.h;
  const profiles = useMemo(() => (shots.data ? shotProfiles(w, shots.data, mode === "against", false, dvp?.pos) : null), [w, shots.data, mode, dvp?.pos]);
  const opp = useMemo(() => (shots.data && !dvp ? shotProfiles(w, shots.data, mode !== "against") : null), [w, shots.data, mode, dvp]);
  const avg = useMemo(() => {
    if (!profiles?.size) return null;
    const list = [...profiles.values()];
    return Object.fromEntries(ZONES.map((z) => [z.key, list.reduce((s, p) => s + p.zones[z.key].shots, 0) / list.length])) as Record<ZoneKey, number>;
  }, [profiles]);
  const p = profiles?.get(tid);
  const o = other != null ? opp?.get(other) : undefined;
  const verb = mode === "against" ? "allow" : "take";
  const top = p ? Math.max(...ZONES.map((z) => Math.max(p.zones[z.key].shots, avg?.[z.key] ?? 0))) : 1;
  // Dots: every goal this season, or every shot on goal in the last five games.
  const recentIds = useMemo(() => new Set((w.byTeam.get(tid) ?? []).filter((g) => shots.data?.shots[g.id]).slice(0, 5).map((g) => g.id)), [w, tid, shots.data]);
  const dots = useMemo(() => {
    if (!p || !shots.data || view === "zones") return [];
    if (view === "goals") return p.shots.filter((s) => s[2] === 0 && s[0] >= 25);
    const out: typeof p.shots = [];
    for (const id of recentIds) {
      const g = w.game.get(id)!;
      const home = g.h === tid;
      for (const s of shots.data.shots[id] ?? []) {
        if (!(s[2] <= 1 && s[0] >= 25 && ((s[4] === 1) === home) !== (mode === "against"))) continue;
        if (dvp && (dvp.pos === "C" || dvp.pos === "W" || dvp.pos === "D") && posKey(w.players.get(s[3])?.pos ?? "") !== dvp.pos) continue;
        out.push(s);
      }
    }
    return out;
  }, [p, shots.data, view, recentIds, w, tid, mode, dvp]).filter((s) => !zone || zoneOf(s[0], s[1]) === zone);

  return (
    <section className={PANEL}>
      <PanelHead
        title={dvp ? `${nick(w, tid)} rink map v ${dvp.plural}` : "Rink shot map"}
        note={dvp ? `Where the ${nick(w, tid)} let ${dvp.plural} shoot from: shots on goal a game by zone, ranked against all 32 teams.` : `Where the ${nick(w, tid)} ${mode === "against" ? "let opponents shoot from" : "shoot from"}: shots on goal a game by zone, ranked against all 32 teams.`}
      />
      <div className="flex flex-wrap items-center gap-2 px-3.5 pt-3">
        {f && !dvp && <Segmented size="sm" value={team} onChange={(t) => { setTeam(t); setZone(null); }} options={[{ value: "a", label: nick(w, f.a) }, { value: "h", label: nick(w, f.h) }]} />}
        {!dvp && <Segmented size="sm" value={mode} onChange={(m) => { setMode(m); setZone(null); }} options={[{ value: "against", label: "Allowed" }, { value: "for", label: "Taken" }]} />}
        <Segmented size="sm" value={view} onChange={setView} options={[{ value: "zones", label: "Zones" }, { value: "goals", label: "Goals" }, { value: "recent", label: "Last 5" }]} />
        {dvp?.teams && dvp.onTeam && (
          <select aria-label="Team" value={dvp.team} onChange={(e) => { dvp.onTeam!(Number(e.target.value)); setZone(null); }}
            className="ml-auto h-8 rounded-[6px] border border-line-2 bg-card px-2 text-xs text-ink outline-none">
            {dvp.teams.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        )}
      </div>
      {shots.loading ? <Skeleton className="m-3.5 h-64" /> : !p ? (
        <p className="px-3.5 py-6 text-sm text-ink-3">Shot data arrives with the next refresh.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 p-3.5 md:grid-cols-[1fr_260px]">
          <div>
            {view !== "zones" && (
              <p className="mb-2 text-right text-[10px] text-ink-3">
                <Num>{String(dots.length)}</Num> {view === "goals" ? `goals in ${p.games} games` : `shots on goal in the last ${recentIds.size}`}
              </p>
            )}
            <svg viewBox={`-1 -1 ${W + 2} ${H + 2}`} className="mx-auto block w-full max-w-[460px]" role="img" aria-label="Rink shot map">
              <defs><clipPath id="rink-clip"><path d={OUTLINE} /></clipPath></defs>
              <path d={OUTLINE} style={{ fill: view === "zones" ? "var(--card-2)" : "color-mix(in srgb, #5aa9ff 7%, var(--card-2))" }} />
              <g clipPath="url(#rink-clip)">
                {view === "zones" && (Object.keys(SHAPES) as (keyof typeof SHAPES)[]).map((k) => {
                  const r = p.zones[k];
                  const dim = zone && zone !== k;
                  return (
                    <g key={k} onClick={() => setZone(zone === k ? null : k)} className="cursor-pointer" opacity={dim ? 0.35 : 1}>
                      {SHAPES[k].map((b, i) => <rect key={i} {...rect(b)} fill={heatN(r.n + 1 - r.rank, r.n).background} style={{ stroke: "var(--card)" }} strokeWidth={0.6} />)}
                      {zone === k && SHAPES[k].map((b, i) => { const q = rect(b); return <rect key={`s${i}`} x={q.x + 0.4} y={q.y + 0.4} width={q.width - 0.8} height={q.height - 0.8} fill="none" style={{ stroke: "var(--accent)" }} strokeWidth={0.5} />; })}
                    </g>
                  );
                })}
                {/* Markings: goal line, blue line, crease, faceoff circles and dots, the net */}
                <g fill="none" pointerEvents="none" strokeWidth={0.35}>
                  <line x1={0} x2={W} y1={GOAL} y2={GOAL} style={{ stroke: "#e0475b" }} strokeOpacity={0.8} />
                  <line x1={0} x2={W} y1={H - 0.6} y2={H - 0.6} style={{ stroke: "#3d7bff" }} strokeWidth={1.2} strokeOpacity={0.8} />
                  <path d={`M ${px(4)} ${GOAL} A 6 6 0 0 0 ${px(-4)} ${GOAL}`} style={{ stroke: "#e0475b", fill: "color-mix(in srgb, #5aa9ff 25%, transparent)" }} />
                  {[22, -22].map((y) => (
                    <g key={y}>
                      <circle cx={px(y)} cy={py(69)} r={15} style={{ stroke: "#e0475b" }} strokeOpacity={0.6} />
                      <circle cx={px(y)} cy={py(69)} r={0.9} style={{ fill: "#e0475b" }} />
                    </g>
                  ))}
                  {[22, -22].map((y) => <circle key={`n${y}`} cx={px(y)} cy={py(44)} r={0.9} style={{ fill: "#e0475b" }} />)}
                  <rect x={px(3)} y={GOAL - 3.3} width={6} height={3.3} rx={1} style={{ stroke: "var(--text-2)", fill: "var(--card)" }} />
                </g>
                {view === "zones" && (Object.keys(SHAPES) as (keyof typeof SHAPES)[]).map((k) => {
                  const r = p.zones[k];
                  const [ly, lx] = LABEL_AT[k];
                  const cx = px(ly), cy = py(lx);
                  const small = k === "crease";
                  return (
                    <g key={`l${k}`} pointerEvents="none" opacity={zone && zone !== k ? 0.35 : 1}>
                      <rect x={cx - (small ? 4 : 5.2)} y={cy - 3.2} width={small ? 8 : 10.4} height={6.4} rx={1.2} style={{ fill: "var(--card)" }} opacity={0.92} />
                      <text x={cx} y={cy - 0.9} textAnchor="middle" dominantBaseline="middle" fontSize={2.9} style={{ fill: "var(--text)" }}>{r.shots.toFixed(1)}</text>
                      <text x={cx} y={cy + 1.8} textAnchor="middle" dominantBaseline="middle" fontSize={1.7} style={{ fill: "var(--text-2)" }}>{ordinal(r.rank)}</text>
                    </g>
                  );
                })}
                {view !== "zones" && (
                  <g pointerEvents="none">
                    {dots.filter((s) => s[2] !== 0).map((s, i) => <circle key={i} cx={px(s[1])} cy={py(s[0])} r={0.9} style={{ fill: "var(--text-2)", fillOpacity: 0.5 }} />)}
                    {dots.filter((s) => s[2] === 0).map((s, i) => <circle key={`g${i}`} cx={px(s[1])} cy={py(s[0])} r={1.2} style={{ fill: "var(--accent)", stroke: "var(--card)" }} strokeWidth={0.3} />)}
                  </g>
                )}
              </g>
              <path d={OUTLINE} fill="none" style={{ stroke: "var(--text-3)" }} strokeWidth={0.5} />
            </svg>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-ink-3">
              {view === "zones" ? (
                <>
                  <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: heatN(1, 32).background }} />Fewest in the league</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: heatN(32, 32).background }} />Most</span>
                  <span>Number: shots on goal a game. Tap a zone.</span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-accent" />Goal</span>
                  {view === "recent" && <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: "var(--text-2)", opacity: 0.5 }} />Saved</span>}
                  <span>Shots from outside the zone left out.</span>
                </>
              )}
            </div>
          </div>
          <div>
            <div className="mb-1.5 flex items-baseline justify-between border-b border-line pb-1.5 text-xs">
              <span className="text-ink">Shots on goal a game</span>
              <span><Num className="text-ink">{p.total.shots.toFixed(1)}</Num> <span className="text-ink-3">· goals <Num>{p.total.goals.toFixed(2)}</Num> · {ordinal(p.total.rank)}/{p.total.n}</span></span>
            </div>
            <ul className="space-y-1.5">
              {ZONES.map((z) => {
                const r = p.zones[z.key];
                const ro = o?.zones[z.key];
                const heat = heatN(r.n + 1 - r.rank, r.n);
                const conv = r.shots ? r.goals / r.shots : 0;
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
                    {zone === z.key && ro && other != null && (
                      <p className="px-1.5 pt-1 pb-1 text-[11px] leading-snug text-ink-3">
                        The {nick(w, tid)} {verb} <Num className="text-ink">{r.shots.toFixed(1)}</Num> a game here, {ordinal(r.rank)} most of {r.n}, and <Num className="text-ink">{`${Math.round(conv * 100)}%`}</Num> go in.
                        {" "}The {nick(w, other)} {mode === "against" ? "take" : "allow"} <Num className="text-ink">{ro.shots.toFixed(1)}</Num> from here, {ordinal(ro.rank)} most.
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
