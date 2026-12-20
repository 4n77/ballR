import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { Num } from "@/components/ui";
import { useFeed } from "@/store/feed";
import { dayMonthLabel, dayName, dayNum, mondayOf, usDay, weekDays, weekLabel } from "@/lib/week";
import { useSchedule } from "./useSchedule";
import type { Slate } from "@/data/types";

/** Monday to Sunday on the US schedule. Pick a day, or the whole week, and switch weeks with the arrows. */
export function WeekBar({ slate }: { slate: Slate }) {
  const s = useSchedule(slate);
  const setDay = useFeed((x) => x.setDay);
  const wi = s.weeks.indexOf(s.monday);
  const today = usDay(Date.now());
  const weekGames = weekDays(s.monday).reduce((n, d) => n + (s.byDay.get(d)?.length ?? 0), 0);
  const go = (dir: number) => {
    const m = s.weeks[wi + dir];
    const first = m && s.days.find((d) => mondayOf(d) === m);
    if (first) setDay(first, s.allWeek);
  };
  const arrow = "flex w-7 shrink-0 items-center justify-center rounded-[6px] text-ink-3 hover:text-ink disabled:opacity-25";

  return (
    <div className="border-b border-line">
    <div className="mx-auto flex max-w-3xl items-stretch gap-1 px-2 py-1.5" title={`Week of ${weekLabel(s.monday)}, US dates`}>
      <button className={arrow} onClick={() => go(-1)} disabled={wi <= 0} aria-label="Previous week">
        <ChevronLeft size={16} />
      </button>
      <div className="grid min-w-0 flex-1 grid-cols-7 gap-0.5" aria-label={`Week of ${weekLabel(s.monday)}, US dates`}>
        {weekDays(s.monday).map((d) => {
          const n = s.byDay.get(d)?.length ?? 0;
          const on = !s.allWeek && d === s.day;
          return (
            <button
              key={d}
              disabled={!n}
              onClick={() => setDay(d)}
              aria-pressed={on}
              aria-label={`${dayName(d)} ${dayMonthLabel(d)}${d === today ? " (today, US)" : ""}, ${n} games`}
              className={cn(
                "relative flex flex-col items-center rounded-[6px] py-1 transition-colors",
                on ? "bg-accent text-accent-ink" : s.allWeek && n ? "bg-accent-soft text-ink" : n ? "text-ink hover:bg-card" : "text-ink-3 opacity-40",
              )}
            >
              <span className={cn("text-[10px] uppercase leading-3", on ? "" : "text-ink-3", d === today && "underline decoration-2 underline-offset-2", d === today && !on && "decoration-accent")}>{dayName(d)}</span>
              <span className="text-[15px] leading-5"><Num>{String(dayNum(d))}</Num></span>
              <span className={cn("text-[9px] leading-3", on ? "opacity-80" : "text-ink-3")}>{n ? `${n} g` : "\u00a0"}</span>
            </button>
          );
        })}
      </div>
      <button className={arrow} onClick={() => go(1)} disabled={wi < 0 || wi >= s.weeks.length - 1} aria-label="Next week">
        <ChevronRight size={16} />
      </button>
      <button
        onClick={() => setDay(s.day, !s.allWeek)}
        aria-pressed={s.allWeek}
        className={cn(
          "flex w-11 shrink-0 flex-col items-center justify-center rounded-[6px] border transition-colors",
          s.allWeek ? "border-accent bg-accent text-accent-ink" : "border-line-2 text-ink-2 hover:text-ink",
        )}
      >
        <span className="text-[10px] uppercase leading-3">Week</span>
        <span className="text-[13px] leading-5"><Num>{String(weekGames)}</Num></span>
        <span className="text-[9px] leading-3 opacity-70">games</span>
      </button>
    </div>
    </div>
  );
}
