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
