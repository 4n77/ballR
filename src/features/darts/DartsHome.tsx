import { defaultDay } from "@/lib/schedule";
import { useMemo, useState } from "react";
import { Clock } from "lucide-react";
import { Empty, Num, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { dayKey, relTime, timeOnly } from "@/lib/format";
import { cn } from "@/lib/cn";
import { tourOf, type DartsWorld, type RawFixture } from "@/data/darts/world";
import { LiveDot } from "@/features/soccer/match/Live";
import { GameCard, EdgesPanel, countdown, type EdgeItem } from "@/features/common/GameCard";
import { P1_C, P2_C, PlayerBadge, betOf, fill, formLetters, modelFor, nameOf, useDarts } from "./common";

const iso = (t: number) => new Date(t * 1000).toISOString();

/** Matches by day and event: each player's win chance, the best real price, and the averages. */
export function DartsHome() {
  const { data: w, loading, error } = useDarts();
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
  const byTour = useMemo(() => {
    const m = new Map<string, RawFixture[]>();
    if (w) for (const f of list) { const k = tourOf(w, f) || "Darts"; m.set(k, [...(m.get(k) ?? []), f]); }
    return [...m.entries()];
  }, [w, list]);

  if (error) return <Empty title="Couldn't load darts" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-10" /><Skeleton className="h-64" /></div>;
  if (!w.fixtures.length) return <Empty title="No darts this week" body="The darts calendar runs event by event, so quiet weeks happen. Matches show here a week out." />;

  return (
    <div className="space-y-3 px-3 pt-3 pb-6">
      <div className="flex items-center justify-between gap-3 px-1">
        <h1 className="text-xl text-ink">Darts 🎯</h1>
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
        <div className="space-y-3">
          {byTour.map(([tour, fs]) => (
            <section key={tour}>
              <h2 className="mb-1.5 px-1 text-xs text-ink-3">{tour}</h2>
              <div className="grid min-w-0 grid-cols-1 gap-2.5 md:grid-cols-2">
                {fs.map((f) => <MatchTile key={f.id} w={w} f={f} tz={tz} />)}
              </div>
            </section>
          ))}
        </div>
        <div className="order-first space-y-3 lg:sticky lg:top-3 lg:order-none">
          <EdgesPanel day={edgeItems(w, list)} week={edgeItems(w, w.fixtures)} allHref="/props" />
        </div>
      </div>
      <p className="px-1 text-[11px] leading-snug text-ink-3">
        Win chances blend the bookmakers' prices (margin removed), an ELO rating and the two players' recent averages. Tap a price to save it. Edge is the expected return at the typical price.
      </p>
    </div>
  );
}

function MatchTile({ w, f, tz }: { w: DartsWorld; f: RawFixture; tz: string }) {
  const m = modelFor(w, f);
  const ml = m.markets.find((x) => x.id === "ml")!;
  const cd = countdown(f.t);
  const done = f.st === "finished" || f.st === "walkover";
  const row = (i: 0 | 1) => {
    const id = f.p[i], p = w.players.get(id), o = ml.outcomes[i];
    const sub = [p?.rk ? `#${p.rk}` : null, p?.elo ? `ELO ${Math.round(p.elo)}` : null, `avg ${m.forms[i].avg.toFixed(1)}`].filter(Boolean).join(" · ");
    return {
      key: String(id), crest: <PlayerBadge w={w} id={id} size={24} color={i === 0 ? P1_C : P2_C} />, name: nameOf(w, id), sub,
      form: formLetters(w, id, done ? f.t : Infinity), p: o.p, color: i === 0 ? P1_C : P2_C,
      bet: o.book && !done ? betOf(w, f, ml, o) : undefined, ev: o.ev, score: f.sc ? f.sc[i] : null,
    };
  };
  const t180 = m.markets.find((x) => x.id === "t180")!.outcomes;
  const mid = t180[Math.floor(t180.length / 4) * 2];
  return (
    <GameCard
      href={`/darts/match/${f.id}`}
      top={<>
        <Clock size={11} className="shrink-0" />
        <span className="text-ink-2">{timeOnly(iso(f.t), tz)}</span>
        {f.rd && <span className="truncate">· {f.rd}</span>}
      </>}
      status={done ? <span className="text-ink-3">Final</span> : f.st === "live" ? <span className="inline-flex items-center gap-1 text-warn"><LiveDot /> Live</span> : cd ? <span className="text-accent">{cd}</span> : <span className="text-ink-3">Due</span>}
      rows={[row(0), row(1)]}
      chips={[
        { label: "Format", value: m.fm.sets ? `Bo${f.bs} sets` : `Bo${f.bl ?? 11} legs` },
        ...(mid ? [{ label: `180s O${mid.line}`, value: `${Math.round(mid.p * 100)}%` }] : []),
        { label: "Legs", value: `~${Math.round(m.expLegs)}` },
      ]}
      edge={null}
    />
  );
}

export function edgeItems(w: DartsWorld, fixtures: RawFixture[]): (EdgeItem & { t: number })[] {
  return fixtures.filter((f) => f.t * 1000 > Date.now() && f.st === "scheduled").flatMap((f) => {
    const m = modelFor(w, f);
    return m.markets.flatMap((mk) => mk.outcomes.filter((o) => o.book && o.ev !== undefined).map((o) => ({
      key: `${f.id}-${mk.id}-${o.key}`,
      href: `/darts/match/${f.id}?tab=markets`,
      crests: <><PlayerBadge w={w} id={f.p[0]} size={20} /><PlayerBadge w={w} id={f.p[1]} size={20} /></>,
      label: fill(w, f, o.label),
      sub: `${fill(w, f, mk.title)} · ${nameOf(w, f.p[0])} v ${nameOf(w, f.p[1])}`,
      p: o.p, ev: o.ev!, bet: betOf(w, f, mk, o), t: f.t,
    })));
  });
}
