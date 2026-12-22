import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Trophy } from "lucide-react";
import { Empty, Num, PANEL, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { cn } from "@/lib/cn";
import { flag, goingClass, settled, type Race, type Runner } from "@/data/racing/data";
import { ccRank, offTime, today, useRacing } from "./RacingHome";
import { Cloth, Silk } from "./parts";

const dayFmt = (d: string) => new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
const PLACE = ["bg-accent text-accent-ink", "bg-pos-soft text-pos", "bg-yellow-soft text-yellow"];
const finalPrice = (r: Runner) => r.sp ?? r.odds;

/** Results by day for the last week: the first three home in each race, and how the favourites went. */
export function RacingResults() {
  const { data: w, error } = useRacing();
  const tz = useTimeZone();
  const days = useMemo(() => [...new Set((w?.races ?? []).filter(settled).map((r) => w!.meeting.get(r.meeting)?.date).filter((d): d is string => !!d))].sort().reverse(), [w]);
  const [day, setDay] = useState<string | null>(null);
  if (error) return <Empty title="Couldn't load racing" body={error.message} />;
  if (!w) return <div className="space-y-3 p-4"><Skeleton className="h-24" /><Skeleton className="h-96" /></div>;
  const d = day ?? days[0];
  const meetings = w.meetings.filter((m) => m.date === d).sort((a, b) => ccRank(a.track.cc) - ccRank(b.track.cc) || a.track.name.localeCompare(b.track.name));
  const races = meetings.flatMap((m) => m.races.map((id) => w.race.get(id))).filter((r): r is Race => !!r && settled(r));
  // Favourite: the shortest final price in the race.
  const favOf = (r: Race) => r.runners.filter((x) => finalPrice(x)).sort((a, b) => finalPrice(a)! - finalPrice(b)!)[0];
  const favWins = races.filter((r) => favOf(r)?.pos === 1).length;
  const bigWin = races.map((r) => r.runners.find((x) => x.pos === 1)).filter((x): x is Runner => !!x && !!finalPrice(x)).sort((a, b) => finalPrice(b)! - finalPrice(a)!)[0];

  return (
    <div className="space-y-4 px-4 pt-4">
      <h1 className="text-2xl text-ink">Results</h1>
      {days.length === 0 ? <Empty title="No results yet" body="Results show here once races are run." /> : (
        <>
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
            {days.map((x) => (
              <button key={x} onClick={() => setDay(x)} className={cn("h-9 shrink-0 rounded-lg border px-3 text-xs", x === d ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2")}>
                {x === today() ? "Today" : dayFmt(x)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className={cn(PANEL, "px-3 py-2.5")}><Num className="block text-xl leading-none text-ink">{String(races.length)}</Num><span className="mt-1 block text-[10px] text-ink-3 uppercase">Races run</span></div>
            <div className={cn(PANEL, "px-3 py-2.5")}><Num className="block text-xl leading-none text-accent">{races.length ? `${Math.round((favWins / races.length) * 100)}%` : "-"}</Num><span className="mt-1 block text-[10px] text-ink-3 uppercase">Favourites won</span></div>
            <div className={cn(PANEL, "min-w-0 px-3 py-2.5")}><Num className="block text-xl leading-none text-yellow">{bigWin ? finalPrice(bigWin)!.toFixed(1) : "-"}</Num><span className="mt-1 block text-[10px] text-ink-3 uppercase">Top price won</span>{bigWin && <span className="block truncate text-[10px] text-ink-2">{bigWin.name}</span>}</div>
          </div>
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
            {meetings.map((m) => {
              const rs = m.races.map((id) => w.race.get(id)).filter((r): r is Race => !!r && settled(r)).sort((a, b) => a.t - b.t);
              if (!rs.length) return null;
              return (
                <section key={m.id} className={cn(PANEL, "overflow-hidden")}>
                  <header className="flex items-center gap-2.5 border-b border-line px-3.5 py-2.5">
                    <span className="text-xl">{flag(m.track.cc)}</span>
                    <span className="min-w-0 flex-1 truncate text-sm text-ink">{m.track.name}</span>
                    {m.going && <span className={cn("max-w-36 shrink-0 truncate rounded-[4px] px-1.5 py-px text-[10px]", goingClass(m.going))}>{m.going}</span>}
                  </header>
                  <ul className="divide-y divide-line">
                    {rs.map((r) => {
                      const top = r.runners.filter((x) => x.pos != null && x.pos <= 3).sort((a, b) => a.pos! - b.pos!);
                      const fav = favOf(r);
                      return (
                        <li key={r.id}>
                          <Link to={`/racing/race/${r.id}`} className="block px-3.5 py-2.5 hover:bg-card-2">
                            <div className="flex items-center justify-between gap-2 text-[10px] text-ink-3">
                              <span className="min-w-0 truncate"><Num className="text-ink-2">{offTime(r.t, tz)}</Num> · {r.dist} · {r.runners.length} ran</span>
                              {fav && <span className={cn("shrink-0 rounded-[4px] px-1.5 py-px", fav.pos === 1 ? "bg-pos-soft text-pos" : "bg-card-3 text-ink-3")}>{fav.pos === 1 ? "Fav won" : `Fav ${fav.pos ?? "unplaced"}`}</span>}
                            </div>
                            <ol className="mt-1.5 space-y-1">
                              {top.map((x) => (
                                <li key={x.id} className="flex items-center gap-2 text-xs">
                                  <span className={cn("inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px]", PLACE[x.pos! - 1])}>{x.pos}</span>
                                  <Cloth n={x.no} size={18} /><Silk r={x} size={16} />
                                  <span className={cn("min-w-0 flex-1 truncate", x.pos === 1 ? "text-ink" : "text-ink-2")}>{x.name}</span>
                                  <span className="hidden max-w-28 truncate text-[10px] text-ink-3 sm:block">{x.jn}</span>
                                  <Num className="w-10 text-right text-ink-2">{finalPrice(x)?.toFixed(2) ?? "-"}</Num>
                                </li>
                              ))}
                            </ol>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
          <p className="flex items-center gap-1.5 text-[11px] text-ink-3"><Trophy size={11} /> Last seven days. Prices are starting prices where given, otherwise the last price shown.</p>
        </>
      )}
    </div>
  );
}
