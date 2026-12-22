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

/**
 * His targets by kind of pass (passes, for a quarterback), next to the league's share for his position,
 * and how much of each kind tonight's defence allows to the position a game.
 */
export function NflPassTypesSection() {
  const v = useView();
  const opp = v.data.opponent;
  const pos = v.data.player.position;
  const qb = pos === "QB";
  const [win, setWin] = useState("all");
  const [sort, setSort] = useState<"share" | "edge">("share");
  const d = useAsync(() => snapshot().then((m) => m.getPassTypes(v.data.player.id, opp.id, win === "all" ? null : 6)), [v.data.player.id, opp.id, win]);
  if (d.data === null) return null;
  const n = d.data?.teams ?? 32;
  const rows = (d.data?.rows ?? []).slice().sort((a, b) => (sort === "share" ? b.share - a.share : (b.share - b.lgShare) - (a.share - a.lgShare)));
  const top = Math.max(0.05, ...rows.map((r) => Math.max(r.share, r.lgShare)));
  const noun = qb ? "passes" : "targets";
  return (
    <Card>
      <SectionHeader
        title={qb ? "Pass types" : "Target types"}
        sub={`His ${noun} by kind of throw against the league for ${pos}s, and what ${opp.abbr} gives up of each.`}
        right={<Segmented size="sm" value={win} onChange={setWin} options={[{ value: "6", label: "L6" }, { value: "all", label: "Season" }]} />}
      />
      <div className="flex items-center gap-2 px-4 pb-2">
        <Segmented size="sm" value={sort} onChange={(x) => setSort(x as "share" | "edge")} options={[{ value: "share", label: "Most used" }, { value: "edge", label: "Above league" }]} />
        <span className="ml-auto flex items-center gap-3 text-[10px] text-ink-3">
          <span className="flex items-center gap-1"><span className="h-2 w-3 rounded-sm bg-accent" />Him</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-0.5 bg-ink-2" />League</span>
        </span>
      </div>
      {!d.data ? <Skeleton className="mx-4 mb-4 h-64" /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[500px] text-xs">
            <thead>
              <tr className="text-[10px] text-ink-3 uppercase">
                <th className="py-1.5 pl-4 text-left font-normal">Kind</th>
                <th className="px-2 text-left font-normal">Share of his {noun}</th>
                <th className="px-2 text-right font-normal">{qb ? "Comp" : "Catch"}</th>
                <th className="px-2 text-right font-normal">Yds/{qb ? "att" : "tgt"}</th>
                <th className="py-1.5 pr-4 pl-2 text-right font-normal">{opp.abbr} allows a game</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const edge = r.share - r.lgShare;
                const vs = r.lgAllowed ? r.allowed / r.lgAllowed - 1 : 0;
                return (
                  <tr key={r.key} className="border-t border-line">
                    <td className="py-2 pl-4 whitespace-nowrap text-ink-2">{r.label}</td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-2">
                        <span className="relative h-3 w-20 shrink-0 rounded-sm bg-card-3 sm:w-32">
                          <span className="absolute inset-y-0 left-0 rounded-sm bg-accent/80" style={{ width: `${(r.share / top) * 100}%` }} />
                          <span className="absolute -inset-y-0.5 w-0.5 bg-ink-2" style={{ left: `${(r.lgShare / top) * 100}%` }} title={`League: ${Math.round(r.lgShare * 100)}%`} />
                        </span>
                        <Num className="w-9 text-ink">{`${Math.round(r.share * 100)}%`}</Num>
                        <Num className={cn("text-[10px]", Math.abs(edge) < 0.02 ? "text-ink-3" : edge > 0 ? "text-pos" : "text-neg")}>{`${edge > 0 ? "+" : ""}${Math.round(edge * 100)}`}</Num>
                        <span className="text-[10px] text-ink-3">({r.n})</span>
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right"><Num className="text-ink-2">{r.n ? `${Math.round(r.catch * 100)}%` : "-"}</Num></td>
                    <td className="px-2 py-2 text-right"><Num className="text-ink-2">{r.n ? r.ypt.toFixed(1) : "-"}</Num></td>
                    <td className="py-2 pr-4 pl-2">
                      <div className="flex items-center justify-end gap-2">
                        <Num className="text-ink">{r.allowed.toFixed(1)}</Num>
                        <Num className={cn("w-9 text-right text-[10px]", Math.abs(vs) < 0.05 ? "text-ink-3" : vs > 0 ? "text-pos" : "text-neg")}>{`${vs > 0 ? "+" : ""}${Math.round(vs * 100)}%`}</Num>
                        <RankChip rank={r.rank} n={n} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="px-4 pt-1 pb-3 text-[10px] leading-snug text-ink-3">
            {d.data.total} {noun} in {d.data.games} games, {d.data.charted} charted. Play action, screens, RPO, motion, blitz, QB on the move and contested come from FTN charting; the rest from play-by-play.
            Defence: {pos === "QB" ? "all" : `${pos}`} {noun} of that kind a game; #1 of {n} allows the fewest.
          </p>
        </div>
      )}
    </Card>
  );
}
