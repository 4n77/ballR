import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, Num, Segmented, SectionHeader, Skeleton } from "@/components/ui";
import { PlayerFace } from "@/components/media";
import { useAsync } from "@/data/hooks";
import type { UsageRow } from "@/data/adapters/nfl/snapshot";
import { cn } from "@/lib/cn";
import { playerHref } from "@/lib/links";
import { useView } from "../view";

type Key = Exclude<keyof UsageRow, "id">;
type Pos = "All" | "WR" | "RB" | "TE";
const WINDOWS = [{ value: "3", label: "L3" }, { value: "6", label: "L6" }, { value: "all", label: "Season" }];
/** What matters most for each group, and the table sorts by it to start. */
const DEFAULT_SORT: Record<Pos, Key> = { All: "oppShare", WR: "tgtShare", TE: "tgtShare", RB: "carShare" };

interface Col { key: Key; label: string; title: string; share?: boolean; cell?: (r: UsageRow) => string }
const per = (k: "tgt" | "car" | "recyd" | "ryd") => (r: UsageRow) => (r[k] / r.gp).toFixed(1);
const COLS: Record<Pos, Col[]> = {
  All: [
    { key: "oppShare", label: "Touch share", title: "Targets plus carries, over the team's", share: true },
    { key: "tgtShare", label: "Tgt share", title: "Targets over the team's", share: true },
    { key: "carShare", label: "Car share", title: "Carries over the team's", share: true },
    { key: "rzShare", label: "Red zone", title: "Share of the team's targets and carries inside the 20", share: true },
    { key: "snap", label: "Snap %", title: "Offensive snaps in games he played", cell: (r) => `${Math.round(r.snap)}%` },
    { key: "td", label: "TD", title: "Rushing and receiving touchdowns", cell: (r) => String(r.td) },
  ],
  WR: [
    { key: "tgtShare", label: "Tgt share", title: "Targets over the team's", share: true },
    { key: "tgt", label: "Tgt/g", title: "Targets a game", cell: per("tgt") },
    { key: "firstShare", label: "1st read", title: "Share of the team's first-read throws (charted plays)", share: true },
    { key: "airShare", label: "Air yds", title: "Share of the team's air yards", share: true },
    { key: "rzTgt", label: "RZ tgt", title: "Targets inside the 20", cell: (r) => String(r.rzTgt) },
    { key: "ezTgt", label: "EZ tgt", title: "Targets thrown into the end zone", cell: (r) => String(r.ezTgt) },
    { key: "recyd", label: "Yds/g", title: "Receiving yards a game", cell: per("recyd") },
    { key: "snap", label: "Snap %", title: "Offensive snaps in games he played", cell: (r) => `${Math.round(r.snap)}%` },
    { key: "td", label: "TD", title: "Touchdowns", cell: (r) => String(r.td) },
  ],
  TE: [],
  RB: [
    { key: "carShare", label: "Car share", title: "Carries over the team's", share: true },
    { key: "car", label: "Car/g", title: "Carries a game", cell: per("car") },
    { key: "rzCar", label: "RZ car", title: "Carries inside the 20", cell: (r) => String(r.rzCar) },
    { key: "ryd", label: "Rush/g", title: "Rushing yards a game", cell: per("ryd") },
    { key: "tgtShare", label: "Tgt share", title: "Targets over the team's", share: true },
    { key: "tgt", label: "Tgt/g", title: "Targets a game", cell: per("tgt") },
    { key: "snap", label: "Snap %", title: "Offensive snaps in games he played", cell: (r) => `${Math.round(r.snap)}%` },
    { key: "td", label: "TD", title: "Touchdowns", cell: (r) => String(r.td) },
  ],
};
COLS.TE = COLS.WR;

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

/** Who gets the ball on his team, sorted by what matters for the position on screen. */
export function NflUsageSection() {
  const v = useView();
  const team = v.data.team;
  const myPos = v.data.player.position;
  const [win, setWin] = useState("all");
  const [pos, setPosRaw] = useState<Pos>(myPos === "WR" || myPos === "TE" || myPos === "RB" ? myPos : "All");
  const [sort, setSort] = useState<Key>(DEFAULT_SORT[pos]);
  const setPos = (p: Pos) => { setPosRaw(p); setSort(DEFAULT_SORT[p]); };
  const usage = useAsync(() => import("@/data/adapters/nfl/snapshot").then((m) => m.getTeamUsage(team.id, win === "all" ? null : Number(win))), [team.id, win]);
  const cols = COLS[pos].filter((c) => c.key !== "firstShare" || usage.data?.charted);
  const rows = useMemo(() => {
    // Quarterbacks are left out: this is about who the ball goes to.
    const list = (usage.data?.rows ?? []).filter((r) => {
      const p = v.players[r.id]?.position;
      return pos === "All" ? p !== "QB" : p === pos || (pos === "RB" && p === "FB");
    });
    return list.sort((a, b) => (b[sort] as number) - (a[sort] as number) || b.tgt + b.car - a.tgt - a.car);
  }, [usage.data, pos, sort, v.players]);
  const top = (k: Key) => Math.max(0, ...rows.map((r) => r[k] as number));
  return (
    <Card>
      <SectionHeader title={`${team.abbr}: who gets the ball`} right={<Segmented size="sm" value={win} onChange={setWin} options={WINDOWS} />} />
      <div className="px-4 pb-2">
        <Segmented size="sm" value={pos} onChange={(p) => setPos(p as Pos)} options={(["All", "WR", "RB", "TE"] as Pos[]).map((p) => ({ value: p, label: p }))} />
      </div>
      {!usage.data ? <Skeleton className="mx-4 mb-4 h-40" /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-xs">
            <thead>
              <tr className="border-y border-line text-[10px] text-ink-3 uppercase">
                <th className="py-2 pl-4 text-left font-normal">Player</th>
                <th className="px-1.5 font-normal">GP</th>
                {cols.map((c) => (
                  <th key={c.key} className="px-1.5 font-normal" title={c.title}>
                    <button onClick={() => setSort(c.key)} className={cn("w-full text-center whitespace-nowrap", sort === c.key ? "text-accent" : "hover:text-ink")}>{c.label}{sort === c.key ? " ↓" : ""}</button>
                  </th>
                ))}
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
                    {cols.map((c) => c.share
                      ? <ShareCell key={c.key} v={r[c.key] as number} top={top(c.key)} />
                      : <td key={c.key} className={cn("px-1.5 text-center", sort === c.key ? "text-ink" : "text-ink-2")}><Num>{c.cell!(r)}</Num></td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="px-4 py-2.5 text-[10px] text-ink-3">
        Shares count only the games he played. Red zone is inside the opponent's 20. 1st read is from charted plays: the throw went to his first read, or was a designed throw such as a screen. {usage.data ? <>Covers <Num>{String(usage.data.games)}</Num> games, <Num>{String(usage.data.tgt)}</Num> targets and <Num>{String(usage.data.car)}</Num> carries.</> : null}
      </p>
    </Card>
  );
}
