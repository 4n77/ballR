import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Empty, GradeBadge, Num, PANEL, Segmented, Skeleton } from "@/components/ui";
import { StreakFlame } from "@/components/StreakFlame";
import { useTimeZone } from "@/store/settings";
import { tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import { D_STATS, type DStat } from "@/data/darts/model";
import { PlayerBadge, nameOf, propsFor, useDarts } from "./common";


/** Every player prop in the coming matches: fair line, chance, last-10 hits and grade, best first. */
export function DartsProps() {
  const { data: w, loading, error } = useDarts();
  const tz = useTimeZone();
  const [stat, setStat] = useState<DStat | "all">("all");
  const [side, setSide] = useState<"best" | "over" | "under">("best");
  const rows = useMemo(() => {
    if (!w) return [];
    return w.fixtures.filter((f) => f.st === "scheduled" || f.st === "live").flatMap((f) => propsFor(w, f).map((p) => {
      const s: "over" | "under" = side === "best" ? (p.grades.over.score >= p.grades.under.score ? "over" : "under") : side;
      return { p, side: s, g: p.grades[s] };
    })).filter((r) => stat === "all" || r.p.stat === stat).sort((a, b) => b.g.score - a.g.score);
  }, [w, stat, side]);

  if (error) return <Empty title="Couldn't load darts" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-10" /><Skeleton className="h-96" /></div>;
  return (
    <div className="mx-auto max-w-3xl space-y-3 px-3 pt-3 pb-6">
      <div className="px-1">
        <h1 className="text-xl text-ink">Darts props</h1>
        <p className="text-xs text-ink-3">Every player in the next week's matches. Best grade first.</p>
      </div>
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {[{ id: "all" as const, short: "All" }, ...D_STATS].map((x) => (
          <button key={x.id} onClick={() => setStat(x.id)} aria-pressed={stat === x.id}
            className={cn("inline-flex h-9 shrink-0 items-center rounded-full border px-3.5 text-sm", stat === x.id ? "border-accent bg-accent-soft text-ink" : "border-line text-ink-2")}>{x.short}</button>
        ))}
      </div>
      <Segmented value={side} onChange={(v) => setSide(v as typeof side)} options={[{ value: "best", label: "Best side" }, { value: "over", label: "Overs" }, { value: "under", label: "Unders" }]} />
      {!rows.length ? <Empty title="No props yet" body="Props show once a match is scheduled and both players have stats on record." /> : (
        <ul className={cn(PANEL, "divide-y divide-line")}>
          {rows.slice(0, 150).map(({ p, side: sd, g }) => {
            const s = D_STATS.find((x) => x.id === p.stat)!;
            const l10 = p.vals.slice(0, 10), hits = l10.filter((v) => (sd === "over" ? v > p.line : v < p.line)).length;
            const ch = sd === "over" ? p.pOver : 1 - p.pOver;
            return (
              <li key={`${p.f.id}-${p.player}-${p.stat}`}>
                <Link to={`/darts/player/${p.player}?stat=${p.stat}&match=${p.f.id}`} className="flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-card-2">
                  <PlayerBadge w={w} id={p.player} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink">{nameOf(w, p.player)}</span>
                    <span className="block truncate text-[11px] text-ink-3">v {nameOf(w, p.opp)} · {tipOff(new Date(p.f.t * 1000).toISOString(), tz)}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] whitespace-nowrap text-ink-3">
                      <span>L10 <Num className="text-ink-2">{`${hits}/${l10.length}`}</Num></span>
                      <span>chance <Num className="text-ink-2">{`${Math.round(ch * 100)}%`}</Num></span>
                      <span>proj <Num className="text-ink-2">{p.projection.toFixed(1)}</Num></span>
                    </span>
                  </span>
                  <StreakFlame n={sd === "over" ? Math.max(0, p.streak) : Math.max(0, -p.streak)} side={sd} />
                  <span className="text-right">
                    <Num className="block text-base text-ink">{String(p.line)}</Num>
                    <span className={cn("block text-[10px]", sd === "over" ? "text-pos" : "text-neg")}>{sd === "over" ? "Over" : "Under"} {s.short}</span>
                  </span>
                  <GradeBadge grade={g.grade} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <p className="px-1 text-[11px] leading-snug text-ink-3">
        Books don't post darts player props in the feed, so lines are the model's: the half-point closest to even, as a bookmaker would set them. Grades weigh the model's chance, recent form and his record at the line.
      </p>
    </div>
  );
}
