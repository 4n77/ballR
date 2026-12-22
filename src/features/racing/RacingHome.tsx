import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Clock, CloudRain, Coins, Flag, MapPin, Sparkles, Timer, Trophy, Zap } from "lucide-react";
import { Empty, Num, PANEL, Skeleton } from "@/components/ui";
import { useAsync } from "@/data/hooks";
import { useTimeZone } from "@/store/settings";
import { relTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { countdown } from "@/features/common/GameCard";
import {
  flag, fund, goingClass, isDebut, money, pct, price, racingWorld, rate, running, settled, wxAt, wxIcon,
  type Meeting, type Race, type RacingWorld, type Rated,
} from "@/data/racing/data";
import { Cloth, CountryFlag, FormBoxes, OffTimer, PlaceSpark, Silk } from "./parts";

export const useRacing = () => useAsync(() => racingWorld(), []);

const timeFmt = new Map<string, Intl.DateTimeFormat>();
export function offTime(t: number, tz: string) {
  let f = timeFmt.get(tz);
  if (!f) { f = new Intl.DateTimeFormat("en-AU", { timeZone: tz, hour: "numeric", minute: "2-digit" }); timeFmt.set(tz, f); }
  return f.format(new Date(t * 1000));
}

/** Countries in display order: Australia first, then the big racing nations. */
const CC_ORDER = ["au", "nz", "gb", "ie", "fr", "us", "za", "hk", "jp"];
export const ccRank = (cc: string) => { const i = CC_ORDER.indexOf(cc.toLowerCase()); return i < 0 ? 99 : i; };
export const today = () => new Date().toISOString().slice(0, 10);
export const cleanName = (s: string) => s.replace(/\s*\(GBB Race\)/i, "");
export const raceNo = (w: RacingWorld, r: Race) => (w.meeting.get(r.meeting)?.races.map((id) => w.race.get(id)?.t ?? 0).sort((a, b) => a - b).indexOf(r.t) ?? 0) + 1;

/** Race cards by day, like the game cards in the other sports, with the day's value runners and riders in form beside them. */
export function RacingHome() {
  const { data: w, error } = useRacing();
  const tz = useTimeZone();
  const days = useMemo(() => [...new Set((w?.meetings ?? []).map((m) => m.date))].filter((x) => x >= today()).sort(), [w]);
  const [day, setDay] = useState<string | null>(null);
  const [meet, setMeet] = useState<number | "all">("all");
  const [showDone, setShowDone] = useState(false);
  const [more, setMore] = useState(false);
  const d = day ?? days[0];

  if (error) return <Empty title="Couldn't load racing" body={error.message} />;
  if (!w) return <div className="space-y-3 p-4"><Skeleton className="h-28" /><Skeleton className="h-96" /></div>;
  const meetings = w.meetings.filter((m) => m.date === d)
    .sort((a, b) => ccRank(a.track.cc) - ccRank(b.track.cc) || (w.race.get(a.races[0])?.t ?? 0) - (w.race.get(b.races[0])?.t ?? 0));
  const dayRaces = meetings.flatMap((m) => m.races.map((id) => w.race.get(id)).filter((r): r is Race => !!r));
  const now = Date.now() / 1000;
  const toRun = dayRaces.filter((r) => !settled(r) && r.t > now - 300);
  const shown = dayRaces.filter((r) => (meet === "all" || r.meeting === meet) && (showDone || (!settled(r) && r.t > now - 300))).sort((a, b) => a.t - b.t);
  const countries = [...new Set(meetings.map((m) => m.track.cc.toLowerCase()))].sort((a, b) => ccRank(a) - ccRank(b));
  const hasAu = w.meetings.some((m) => m.track.cc.toLowerCase() === "au");

  return (
    <div className="space-y-3 px-3 pt-3 pb-6">
      <div className="flex items-center justify-between gap-3 px-1">
        <h1 className="text-xl text-ink">Racing <span className="text-lg">🏇</span></h1>
        <span className="flex items-center gap-2 text-xs text-ink-3">
          updated {relTime(w.generatedAt)}
          <Link to="/racing/results" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 text-ink-2 hover:border-line-2"><Trophy size={12} className="text-accent" /> Results</Link>
        </span>
      </div>

      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {days.map((x) => {
          const date = new Date(`${x}T12:00:00`);
          const n = w.meetings.filter((m) => m.date === x).reduce((a, m) => a + m.races.length, 0);
          return (
            <button key={x} onClick={() => { setDay(x); setMeet("all"); setMore(false); }} aria-pressed={x === d}
              className={cn("flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-lg border text-xs transition-colors", x === d ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>
              <span>{x === today() ? "Today" : date.toLocaleDateString("en-AU", { weekday: "short" })}</span>
              <span className="text-base leading-tight text-ink">{date.getDate()}</span>
              <span className="text-[10px] text-ink-3"><Num>{String(n)}</Num></span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat icon={<MapPin size={14} />} tone="text-accent" k="Meetings" v={String(meetings.length)} sub={countries.map((c) => flag(c)).join(" ")} />
        <Stat icon={<Flag size={14} />} tone="text-pos" k="Races left" v={String(toRun.length)} sub={`of ${dayRaces.length}`} />
        <Stat icon={<Coins size={14} />} tone="text-yellow" k="Prize money" v={fund(dayRaces) || "-"} sub="on offer" />
        <Stat icon={<Timer size={14} />} tone="text-[#9d7bff]" k="Next off" v={toRun[0] ? (countdown(toRun[0].t) ?? "now").replace("in ", "") : "-"} sub={toRun[0] ? w.meeting.get(toRun[0].meeting)?.track.name : "All run"} />
      </div>

      <MeetingsChart w={w} meetings={meetings} onPick={(id) => { setMeet(id); setMore(true); }} />

      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        <MeetChip active={meet === "all"} onClick={() => setMeet("all")}>All meetings</MeetChip>
        {meetings.map((m) => (
          <MeetChip key={m.id} active={meet === m.id} onClick={() => { setMeet(m.id); setMore(true); }}>
            <span className="text-base leading-none">{flag(m.track.cc)}</span> {m.track.name}
            {m.going && <span className={cn("h-2 w-2 rounded-full", goingClass(m.going).split(" ")[0])} title={m.going} />}
          </MeetChip>
        ))}
      </div>
      {meet !== "all" && w.meeting.get(meet) && <MeetingStrip m={w.meeting.get(meet)!} w={w} />}

      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_340px] [&>*]:min-w-0">
        <div className="space-y-2.5">
          {shown.length === 0 ? <Empty title={showDone ? "No races" : "All run for the day"} body="Show finished races, or pick another day." /> : (
            <div className="grid min-w-0 grid-cols-1 gap-2.5 md:grid-cols-2">
              {shown.slice(0, more ? undefined : 12).map((r) => <RaceCard key={r.id} w={w} r={r} tz={tz} />)}
            </div>
          )}
          {!more && shown.length > 12 && <button onClick={() => setMore(true)} className="h-10 w-full rounded-lg border border-accent/40 bg-accent-soft text-xs text-accent">Show {shown.length - 12} more races</button>}
          {dayRaces.length > toRun.length && (
            <button onClick={() => setShowDone(!showDone)} className="h-9 w-full rounded-lg border border-line bg-card text-xs text-ink-2 hover:border-line-2">
              {showDone ? "Hide finished races" : `Show finished races (${dayRaces.length - toRun.length})`}
            </button>
          )}
        </div>
        <div className="space-y-3 lg:sticky lg:top-3">
          <ValuePanel w={w} races={toRun} />
          <JockeyPanel w={w} races={toRun} />
        </div>
      </div>
      <p className="px-1 text-[11px] leading-snug text-ink-3">
        {hasAu ? "" : "The feed has no Australian meetings right now; they show first when carded. "}
        Chances come from the best bookmaker prices with their margin taken out. Form rating scores recent places and wins over the course, trip and going. Weather from Open-Meteo.
      </p>
    </div>
  );
}

function Stat({ icon, tone, k, v, sub }: { icon: React.ReactNode; tone: string; k: string; v: string; sub?: string }) {
  return (
    <div className={cn(PANEL, "flex min-w-0 items-center gap-2.5 px-3 py-2.5")}>
      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-card-2", tone)}>{icon}</span>
      <span className="min-w-0">
        <Num className="block truncate text-lg leading-none text-ink">{v}</Num>
        <span className="mt-0.5 block truncate text-[10px] text-ink-3">{k}{sub ? ` · ${sub}` : ""}</span>
      </span>
    </div>
  );
}

function MeetChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs", active ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>
      {children}
    </button>
  );
}

/** One meeting's going, surface, weather and prize fund in a strip. */
function MeetingStrip({ w, m }: { w: RacingWorld; m: Meeting }) {
  const races = m.races.map((id) => w.race.get(id)).filter((r): r is Race => !!r).sort((a, b) => a.t - b.t);
  const wx = races.length ? wxAt(m, races[Math.floor(races.length / 2)].t) : null;
  return (
    <section className={cn(PANEL, "flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3")}>
      <span className="text-3xl leading-none">{flag(m.track.cc)}</span>
      <span className="min-w-0">
        <span className="block text-base text-ink">{m.track.name}</span>
        <span className="block text-[11px] text-ink-3">{m.track.country} · {m.surface || races[0]?.surface} · {races.length} races</span>
      </span>
      {m.going && <span className={cn("rounded-md px-2 py-1 text-xs", goingClass(m.going))}>{m.going}</span>}
      {wx && <span className="text-xs text-ink-2">{wxIcon(wx[5])} <Num>{`${wx[1]}°`}</Num> · <CloudRain size={11} className="inline" /> <Num>{`${wx[3] ?? 0}%`}</Num>{m.wx?.rain48 ? <> · <Num>{`${m.wx.rain48}mm`}</Num> in 48h</> : null}</span>}
      <span className="ml-auto inline-flex items-center gap-1 text-xs text-yellow"><Coins size={12} /> {fund(races)}</span>
    </section>
  );
}

/** One race as a card: time, course and race number on top, the top four in the market with their chances, then the race facts. */
export function RaceCard({ w, r, tz }: { w: RacingWorld; r: Race; tz: string }) {
  const m = w.meeting.get(r.meeting);
  const rows = useMemo(() => rate(w, r, m), [w, r, m]);
  const done = settled(r);
  const field = rows.filter((x) => running(x.r));
  const top = done ? rows.filter((x) => x.r.pos != null && x.r.pos <= 3).sort((a, b) => a.r.pos! - b.r.pos!) : [...field].sort((a, b) => a.rank - b.rank).slice(0, 4);
  const value = field.filter((x) => x.value).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))[0];
  const wx = wxAt(m, r.t);
  return (
    <Link to={`/racing/race/${r.id}`} className={cn(PANEL, "group block overflow-hidden hover:border-line-2")}>
      <div className="flex items-center gap-2 border-b border-line px-3.5 py-2 text-[11px] text-ink-3">
        <span className="rounded-[4px] bg-ink px-1.5 py-px text-[10px] text-card">R{raceNo(w, r)}</span>
        <Clock size={11} className="shrink-0" />
        <Num className="text-ink-2">{offTime(r.t, tz)}</Num>
        <span className="min-w-0 truncate">· {flag(m?.track.cc ?? "")} {m?.track.name}</span>
        <span className="ml-auto shrink-0">{done ? <span className="text-pos">Result</span> : <OffTimer t={r.t} />}</span>
        <ChevronRight size={13} className="shrink-0 transition-transform group-hover:translate-x-0.5" />
      </div>
      <div className="truncate px-3.5 pt-2 text-xs text-ink-2">{cleanName(r.name)}</div>
      <ul className="space-y-1.5 px-3.5 py-2.5">
        {top.map((x) => <RunnerLine key={x.r.id} x={x} done={done} max={Math.max(...top.map((y) => y.p ?? 0))} />)}
      </ul>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-3.5 py-2 text-[10px]">
        <Chip>{r.dist}</Chip>
        {r.cls && <Chip>Class {r.cls}</Chip>}
        <Chip>{field.length} runners</Chip>
        {r.prize && <Chip tone="text-yellow"><Coins size={10} className="inline" /> {money(r.prize, true)}</Chip>}
        {wx && <Chip>{wxIcon(wx[5])} {wx[1]}°</Chip>}
        {value && !done && <span className="ml-auto inline-flex min-w-0 items-center gap-1 truncate text-yellow"><Sparkles size={10} className="shrink-0" /> {value.r.name}</span>}
      </div>
    </Link>
  );
}
const Chip = ({ children, tone }: { children: React.ReactNode; tone?: string }) => <span className={cn("rounded-[4px] bg-card-2 px-1.5 py-0.5", tone ?? "text-ink-2")}>{children}</span>;

function RunnerLine({ x, done, max }: { x: Rated; done: boolean; max: number }) {
  const p = price(x.r);
  return (
    <li className="flex items-center gap-2">
      <Cloth n={x.r.no} size={20} />
      <Silk r={x.r} size={20} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[13px] text-ink">{x.r.name}</span>
          {x.value && !done && <Sparkles size={10} className="shrink-0 text-yellow" />}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5"><FormBoxes form={x.form} size={12} debut={isDebut(x.r, x.form)} /><span className="truncate text-[10px] text-ink-3">{x.r.jn}</span></span>
      </span>
      {done ? (
        <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded text-[11px]", x.r.pos === 1 ? "bg-accent text-accent-ink" : x.r.pos === 2 ? "bg-pos-soft text-pos" : "bg-yellow-soft text-yellow")}>{x.r.pos}</span>
      ) : (
        <span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-card-3 sm:block"><span className="block h-full rounded-full bg-accent" style={{ width: `${((x.p ?? 0) / Math.max(0.01, max)) * 100}%` }} /></span>
      )}
      {!done && <Num className="w-9 text-right text-xs text-ink-2">{x.p != null ? pct(x.p) : "-"}</Num>}
      <Num className="w-11 rounded-md bg-card-2 py-1 text-center text-xs text-ink">{(done ? x.r.sp ?? p : p)?.toFixed(2) ?? "-"}</Num>
    </li>
  );
}

/** Runners whose form rates well above where the market has them. */
function ValuePanel({ w, races }: { w: RacingWorld; races: Race[] }) {
  const list = useMemo(() => races.flatMap((r) => rate(w, r, w.meeting.get(r.meeting)).filter((x) => x.value).map((x) => ({ x, r })))
    .sort((a, b) => (b.x.rating ?? 0) * (b.x.p ?? 0) - (a.x.rating ?? 0) * (a.x.p ?? 0)).slice(0, 6), [w, races]);
  return (
    <section className={PANEL}>
      <header className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-yellow-soft text-yellow"><Sparkles size={14} /></span>
        <span><h2 className="text-sm text-ink">Form beats price</h2><p className="text-[10px] text-ink-3">Strong recent form, outside the market's top three.</p></span>
      </header>
      {list.length === 0 ? <p className="px-4 py-4 text-xs text-ink-3">None left today.</p> : (
        <ul className="divide-y divide-line">
          {list.map(({ x, r }) => (
            <li key={x.r.id}>
              <Link to={`/racing/race/${r.id}`} className="flex items-center gap-2.5 px-4 py-2 hover:bg-card-2">
                <Cloth n={x.r.no} size={22} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs text-ink">{x.r.name}</span>
                  <span className="flex items-center gap-1.5 truncate text-[10px] text-ink-3">{flag(w.meeting.get(r.meeting)?.track.cc ?? "")} {w.meeting.get(r.meeting)?.track.name} <OffTimer t={r.t} /></span>
                </span>
                <span className="text-right text-[10px]"><span className="block text-[#9d7bff]">Form <Num>{String(x.rating)}</Num></span><Num className="block text-ink-2">{price(x.r)?.toFixed(2) ?? "-"}</Num></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Jockeys riding today, ranked by their 30-day strike rate, with their recent places. */
function JockeyPanel({ w, races }: { w: RacingWorld; races: Race[] }) {
  const rides = new Map<number, number>();
  for (const r of races) for (const x of r.runners) if (x.jockey != null && running(x)) rides.set(x.jockey, (rides.get(x.jockey) ?? 0) + 1);
  const list = [...rides].map(([id, n]) => ({ id, n, p: w.jockeys[id] })).filter((x) => x.p && x.p.d30[0] >= 8)
    .sort((a, b) => b.p.d30[1] / b.p.d30[0] - a.p.d30[1] / a.p.d30[0]).slice(0, 6);
  if (!list.length) return null;
  const max = Math.max(...list.map((x) => x.p.d30[1] / x.p.d30[0]));
  return (
    <section className={PANEL}>
      <header className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-pos-soft text-pos"><Zap size={14} /></span>
        <span className="flex-1"><h2 className="text-sm text-ink">Jockeys in form</h2><p className="text-[10px] text-ink-3">Win rate over 30 days, riding today.</p></span>
        <Link to="/racing/form" className="text-xs text-ink-3 hover:text-ink">All</Link>
      </header>
      <ul className="space-y-2.5 px-4 py-3">
        {list.map(({ id, n, p }) => {
          const sr = p.d30[1] / p.d30[0];
          return (
            <li key={id} className="grid grid-cols-[minmax(0,1fr)_auto_40px] items-center gap-x-2.5 text-xs">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 truncate text-ink"><CountryFlag cc={p.cc} label="Rides mostly in" /> {p.n}</span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-card-3"><span className="block h-full rounded-full bg-pos" style={{ width: `${(sr / max) * 100}%` }} /></span>
              </span>
              <span className="flex flex-col items-end gap-0.5"><PlaceSpark places={(p.spark ?? []).slice(-12)} height={14} /><span className="text-[9px] text-ink-3">{n} ride{n === 1 ? "" : "s"} today</span></span>
              <Num className="text-right text-pos">{pct(sr)}</Num>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Next to jump: every race still to run, soonest first, as cards. */
export function RacingNext() {
  const { data: w, error } = useRacing();
  const tz = useTimeZone();
  if (error) return <Empty title="Couldn't load racing" body={error.message} />;
  if (!w) return <Skeleton className="m-4 h-96" />;
  const now = Date.now() / 1000;
  const list = w.races.filter((r) => r.t > now - 120 && !settled(r)).sort((a, b) => a.t - b.t).slice(0, 30);
  return (
    <div className="space-y-3 px-3 pt-3 pb-6">
      <h1 className="px-1 text-xl text-ink">Next to jump</h1>
      {list.length === 0 ? <Empty title="Nothing left to run" body="Tomorrow's cards appear the day before." /> : (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {list.map((r) => <RaceCard key={r.id} w={w} r={r} tz={tz} />)}
        </div>
      )}
    </div>
  );
}

/** Each meeting's prize fund as a bar, with its race count and going. Tap to filter. */
function MeetingsChart({ w, meetings, onPick }: { w: RacingWorld; meetings: Meeting[]; onPick: (id: number) => void }) {
  const rows = meetings.map((m) => {
    const races = m.races.map((id) => w.race.get(id)).filter((r): r is Race => !!r);
    const v = races.reduce((a, r) => a + (r.prizes ?? (r.prize ? [r.prize] : [])).reduce((b, p) => b + (Number(/[\d.]+/.exec(p)?.[0]) || 0), 0), 0);
    return { m, races, v };
  }).sort((a, b) => b.v - a.v);
  const max = Math.max(1, ...rows.map((x) => x.v));
  if (rows.length < 2) return null;
  return (
    <section className={cn(PANEL, "px-4 py-3")}>
      <div className="mb-2 flex items-center gap-2 text-xs text-ink-2"><Coins size={13} className="text-yellow" /> Prize money by meeting <span className="ml-auto text-[10px] text-ink-3">local currency</span></div>
      <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {rows.map(({ m, races, v }) => (
          <li key={m.id}>
            <button onClick={() => onPick(m.id)} className="grid w-full grid-cols-[110px_minmax(0,1fr)_58px] items-center gap-2 text-left text-xs hover:opacity-80">
              <span className="truncate text-ink">{flag(m.track.cc)} {m.track.name}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-card-3"><span className="block h-full rounded-full bg-gradient-to-r from-yellow/70 to-yellow" style={{ width: `${(v / max) * 100}%` }} /></span>
              <Num className="text-right text-ink-2">{fund(races)}</Num>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
