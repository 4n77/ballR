import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CloudRain, Timer, Trophy } from "lucide-react";
import { Empty, Num, PANEL, Skeleton } from "@/components/ui";
import { useAsync } from "@/data/hooks";
import { useTimeZone } from "@/store/settings";
import { cn } from "@/lib/cn";
import { countdown } from "@/features/common/GameCard";
import { flag, goingClass, marketChances, pct, price, racingWorld, running, settled, wxAt, wxIcon, type Meeting, type Race, type RacingWorld } from "@/data/racing/data";
import { Silk } from "./parts";

export const useRacing = () => useAsync(() => racingWorld(), []);

const timeFmt = new Map<string, Intl.DateTimeFormat>();
export function offTime(t: number, tz: string) {
  let f = timeFmt.get(tz);
  if (!f) { f = new Intl.DateTimeFormat("en-AU", { timeZone: tz, hour: "numeric", minute: "2-digit" }); timeFmt.set(tz, f); }
  return f.format(new Date(t * 1000));
}
const dayFmt = (d: string, tz: string) => new Intl.DateTimeFormat("en-AU", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`));

/** Every meeting on a day, with the next races to go off across all of them on top. */
export function RacingHome() {
  const { data: w, error } = useRacing();
  const tz = useTimeZone();
  const days = useMemo(() => [...new Set((w?.meetings ?? []).map((m) => m.date))].sort(), [w]);
  const [day, setDay] = useState<string | null>(null);
  const [cc, setCc] = useState("all");
  const d = day ?? days.find((x) => w?.meetings.some((m) => m.date === x && m.races.some((id) => (w.race.get(id)?.t ?? 0) > Date.now() / 1000))) ?? days[0];

  if (error) return <Empty title="Couldn't load racing" body={error.message} />;
  if (!w) return <div className="space-y-3 p-4"><Skeleton className="h-28" /><Skeleton className="h-96" /></div>;
  const meetings = w.meetings.filter((m) => m.date === d);
  const countries = [...new Set(meetings.map((m) => m.track.cc))];
  const shown = meetings.filter((m) => cc === "all" || m.track.cc === cc)
    .sort((a, b) => (w.race.get(a.races[0])?.t ?? 0) - (w.race.get(b.races[0])?.t ?? 0));

  return (
    <div className="space-y-3 px-4 pt-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl text-ink">Racing <span className="text-xl">🏇</span></h1>
        <span className="text-xs text-ink-3">{w.races.length} races · updated hourly</span>
      </div>
      <NextToJump w={w} tz={tz} />
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {days.map((x) => (
          <button key={x} onClick={() => setDay(x)} className={cn("h-9 shrink-0 rounded-lg border px-3 text-xs", x === d ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2")}>
            {dayFmt(x, tz)} <span className="text-ink-3">· {w.meetings.filter((m) => m.date === x).length}</span>
          </button>
        ))}
        <span className="mx-1 w-px shrink-0 bg-line" />
        {["all", ...countries].map((c) => (
          <button key={c} onClick={() => setCc(c)} className={cn("h-9 shrink-0 rounded-lg border px-3 text-xs", c === cc ? "border-ink-3 bg-card-2 text-ink" : "border-line bg-card text-ink-2")}>
            {c === "all" ? "All countries" : `${flag(c)} ${c.toUpperCase()}`}
          </button>
        ))}
      </div>
      {shown.length === 0 ? <Empty title="No meetings" body="Cards are published a few days ahead." /> : (
        <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
          {shown.map((m) => <MeetingCard key={m.id} w={w} m={m} tz={tz} />)}
        </div>
      )}
      <p className="text-[11px] text-ink-3">Chances come from the best bookmaker prices with their margin taken out. Weather from Open-Meteo. {w.source}.</p>
    </div>
  );
}

/** The next races to go off anywhere, with the favourite and the market's top three. */
function NextToJump({ w, tz }: { w: RacingWorld; tz: string }) {
  const now = Date.now() / 1000;
  const next = w.races.filter((r) => r.t > now - 120 && !settled(r)).sort((a, b) => a.t - b.t).slice(0, 8);
  if (!next.length) return null;
  return (
    <section>
      <div className="mb-1.5 flex items-center gap-1.5 text-xs text-ink-2"><Timer size={13} className="text-accent" /> Next to jump</div>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {next.map((r) => {
          const m = w.meeting.get(r.meeting);
          const ch = marketChances(r);
          const top = [...ch].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, p]) => ({ r: r.runners.find((x) => x.id === id)!, p }));
          return (
            <Link key={r.id} to={`/racing/race/${r.id}`} className={cn(PANEL, "w-60 shrink-0 p-3 hover:border-line-2")}>
              <div className="flex items-center justify-between text-xs">
                <span className="truncate text-ink">{flag(m?.track.cc ?? "")} {m?.track.name}</span>
                <span className="shrink-0 text-accent">{countdown(r.t) ?? "Going off"}</span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-ink-3">{offTime(r.t, tz)} · {r.dist} · {r.runners.filter(running).length} runners</div>
              <ul className="mt-2 space-y-1">
                {top.map(({ r: x, p }) => (
                  <li key={x.id} className="flex items-center gap-1.5 text-xs">
                    <Silk r={x} size={16} />
                    <span className="min-w-0 flex-1 truncate text-ink-2">{x.name}</span>
                    <span className="h-1.5 w-10 overflow-hidden rounded-full bg-card-3"><span className="block h-full rounded-full bg-accent" style={{ width: `${Math.min(100, p * 160)}%` }} /></span>
                    <Num className="w-8 text-right text-ink">{pct(p)}</Num>
                  </li>
                ))}
              </ul>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function MeetingCard({ w, m, tz }: { w: RacingWorld; m: Meeting; tz: string }) {
  const races = m.races.map((id) => w.race.get(id)).filter((r): r is Race => !!r).sort((a, b) => a.t - b.t);
  const mid = races[Math.floor(races.length / 2)];
  const wx = mid ? wxAt(m, mid.t) : null;
  return (
    <section className={PANEL}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-3.5 py-2.5">
        <span className="text-lg leading-none">{flag(m.track.cc)}</span>
        <span className="text-sm text-ink">{m.track.name}</span>
        {m.going && <span className={cn("rounded-[4px] px-1.5 py-0.5 text-[10px]", goingClass(m.going))}>{m.going}</span>}
        {m.surface && <span className="text-[10px] text-ink-3">{m.surface}</span>}
        {wx && (
          <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-ink-2" title="Forecast mid-card">
            {wxIcon(wx[5])} <Num>{`${wx[1]}°`}</Num>
            {wx[3] != null && <span className={wx[3] >= 50 ? "text-accent" : "text-ink-3"}><CloudRain size={11} className="inline" /> <Num>{`${wx[3]}%`}</Num></span>}
            {m.wx && m.wx.rain48 > 0 && <span className="text-ink-3"><Num>{`${m.wx.rain48}mm`}</Num> 48h</span>}
          </span>
        )}
      </header>
      <ul>
        {races.map((r) => <RaceRow key={r.id} w={w} r={r} tz={tz} />)}
      </ul>
    </section>
  );
}

function RaceRow({ r, tz }: { w: RacingWorld; r: Race; tz: string }) {
  const done = settled(r);
  const field = r.runners.filter(running);
  const winner = done ? r.runners.find((x) => x.pos === 1) : null;
  const ch = marketChances(r);
  const fav = done ? null : [...field].sort((a, b) => (ch.get(b.id) ?? 0) - (ch.get(a.id) ?? 0))[0];
  const left = countdown(r.t);
  return (
    <li className="border-b border-line last:border-b-0">
      <Link to={`/racing/race/${r.id}`} className="flex items-center gap-2.5 px-3.5 py-2 hover:bg-card-2">
        <span className="w-12 shrink-0">
          <Num className={cn("block text-sm", done ? "text-ink-3" : "text-ink")}>{offTime(r.t, tz)}</Num>
          <span className="block text-[9px] text-ink-3">{done ? "Result" : left ?? "Off"}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs text-ink">{r.name.replace(/\s*\(GBB Race\)/i, "")}</span>
          <span className="block truncate text-[10px] text-ink-3">{r.dist}{r.cls ? ` · Class ${r.cls}` : ""} · {field.length} runners{r.hcap ? " · Handicap" : ""}</span>
        </span>
        {winner ? (
          <span className="flex shrink-0 items-center gap-1.5 text-[11px]"><Trophy size={12} className="text-accent" /><span className="max-w-24 truncate text-ink">{winner.name}</span>{winner.sp && <Num className="text-ink-3">{winner.sp.toFixed(2)}</Num>}</span>
        ) : fav ? (
          <span className="flex shrink-0 items-center gap-1.5 text-[11px]">
            <Silk r={fav} size={16} />
            <span className="max-w-24 truncate text-ink-2">{fav.name}</span>
            {price(fav) && <Num className="rounded bg-card-2 px-1.5 py-0.5 text-ink">{price(fav)!.toFixed(2)}</Num>}
          </span>
        ) : null}
      </Link>
    </li>
  );
}

/** Next up: every race still to run, soonest first, with the market's top three. */
export function RacingNext() {
  const { data: w, error } = useRacing();
  const tz = useTimeZone();
  if (error) return <Empty title="Couldn't load racing" body={error.message} />;
  if (!w) return <Skeleton className="m-4 h-96" />;
  const now = Date.now() / 1000;
  const list = w.races.filter((r) => r.t > now - 120 && !settled(r)).sort((a, b) => a.t - b.t).slice(0, 40);
  return (
    <div className="space-y-3 px-4 pt-4">
      <h1 className="text-2xl text-ink">Next up</h1>
      {list.length === 0 ? <Empty title="Nothing left to run" body="Tomorrow's cards appear the day before." /> : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {list.map((r) => {
            const m = w.meeting.get(r.meeting);
            const ch = marketChances(r);
            const top = [...ch].sort((a, b) => b[1] - a[1]).slice(0, 4);
            return (
              <Link key={r.id} to={`/racing/race/${r.id}`} className={cn(PANEL, "block p-3.5 hover:border-line-2")}>
                <div className="flex items-center justify-between text-sm">
                  <span className="truncate text-ink">{flag(m?.track.cc ?? "")} {m?.track.name} <Num className="text-ink-3">{offTime(r.t, tz)}</Num></span>
                  <span className="shrink-0 text-xs text-accent">{countdown(r.t) ?? "Going off"}</span>
                </div>
                <div className="truncate text-[11px] text-ink-3">{r.name.replace(/\s*\(GBB Race\)/i, "")} · {r.dist} · {r.runners.filter(running).length} runners</div>
                <ul className="mt-2.5 space-y-1.5">
                  {top.map(([id, p], i) => {
                    const x = r.runners.find((y) => y.id === id)!;
                    return (
                      <li key={id} className="flex items-center gap-2 text-xs">
                        <Silk r={x} size={18} />
                        <span className="min-w-0 flex-1 truncate text-ink">{x.name}</span>
                        <span className="h-2 w-24 overflow-hidden rounded-full bg-card-3"><span className={cn("block h-full rounded-full", i === 0 ? "bg-accent" : "bg-ink-3")} style={{ width: `${Math.min(100, p * 140)}%` }} /></span>
                        <Num className="w-9 text-right text-ink">{pct(p)}</Num>
                        <Num className="w-10 text-right text-ink-3">{price(x)?.toFixed(2) ?? "-"}</Num>
                      </li>
                    );
                  })}
                </ul>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
