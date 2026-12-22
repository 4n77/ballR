import { useState } from "react";
import { Card, Num, Segmented, SectionHeader, Skeleton } from "@/components/ui";
import { useAsync } from "@/data/hooks";
import { RankChip } from "@/features/common/NextCard";
import { ordinal } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useView } from "../view";

const snapshot = () => import("@/data/adapters/nfl/snapshot");
const DEPTHS = ["Deep 20+", "Intermediate 10-19", "Short 0-9", "Behind the line"];
const DIRS = ["Left", "Middle", "Right"];

/**
 * Where his targets go, on a field split by depth and side, with tonight's defence ranked for
 * targets it allows to his position in each zone (rank 1 allows the fewest).
 */
export function NflZonesSection() {
  const v = useView();
  const opp = v.data.opponent;
  const pos = v.data.player.position;
  const [win, setWin] = useState("all");
  const [view, setView] = useState<"him" | "def">("him");
  const z = useAsync(() => snapshot().then((m) => m.getTargetZones(v.data.player.id, opp.id, win === "all" ? null : 6)), [v.data.player.id, opp.id, win]);
  if (z.data === null || (z.data && z.data.total < 5 && win === "all")) return null;
  const cells = z.data?.cells ?? [];
  const best = cells.slice().sort((a, b) => b.share - a.share)[0];
  const n = z.data?.teams ?? 32;
  const maxShare = Math.max(0.01, ...cells.map((c) => c.share));
  return (
    <Card>
      <SectionHeader
        title="Target zones"
        sub={`His targets by depth and side of the field, and what ${opp.abbr} allows to ${pos}s there.`}
        right={<Segmented size="sm" value={win} onChange={setWin} options={[{ value: "6", label: "L6" }, { value: "all", label: "Season" }]} />}
      />
      <div className="px-4 pb-2">
        <Segmented size="sm" value={view} onChange={(x) => setView(x as "him" | "def")} options={[{ value: "him", label: "His targets" }, { value: "def", label: `${opp.abbr} defence` }]} />
      </div>
      {!z.data ? <Skeleton className="mx-4 mb-4 h-64" /> : (
        <div className="px-4 pb-3">
          <div className="mx-auto max-w-xl">
            <div className="mb-1 grid grid-cols-[72px_repeat(3,minmax(0,1fr))] gap-1 text-center text-[10px] text-ink-3">
              <span />{DIRS.map((d) => <span key={d}>{d}</span>)}
            </div>
            {DEPTHS.map((label, dp) => (
              <div key={label}>
                {dp === 3 && <div className="my-1 ml-[76px] border-t-2 border-dashed border-ink-3" title="Line of scrimmage" />}
                <div className="mb-1 grid grid-cols-[72px_repeat(3,minmax(0,1fr))] gap-1">
                  <span className="flex items-center text-[10px] leading-tight text-ink-3">{label}</span>
                  {DIRS.map((_, dir) => {
                    const c = cells[dp * 3 + dir];
                    const r30 = (c.rank * 30) / n;
                    const heat = view === "him" ? c.share / maxShare : r30 / 30;
                    return (
                      <div key={dir}
                        title={`${label}, ${DIRS[dir].toLowerCase()}: ${c.n} targets, ${Math.round(c.catch * 100)}% caught, ${c.ypt.toFixed(1)} yards a target. ${opp.abbr} allows ${c.allowed.toFixed(2)} a game to ${pos}s here, ${ordinal(c.rank)} fewest of ${n}.`}
                        className="relative flex h-16 flex-col items-center justify-center gap-1 overflow-hidden rounded-md border border-line bg-card-2">
                        <span aria-hidden className="absolute inset-0" style={{ background: view === "him" ? "var(--accent)" : r30 >= 19 ? "var(--pos)" : r30 <= 11 ? "var(--neg)" : "var(--text-3)", opacity: 0.08 + heat * (view === "him" ? 0.5 : 0.35) }} />
                        <Num className={cn("relative text-base leading-none", c.n ? "text-ink" : "text-ink-3")}>{`${Math.round(c.share * 100)}%`}</Num>
                        <span className="relative flex items-center gap-1 text-[10px] text-ink-3">
                          <Num>{`${c.n} tgt`}</Num>
                          <RankChip rank={c.rank} n={n} />
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-2">
            {best && best.n ? <>Most of his targets: <span className="text-ink">{DEPTHS[best.depth].toLowerCase()}, {DIRS[best.dir].toLowerCase()}</span>, <Num className="text-ink">{`${Math.round(best.share * 100)}%`}</Num>. {opp.abbr} allows <Num className="text-ink">{best.allowed.toFixed(2)}</Num> targets a game to {pos}s there, <span className={best.rank * 30 / n >= 19 ? "text-pos" : best.rank * 30 / n <= 11 ? "text-neg" : "text-ink"}>{ordinal(best.rank)} fewest of {n}</span>.</> : "No targets in this window."}
          </p>
          <p className="mt-1 text-[10px] text-ink-3">
            From play by play: <Num>{String(z.data.total)}</Num> targets in <Num>{String(z.data.games)}</Num> games. Depth is air yards past the line. Left and right are from the offence's side. Chips rank {opp.abbr} for targets allowed to {pos}s in each zone: #1 allows the fewest, green the most.
          </p>
        </div>
      )}
    </Card>
  );
}

/** Six numbers for his position on one web: him against other regulars, and tonight's defence against the league. */
export function NflStatWebSection() {
  const v = useView();
  const opp = v.data.opponent;
  const web = useAsync(() => snapshot().then((m) => m.getStatWeb(v.data.player.id, opp.id)), [v.data.player.id, opp.id]);
  if (web.data === null) return null;
  const axes = web.data?.axes ?? [];
  const S = 340, C = S / 2, R = 96;
  const pt = (i: number, pct: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
    const r = (Math.max(4, pct) / 100) * R;
    return [C + Math.cos(a) * r, C + Math.sin(a) * r];
  };
  const poly = (k: "playerPct" | "defPct") => axes.map((a, i) => pt(i, a[k]).join(",")).join(" ");
  return (
    <Card>
      <SectionHeader title="Stat web" sub={`Each point is a percentile. Lime: him against other regular ${v.data.player.position}s. Yellow: how much ${opp.abbr} gives up to the position (further out is softer).`} />
      {!web.data ? <Skeleton className="mx-4 mb-4 h-64" /> : (
        <div className="grid grid-cols-1 items-center gap-2 px-4 pb-4 sm:grid-cols-[320px_minmax(0,1fr)]">
          <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto w-full max-w-[320px]" role="img" aria-label="Stat web">
            {[25, 50, 75, 100].map((p) => (
              <polygon key={p} points={axes.map((_, i) => pt(i, p).join(",")).join(" ")} fill="none" stroke="var(--line-2)" strokeWidth={p === 50 ? 1.2 : 0.8} strokeDasharray={p === 50 ? "3 3" : undefined} />
            ))}
            {axes.map((a, i) => {
              const [x, y] = pt(i, 100);
              const [lx, ly] = pt(i, 116);
              return (
                <g key={a.key}>
                  <line x1={C} y1={C} x2={x} y2={y} stroke="var(--line)" />
                  <text x={lx} y={ly} textAnchor={Math.abs(lx - C) < 8 ? "middle" : lx > C ? "start" : "end"} dominantBaseline="middle" className="fill-[var(--text-2)] text-[10px]">{a.label}</text>
                </g>
              );
            })}
            <polygon points={poly("defPct")} fill="var(--yellow)" fillOpacity={0.15} stroke="var(--yellow)" strokeWidth={1.5} />
            <polygon points={poly("playerPct")} fill="var(--accent)" fillOpacity={0.22} stroke="var(--accent)" strokeWidth={2} />
          </svg>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[10px] text-ink-3 uppercase">
                <th className="py-1 text-left font-normal">A game</th>
                <th className="font-normal text-accent">Him</th>
                <th className="font-normal text-yellow">{opp.abbr} allows</th>
              </tr>
            </thead>
            <tbody>
              {axes.map((a) => (
                <tr key={a.key} className="border-t border-line">
                  <td className="py-1.5 text-ink-2">{a.label}</td>
                  <td className="text-center"><Num className="text-ink">{a.player.toFixed(1)}</Num> <Num className="text-[10px] text-ink-3">{ordinal(Math.round(a.playerPct))}</Num></td>
                  <td className="text-center"><Num className="text-ink">{a.def.toFixed(1)}</Num> <Num className={cn("text-[10px]", a.defPct >= 66 ? "text-pos" : a.defPct <= 33 ? "text-neg" : "text-ink-3")}>{ordinal(Math.round(a.defPct))}</Num></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[10px] text-ink-3 sm:col-span-2">Per game this season. Regulars: <Num>{String(web.data.pool)}</Num> {v.data.player.position}s with a steady role. Defence numbers are what they allow to the position, so a high percentile is a soft spot.</p>
        </div>
      )}
    </Card>
  );
}
