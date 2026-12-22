import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, Num, Segmented, SectionHeader, Skeleton } from "@/components/ui";
import { PlayerFace } from "@/components/media";
import { useAsync } from "@/data/hooks";
import type { UsageRow } from "@/data/adapters/nfl/snapshot";
import { cn } from "@/lib/cn";
import { playerHref } from "@/lib/links";
import { useView } from "../view";

type Sort = "tgtShare" | "carShare" | "snap" | "td";
const WINDOWS = [{ value: "3", label: "L3" }, { value: "6", label: "L6" }, { value: "all", label: "Season" }];

/** A bar behind the share, so the big roles stand out at a glance. */
function ShareCell({ v, top }: { v: number; top: number }) {
  return (
    <td className="px-1.5 py-1">
      <span className="relative block h-6 min-w-16 overflow-hidden rounded-[4px] bg-card-2">
        <span className="absolute inset-y-0 left-0 bg-pos/40" style={{ width: `${top ? (v / top) * 100 : 0}%` }} />
        <Num className="relative flex h-full items-center justify-center text-[11px] text-ink">{`${(v * 100).toFixed(1)}%`}</Num>
      </span>
    </td>
  );
}

/** Who gets the ball on his team: target share, carry share and snaps, over a window of games. */
export function NflUsageSection() {
  const v = useView();
  const team = v.data.team;
  const [win, setWin] = useState("all");
  const [pos, setPos] = useState("All");
  const [sort, setSort] = useState<Sort>("tgtShare");
  const usage = useAsync(() => import("@/data/adapters/nfl/snapshot").then((m) => m.getTeamUsage(team.id, win === "all" ? null : Number(win))), [team.id, win]);
  const rows = useMemo(() => {
    const list = (usage.data?.rows ?? []).filter((r) => pos === "All" || v.players[r.id]?.position === pos);
    return list.sort((a, b) => b[sort] - a[sort]);
  }, [usage.data, pos, sort, v.players]);
  const top = (k: keyof UsageRow) => Math.max(0, ...rows.map((r) => r[k] as number));
  const head = (k: Sort, label: string) => (
    <th className="px-1.5 font-normal">
      <button onClick={() => setSort(k)} className={cn("w-full text-center", sort === k ? "text-accent" : "hover:text-ink")}>{label}{sort === k ? " ↓" : ""}</button>
    </th>
  );
  return (
    <Card>
      <SectionHeader title={`${team.abbr} usage`} right={<Segmented size="sm" value={win} onChange={setWin} options={WINDOWS} />} />
      <div className="px-4 pb-2">
        <Segmented size="sm" value={pos} onChange={setPos} options={["All", "WR", "RB", "TE", "QB"].map((p) => ({ value: p, label: p }))} />
      </div>
      {!usage.data ? <Skeleton className="mx-4 mb-4 h-40" /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="border-y border-line text-[10px] text-ink-3">
                <th className="py-2 pl-4 text-left font-normal">Player</th>
                <th className="px-1.5 font-normal">GP</th>
                <th className="px-1.5 font-normal">TGT/G</th>
                {head("tgtShare", "TGT SHARE")}
                <th className="px-1.5 font-normal">REC YD/G</th>
                <th className="px-1.5 font-normal">CAR/G</th>
                {head("carShare", "CAR SHARE")}
                {head("snap", "SNAP %")}
                {head("td", "TD")}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const p = v.players[r.id];
                const me = r.id === v.data.player.id;
                return (
                  <tr key={r.id} className={cn("border-b border-line last:border-b-0", me && "bg-accent-soft")}>
                    <td className="py-1 pl-4">
                      {p ? (
                        <Link to={playerHref("nfl", p)} className={cn("flex items-center gap-2 hover:underline", me ? "text-accent" : "text-ink")}>
                          <PlayerFace player={p} team={team} size={22} badge={false} /><span className="max-w-32 truncate">{p.name}</span><span className="text-[9px] text-ink-3">{p.position}</span>
                        </Link>
                      ) : r.id}
                    </td>
                    <td className="px-1.5 text-center text-ink-2"><Num>{String(r.gp)}</Num></td>
                    <td className="px-1.5 text-center text-ink-2"><Num>{(r.tgt / r.gp).toFixed(1)}</Num></td>
                    <ShareCell v={r.tgtShare} top={top("tgtShare")} />
                    <td className="px-1.5 text-center text-ink-2"><Num>{(r.recyd / r.gp).toFixed(1)}</Num></td>
                    <td className="px-1.5 text-center text-ink-2"><Num>{(r.car / r.gp).toFixed(1)}</Num></td>
                    <ShareCell v={r.carShare} top={top("carShare")} />
                    <td className="px-1.5 text-center text-ink-2"><Num>{`${Math.round(r.snap)}%`}</Num></td>
                    <td className="px-1.5 text-center text-ink"><Num>{String(r.td)}</Num></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="px-4 py-2.5 text-[10px] text-ink-3">
        Share is his targets (or carries) over the team's in the games he played. Games covered: {usage.data ? <><Num>{String(usage.data.games)}</Num> games, <Num>{String(usage.data.tgt)}</Num> targets, <Num>{String(usage.data.car)}</Num> carries</> : "-"}. Snap % is offensive snaps in games he played.
      </p>
    </Card>
  );
}
