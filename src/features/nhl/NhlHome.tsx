import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Zap } from "lucide-react";
import { Empty, Num, PANEL, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { dayKey, relTime, timeOnly } from "@/lib/format";
import { cn } from "@/lib/cn";
import { nhlEdges } from "@/data/nhl/model";
import type { NhlWorld } from "@/data/nhl/world";
import type { RawFixture } from "@/data/nhl/types";
import { EdgeTag, useOdds } from "@/features/soccer/common";
import { LiveDot } from "@/features/soccer/match/Live";
import { Crest, fill, modelFor, nick, useNhl } from "./common";

const iso = (t: number) => new Date(t * 1000).toISOString();

/** Games by day, with the moneyline chances, puck-line and total leans, and the best edge in each. */
export function NhlHome() {
  const { data: w, loading, error } = useNhl();
  const tz = useTimeZone();
  const [day, setDay] = useState<string | null>(null);
  const days = useMemo(() => {
    if (!w) return [];
    const m = new Map<string, number>();
    for (const f of w.fixtures) m.set(dayKey(iso(f.t), tz), (m.get(dayKey(iso(f.t), tz)) ?? 0) + 1);
    return [...m.entries()];
  }, [w, tz]);
  const active = day ?? days[0]?.[0] ?? null;
  const list = useMemo(() => (w ? w.fixtures.filter((f) => dayKey(iso(f.t), tz) === active) : []), [w, active, tz]);

  if (error) return <Empty title="Couldn't load the NHL" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-10" /><Skeleton className="h-64" /></div>;
  if (!w.fixtures.length) return <Empty title="No games this week" body="The NHL has no games in the next seven days." />;

  return (
    <div className="space-y-3 px-3 pt-3 pb-6">
      <div className="flex items-center justify-between gap-3 px-1">
        <h1 className="text-xl text-ink">NHL</h1>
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
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_380px] [&>*]:min-w-0">
        <section className={PANEL}>
          <header className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
            <span className="text-sm text-ink">Games</span>
            <span className="ml-auto grid w-[118px] grid-cols-3 text-center text-[10px] text-ink-3"><span>Win</span><span>-1.5</span><span>O 5.5</span></span>
          </header>
          <ul>{list.map((f) => <GameRow key={f.id} w={w} f={f} tz={tz} />)}</ul>
        </section>
        <TopEdges w={w} fixtures={list} />
      </div>
      <p className="px-1 text-[11px] leading-snug text-ink-3">
        Win includes overtime. -1.5 is the puck line, O 5.5 the total with overtime. Chances blend each team's scoring this season with the bookmakers' 60-minute prices. Edge is the expected return at the typical price, after the margin.
      </p>
    </div>
  );
}

function GameRow({ w, f, tz }: { w: NhlWorld; f: RawFixture; tz: string }) {
  const m = modelFor(w, f);
  const ml = m.markets.find((x) => x.id === "ml")!.outcomes;
  const pl = m.markets.find((x) => x.id === "pl")!.outcomes;
  const tot = m.markets.find((x) => x.id === "tot")!.outcomes.find((o) => o.key === "over@5.5")!;
  const best = nhlEdges(m)[0];
  const started = f.t * 1000 < Date.now();
  return (
    <li className="border-b border-line last:border-b-0">
      <Link to={`/nhl/match/${f.id}`} className="flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-card-2">
        <span className="w-[52px] shrink-0 text-xs text-ink-3">{started ? <span className="inline-flex items-center gap-1 text-warn"><LiveDot /> Started</span> : timeOnly(iso(f.t), tz)}</span>
        <span className="min-w-0 flex-1 space-y-1">
          {[f.a, f.h].map((id) => (
            <span key={id} className="flex items-center gap-2">
              <Crest w={w} id={id} size={20} />
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{nick(w, id)}</span>
              {id === f.a && <span className="text-[10px] text-ink-3">@</span>}
            </span>
          ))}
          {best && !started && <span className="flex items-center gap-1.5 text-[11px] text-ink-3"><EdgeTag ev={best.o.ev!} /> <span className="truncate">{fill(w, f, best.o.label)} · {best.market.title.replace(/ \(.*\)/, "")}</span></span>}
        </span>
        <span className="grid w-[118px] shrink-0 grid-cols-3 gap-y-1 text-center text-xs">
          {[1, 0].map((i) => (
            <span key={i} className="contents">
              <Num className={ml[i].p >= 0.5 ? "text-accent" : "text-ink-3"}>{`${Math.round(ml[i].p * 100)}`}</Num>
              <Num className="text-ink-2">{`${Math.round((i === 0 ? pl[0].p : pl[2].p) * 100)}`}</Num>
              {i === 1 ? <Num className={tot.p >= 0.5 ? "text-pos" : "text-ink-3"}>{`${Math.round(tot.p * 100)}`}</Num> : <span />}
            </span>
          ))}
        </span>
      </Link>
    </li>
  );
}

function TopEdges({ w, fixtures }: { w: NhlWorld; fixtures: RawFixture[] }) {
  const odds = useOdds();
  const rows = useMemo(() => fixtures.filter((f) => f.t * 1000 > Date.now()).flatMap((f) => nhlEdges(modelFor(w, f)).slice(0, 3).map((e) => ({ f, ...e }))).sort((a, b) => b.o.ev! - a.o.ev!).slice(0, 8), [w, fixtures]);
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
              <Link to={`/nhl/match/${f.id}?tab=markets&m=${market.group}`} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-card-2">
                <span className="flex -space-x-1.5"><Crest w={w} id={f.a} size={20} /><Crest w={w} id={f.h} size={20} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{fill(w, f, o.label)}</span>
                  <span className="block truncate text-xs text-ink-3">{market.title} · {nick(w, f.a)} @ {nick(w, f.h)}</span>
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
