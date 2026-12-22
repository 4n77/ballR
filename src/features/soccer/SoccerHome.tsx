import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Zap } from "lucide-react";
import { Empty, Num, PANEL, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { dayKey, relTime, timeOnly } from "@/lib/format";
import { cn } from "@/lib/cn";
import { edges } from "@/data/soccer/markets";
import { leagueLogo, type SoccerWorld } from "@/data/soccer/world";
import type { RawFixture } from "@/data/soccer/types";
import { Crest, EdgeTag, clubName, modelFor, useOdds, useSoccer } from "./common";
import { useLiveList, type LiveState } from "@/data/soccer/live";
import { LiveDot } from "./match/Live";

const iso = (t: number) => new Date(t * 1000).toISOString();

/** Fixtures by day and league, with the model's result chances and the best edge in each match. */
export function SoccerHome() {
  const { data: w, loading, error } = useSoccer();
  const tz = useTimeZone();
  const [day, setDay] = useState<string | null>(null);
  const [league, setLeague] = useState<number | null>(null);
  const live = useLiveList();

  const days = useMemo(() => {
    if (!w) return [];
    const m = new Map<string, number>();
    for (const f of w.fixtures) m.set(dayKey(iso(f.t), tz), (m.get(dayKey(iso(f.t), tz)) ?? 0) + 1);
    return [...m.entries()];
  }, [w, tz]);
  const active = day ?? days[0]?.[0] ?? null;
  const list = useMemo(() => (w ? w.fixtures.filter((f) => dayKey(iso(f.t), tz) === active && (league == null || f.l === league)) : []), [w, active, league, tz]);

  if (error) return <Empty title="Couldn't load soccer" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-10" /><Skeleton className="h-64" /><Skeleton className="h-64" /></div>;
  if (!w.fixtures.length) return <Empty title="No fixtures this week" body="Covered leagues have no matches in the next seven days." />;

  const leaguesToday = w.leagues.filter((l) => w.fixtures.some((f) => f.l === l.id && dayKey(iso(f.t), tz) === active));

  return (
    <div className="space-y-3 px-3 pt-3 pb-6">
      <div className="flex items-center justify-between gap-3 px-1">
        <h1 className="text-xl text-ink">Soccer</h1>
        <span className="text-xs text-ink-3">updated {relTime(w.generatedAt)}</span>
      </div>

      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {days.map(([d, n]) => {
          const date = new Date(`${d}T12:00:00`);
          return (
            <button key={d} onClick={() => setDay(d)} aria-pressed={d === active}
              className={cn("flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-lg border text-xs transition-colors", d === active ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>
              <span>{date.toLocaleDateString("en-AU", { weekday: "short" })}</span>
              <span className="text-base leading-tight text-ink">{date.getDate()}</span>
              <span className="text-[10px] text-ink-3"><Num>{String(n)}</Num></span>
            </button>
          );
        })}
      </div>

      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        <button onClick={() => setLeague(null)} className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", league == null ? "border-accent text-accent" : "border-line-2 text-ink-2")}>All matches</button>
        {leaguesToday.map((l) => (
          <button key={l.id} onClick={() => setLeague(league === l.id ? null : l.id)}
            className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border pr-3 pl-1.5 text-xs", league === l.id ? "border-accent text-accent" : "border-line-2 text-ink-2")}>
            <img src={leagueLogo(l.id)} alt="" className="h-5 w-5 rounded-full bg-white object-contain p-0.5" /> {l.name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_380px] [&>*]:min-w-0">
        <div className="min-w-0 space-y-3">
          {w.leagues.filter((l) => list.some((f) => f.l === l.id)).map((l) => (
            <section key={l.id} className={PANEL}>
              <header className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
                <img src={leagueLogo(l.id)} alt="" className="h-6 w-6 rounded-full bg-white object-contain p-0.5" />
                <span className="text-sm text-ink">{l.name}</span>
                <span className="ml-auto grid w-[90px] grid-cols-3 text-center text-[10px] text-ink-3"><span>1</span><span>X</span><span>2</span></span>
              </header>
              <ul>{list.filter((f) => f.l === l.id).map((f) => <FixtureRow key={f.id} w={w} f={f} tz={tz} live={live.data?.get(f.id)} />)}</ul>
            </section>
          ))}
        </div>
        <TopEdges w={w} fixtures={list} />
      </div>
      <p className="px-1 text-[11px] leading-snug text-ink-3">
        Chances come from each side's goals, xG, corners and cards this season, blended with Bzzoiro's forecast. Edge is the expected return at the typical bookmaker's price, after their margin.
      </p>
    </div>
  );
}

export function FixtureRow({ w, f, tz, live }: { w: SoccerWorld; f: RawFixture; tz: string; live?: LiveState }) {
  const m = modelFor(w, f);
  const r = m.markets.find((x) => x.id === "1x2")!.outcomes;
  const best = edges(m)[0];
  const top = Math.max(...r.map((o) => o.p));
  return (
    <li className="border-b border-line last:border-b-0">
      <Link to={`/soccer/match/${f.id}${live?.live ? "?tab=live" : ""}`} className={cn("flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-card-2", live?.live && "bg-neg-soft/30")}>
        <span className="w-[52px] shrink-0 text-xs text-ink-3">
          {live?.live ? <span className="inline-flex items-center gap-1 text-neg"><LiveDot /> <Num>{`${live.minute}'`}</Num></span> : live?.finished ? "FT" : timeOnly(iso(f.t), tz)}
        </span>
        <span className="min-w-0 flex-1 space-y-1">
          {[f.h, f.a].map((id, i) => (
            <span key={id} className="flex items-center gap-2">
              <Crest w={w} id={id} size={18} />
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{clubName(w.teams.get(id)?.name ?? "")}</span>
              {live && (live.live || live.finished) && <Num className={cn("text-sm", live.live ? "text-neg" : "text-ink")}>{String(live.score[i])}</Num>}
            </span>
          ))}
          {best && <span className="flex items-center gap-1.5 text-[11px] text-ink-3"><EdgeTag ev={best.o.ev!} /> <span className="truncate">{best.o.label}</span></span>}
        </span>
        <span className="grid w-[90px] shrink-0 grid-cols-3 text-center text-xs">
          {r.map((o) => <Num key={o.key} className={o.p === top ? "text-ink" : "text-ink-3"}>{`${Math.round(o.p * 100)}`}</Num>)}
        </span>
      </Link>
    </li>
  );
}

function TopEdges({ w, fixtures }: { w: SoccerWorld; fixtures: RawFixture[] }) {
  const odds = useOdds();
  const rows = useMemo(() => fixtures.flatMap((f) => edges(modelFor(w, f)).slice(0, 3).map((e) => ({ f, ...e }))).sort((a, b) => b.o.ev! - a.o.ev!).slice(0, 8), [w, fixtures]);
  return (
    <section className={PANEL}>
      <header className="flex items-center gap-2.5 border-b border-line px-3.5 py-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent"><Zap size={15} /></span>
        <span className="text-sm text-ink">Best edges</span>
        <Link to="/props" className="ml-auto text-xs text-ink-3 hover:text-ink">All</Link>
      </header>
      {rows.length ? (
        <ul>
          {rows.map(({ f, market, o }) => (
            <li key={`${f.id}-${market.id}-${o.key}`} className="border-b border-line last:border-b-0">
              <Link to={`/soccer/match/${f.id}?m=${market.group}`} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-card-2">
                <span className="flex -space-x-1.5"><Crest w={w} id={f.h} size={20} /><Crest w={w} id={f.a} size={20} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{o.label}</span>
                  <span className="block truncate text-xs text-ink-3">{market.title} · {clubName(w.teams.get(f.h)?.name ?? "")} v {clubName(w.teams.get(f.a)?.name ?? "")}</span>
                </span>
                <span className="text-right">
                  <Num className="block text-sm text-ink">{odds(o.book!.best)}</Num>
                  <span className="block text-[10px] text-ink-3"><Num>{`${Math.round(o.p * 100)}%`}</Num></span>
                </span>
                <EdgeTag ev={o.ev!} />
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="px-4 py-4 text-sm text-ink-3">No priced market beats the model on this day.</p>}
    </section>
  );
}
