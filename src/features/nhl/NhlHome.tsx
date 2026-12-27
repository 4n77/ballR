import { defaultDay } from "@/lib/schedule";
import { useMemo, useState } from "react";
import { Clock } from "lucide-react";
import { Empty, Num, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { dayKey, ordinal, relTime, timeOnly } from "@/lib/format";
import { cn } from "@/lib/cn";
import { nhlEdges, type NhlOutcome } from "@/data/nhl/model";
import type { NhlWorld } from "@/data/nhl/world";
import type { RawFixture } from "@/data/nhl/types";
import { LiveDot } from "@/features/soccer/match/Live";
import { Crest, abbrOf, fill, modelFor, nick, useNhl } from "./common";
import { AWAY_C, HOME_C } from "@/features/soccer/match/parts";
import { GameCard, EdgesPanel, countdown, type EdgeItem } from "@/features/common/GameCard";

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
  // Opens on the first day with a game not yet under way (20 minutes after the start).
  const firstOpen = useMemo(() => (w ? defaultDay(w.fixtures, (f) => f.t * 1000, (f) => dayKey(iso(f.t), tz)) : null), [w, tz]);
  const active = day ?? firstOpen ?? days[0]?.[0] ?? null;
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
        <div className="grid min-w-0 grid-cols-1 gap-2.5 md:grid-cols-2">
          {list.map((f) => <GameTile key={f.id} w={w} f={f} tz={tz} />)}
        </div>
        <div className="order-first space-y-3 lg:sticky lg:top-3 lg:order-none">
          <EdgesPanel day={edgeItems(w, list)} week={edgeItems(w, w.fixtures)} allHref="/props" />
        </div>
      </div>
      <p className="px-1 text-[11px] leading-snug text-ink-3">
        Win % includes overtime. The feed's books don't price the moneyline, so each team's price is the real draw no bet over 60 minutes (a tie refunds), and the middle row is a tie after 60. Tap a price to save it. Chances blend each team's scoring this season with the bookmakers' 60-minute prices. Edge is the expected return at the typical price, after the margin.
      </p>
    </div>
  );
}

const betOf = (_w: NhlWorld, f: RawFixture, market: { id: string; title: string }, o: NhlOutcome, label: string) =>
  o.book ? { sport: "nhl" as const, game: f.id, t: f.t, market: market.id, marketTitle: market.title, outcome: o.key, label, h: f.h, a: f.a, price: o.book.best, book: o.book.by, p: o.p } : undefined;

const formOf = (w: NhlWorld, team: number) =>
  (w.byTeam.get(team) ?? []).slice(0, 5).reverse().map((g) => {
    const [a, b] = g.h === team ? g.s : [g.s[1], g.s[0]];
    return a > b ? "W" : g.ot ? "O" : "L";
  });

function GameTile({ w, f, tz }: { w: NhlWorld; f: RawFixture; tz: string }) {
  const m = modelFor(w, f);
  const ml = m.markets.find((x) => x.id === "ml")!.outcomes;
  const dnb = m.markets.find((x) => x.id === "dnb")!;
  const tri = m.markets.find((x) => x.id === "1x2")!;
  const pl = m.markets.find((x) => x.id === "pl")!.outcomes;
  const tot = m.markets.find((x) => x.id === "tot")!.outcomes.find((o) => o.key === "over@5.5");
  const best = nhlEdges(m)[0];
  const cd = countdown(f.t);
  const rec = (id: number) => { const r = w.standings.find((x) => x[0] === id); return r ? `${r[2]}-${r[3]}-${r[4]} · ${r[5]} pts · ${ordinal(r[15])} ${w.teams.get(id)?.div ?? ""}` : undefined; };
  const row = (id: number, i: 0 | 1, color: string) => {
    const o = dnb.outcomes[i];
    return { key: String(id), crest: <Crest w={w} id={id} size={22} />, name: nick(w, id), sub: rec(id), form: formOf(w, id), p: ml[i].p, color, bet: betOf(w, f, dnb, o, `${nick(w, id)} (draw no bet, 60 min)`), ev: o.ev };
  };
  const fav = ml[0].p >= ml[1].p ? 0 : 1;
  return (
    <GameCard
      href={`/nhl/match/${f.id}`}
      top={<>
        <Clock size={11} className="shrink-0" />
        <span className="text-ink-2">{timeOnly(iso(f.t), tz)}</span>
        {f.venue && <span className="truncate">· {f.venue}</span>}
      </>}
      status={cd ? <span className="text-accent">{cd}</span> : <span className="inline-flex items-center gap-1 text-warn"><LiveDot /> Started</span>}
      rows={[
        row(f.a, 1, AWAY_C),
        { key: "ot", name: "Tied after 60", p: m.pOT, color: "var(--yellow)", bet: betOf(w, f, tri, tri.outcomes[1], "Tied after 60"), ev: tri.outcomes[1].ev, minor: true },
        row(f.h, 0, HOME_C),
      ]}
      chips={[
        { label: "xG", value: `${m.la.toFixed(1)}-${m.lh.toFixed(1)}` },
        { label: `${abbrOf(w, fav ? f.a : f.h)} -1.5`, value: `${Math.round((fav ? pl[2] : pl[0]).p * 100)}%` },
        ...(tot ? [{ label: "O5.5", value: `${Math.round(tot.p * 100)}%`, tone: tot.p >= 0.55 ? "text-pos" : undefined }] : []),
      ]}
      edge={best && cd ? { label: `${fill(w, f, best.o.label)} · ${best.market.title.replace(/ \(.*\)/, "")}`, ev: best.o.ev! } : null}
    />
  );
}

export function edgeItems(w: NhlWorld, fixtures: RawFixture[]): (EdgeItem & { group: string; t: number })[] {
  return fixtures.filter((f) => f.t * 1000 > Date.now()).flatMap((f) => {
    const m = modelFor(w, f);
    return m.markets.flatMap((mk) => mk.outcomes.filter((o) => o.book && o.ev !== undefined && o.p >= 0.05).map((o) => {
      const label = fill(w, f, o.label).replace(/^Home\b/, nick(w, f.h)).replace(/^Away\b/, nick(w, f.a));
      return {
        key: `${f.id}-${mk.id}-${o.key}`,
        href: `/nhl/match/${f.id}?tab=markets&m=${mk.group}`,
        crests: <><Crest w={w} id={f.a} size={20} /><Crest w={w} id={f.h} size={20} /></>,
        label,
        sub: `${mk.title} · ${nick(w, f.a)} @ ${nick(w, f.h)}`,
        p: o.p, ev: o.ev!, bet: betOf(w, f, mk, o, label)!, group: mk.group, t: f.t,
      };
    }));
  });
}
