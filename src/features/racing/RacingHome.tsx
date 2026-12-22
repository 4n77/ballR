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

/** Countries in display order: Australia first, then the big racing nations. */
const CC_ORDER = ["au", "nz", "gb", "ie", "fr", "us", "za", "hk", "jp"];
export const ccRank = (cc: string) => { const i = CC_ORDER.indexOf(cc.toLowerCase()); return i < 0 ? 99 : i; };
export const today = () => new Date().toISOString().slice(0, 10);

/** Upcoming meetings by day: next to jump on top, then a card per meeting with its races as tiles. */
export function RacingHome() {
  const { data: w, error } = useRacing();
  const tz = useTimeZone();
  const days = useMemo(() => [...new Set((w?.meetings ?? []).map((m) => m.date))].filter((x) => x >= today()).sort(), [w]);
  const [day, setDay] = useState<string | null>(null);
  const [cc, setCc] = useState("all");
  const d = day ?? days[0];

  if (error) return <Empty title="Couldn't load racing" body={error.message} />;
  if (!w) return <div className="space-y-3 p-4"><Skeleton className="h-28" /><Skeleton className="h-96" /></div>;
  const meetings = w.meetings.filter((m) => m.date === d);
  const countries = [...new Set(meetings.map((m) => m.track.cc.toLowerCase()))].sort((a, b) => ccRank(a) - ccRank(b));
  const shown = meetings.filter((m) => cc === "all" || m.track.cc.toLowerCase() === cc)
    .sort((a, b) => ccRank(a.track.cc) - ccRank(b.track.cc) || (w.race.get(a.races[0])?.t ?? 0) - (w.race.get(b.races[0])?.t ?? 0));
  const now = Date.now() / 1000;
  const dayRaces = meetings.flatMap((m) => m.races.map((id) => w.race.get(id)).filter((r): r is Race => !!r));
  const left = dayRaces.filter((r) => r.t > now && !settled(r)).length;
  const hasAu = w.meetings.some((m) => m.track.cc.toLowerCase() === "au");

  return (
    <div className="space-y-4 px-4 pt-4">
      <div className="flex items-end justify-between gap-3">
        <h1 className="text-2xl text-ink">Racing 🏇</h1>
        <Link to="/racing/results" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs text-ink-2 hover:border-line-2"><Trophy size={13} className="text-accent" /> Results</Link>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat k="Meetings" v={meetings.length} />
        <Stat k="Races" v={dayRaces.length} />
        <Stat k="Still to run" v={left} accent />
      </div>
      <NextToJump w={w} tz={tz} />
      <div className="space-y-2">
        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
          {days.map((x) => (
            <button key={x} onClick={() => setDay(x)} className={cn("h-9 shrink-0 rounded-lg border px-3 text-xs", x === d ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2")}>
              {x === today() ? "Today" : dayFmt(x, tz)}
            </button>
          ))}
        </div>
        {countries.length > 1 && (
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
            {["all", ...countries].map((c) => (
              <button key={c} onClick={() => setCc(c)} className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", c === cc ? "border-ink-3 bg-card-2 text-ink" : "border-line bg-card text-ink-2")}>
                {c === "all" ? "All" : `${flag(c)} ${c.toUpperCase()}`}
              </button>
            ))}
          </div>
        )}
      </div>
      {shown.length === 0 ? <Empty title="No meetings" body="Cards are published a few days ahead." /> : (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
          {shown.map((m) => <MeetingCard key={m.id} w={w} m={m} tz={tz} />)}
        </div>
      )}
      <p className="text-[11px] text-ink-3">{hasAu ? "" : "No Australian meetings in the feed right now. They show first when they're carded. "}Chances come from the best prices with the margin taken out. Weather from Open-Meteo.</p>
    </div>
  );
}

function Stat({ k, v, accent }: { k: string; v: number; accent?: boolean }) {
  return (
    <div className={cn(PANEL, "px-3 py-2.5")}>
      <Num className={cn("block text-xl leading-none", accent ? "text-accent" : "text-ink")}>{String(v)}</Num>
      <span className="mt-1 block text-[10px] text-ink-3 uppercase">{k}</span>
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
    <section className={cn(PANEL, "overflow-hidden")}>
      <header className="flex items-center gap-3 px-3.5 pt-3 pb-2.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-card-2 text-2xl">{flag(m.track.cc)}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-base text-ink">{m.track.name}</div>
          <div className="mt-0.5 flex items-center gap-1.5">
            {m.going && <span className={cn("max-w-40 truncate rounded-[4px] px-1.5 py-px text-[10px]", goingClass(m.going))}>{m.going}</span>}
            <span className="truncate text-[10px] text-ink-3">{m.surface} · {races.length} races</span>
          </div>
        </div>
        {wx && (
          <div className="shrink-0 rounded-lg bg-card-2 px-2.5 py-1.5 text-center" title="Forecast mid-card">
            <div className="text-sm leading-none">{wxIcon(wx[5])} <Num className="text-ink">{`${wx[1]}°`}</Num></div>
            <div className={cn("mt-1 text-[9px]", (wx[3] ?? 0) >= 50 ? "text-accent" : "text-ink-3")}><CloudRain size={9} className="inline" /> {wx[3] ?? 0}%</div>
          </div>
        )}
      </header>
      <div className="grid grid-cols-3 gap-1.5 px-3 pb-3 sm:grid-cols-4">
        {races.map((r, i) => <RaceTile key={r.id} r={r} n={i + 1} tz={tz} />)}
      </div>
    </section>
  );
}

/** One race as a small tile: number, time, countdown and the favourite's price, or the winner once run. */
function RaceTile({ r, n, tz }: { r: Race; n: number; tz: string }) {
  const done = settled(r);
  const winner = done ? r.runners.find((x) => x.pos === 1) : null;
  const ch = marketChances(r);
  const fav = done ? null : r.runners.filter(running).sort((a, b) => (ch.get(b.id) ?? 0) - (ch.get(a.id) ?? 0))[0];
  const left = countdown(r.t);
  const soon = !done && r.t - Date.now() / 1000 < 1800;
  const x = winner ?? fav;
  return (
    <Link to={`/racing/race/${r.id}`} className={cn("flex min-w-0 flex-col gap-1 rounded-lg border px-2 py-1.5 hover:border-line-2", done ? "border-line bg-card-2/50" : soon ? "border-accent/50 bg-accent-soft" : "border-line bg-card-2")}>
      <span className="flex items-center justify-between gap-1">
        <span className={cn("rounded-[4px] px-1 text-[10px]", done ? "bg-card-3 text-ink-3" : "bg-ink text-card")}>R{n}</span>
        <Num className={cn("text-xs", done ? "text-ink-3" : "text-ink")}>{offTime(r.t, tz)}</Num>
      </span>
      <span className="flex items-center gap-1">
        {x ? <Silk r={x} size={14} /> : null}
        <span className="min-w-0 flex-1 truncate text-[10px] text-ink-2">{x?.name ?? "No runners"}</span>
      </span>
      <span className="flex items-center justify-between text-[9px]">
        <span className={done ? "text-pos" : soon ? "text-accent" : "text-ink-3"}>{done ? "Won" : left ?? "Off"}</span>
        {x && <Num className="text-ink">{(winner ? winner.sp ?? price(winner) : price(x))?.toFixed(2) ?? ""}</Num>}
      </span>
    </Link>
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
