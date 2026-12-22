import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, Clock } from "lucide-react";
import { Empty, Num, PANEL, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { dayKey, ordinal, relTime, timeOnly } from "@/lib/format";
import { cn } from "@/lib/cn";
import { edges, type Outcome } from "@/data/soccer/markets";
import { leagueLogo, type SoccerWorld } from "@/data/soccer/world";
import type { RawFixture } from "@/data/soccer/types";
import { Crest, clubName, modelFor, useSoccer } from "./common";
import { AWAY_C, HOME_C } from "./match/parts";
import { GameCard, EdgesPanel, countdown, type EdgeItem } from "@/features/common/GameCard";
import { useBets } from "@/store/bets";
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
  if (!w.fixtures.length) return <Empty title="No fixtures soon" body="Covered leagues have no matches in the next two weeks." />;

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
        {w.leagues.map((l) => {
          const today = leaguesToday.some((x) => x.id === l.id);
          const n = w.fixtures.filter((f) => f.l === l.id).length;
          return (
            <button key={l.id} disabled={!n}
              onClick={() => {
                if (league === l.id) return setLeague(null);
                setLeague(l.id);
                if (!today) { const f = w.fixtures.find((x) => x.l === l.id); if (f) setDay(dayKey(iso(f.t), tz)); }
              }}
              className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border pr-3 pl-1.5 text-xs disabled:opacity-40", league === l.id ? "border-accent text-accent" : today ? "border-line-2 text-ink" : "border-line text-ink-3")}>
              <img src={leagueLogo(l.id)} alt="" className="h-5 w-5 rounded-full bg-white object-contain p-0.5" /> {l.name} {n ? <Num className="text-ink-3">{String(n)}</Num> : <span className="text-[10px] text-ink-3">no games</span>}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_380px] [&>*]:min-w-0">
        <div className="min-w-0 space-y-4">
          {w.leagues.filter((l) => list.some((f) => f.l === l.id)).map((l) => (
            <section key={l.id} className="space-y-2">
              <h2 className="flex items-center gap-2 px-1 text-sm text-ink">
                <img src={leagueLogo(l.id)} alt="" className="h-6 w-6 rounded-full bg-white object-contain p-0.5" />
                {l.name}
                <Num className="text-xs text-ink-3">{String(list.filter((f) => f.l === l.id).length)}</Num>
              </h2>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {list.filter((f) => f.l === l.id).map((f) => <FixtureCard key={f.id} w={w} f={f} tz={tz} live={live.data?.get(f.id)} />)}
              </div>
            </section>
          ))}
        </div>
        <div className="order-first space-y-3 lg:sticky lg:top-3 lg:order-none">
          <EdgesPanel day={edgeItems(w, list)} week={edgeItems(w, w.fixtures)} allHref="/props" />
          <SavedLink />
        </div>
      </div>
    </div>
  );
}

const formOf = (w: SoccerWorld, team: number) =>
  (w.byTeam.get(team) ?? []).slice(0, 5).reverse().map((m) => {
    const [a, b] = m.h === team ? m.s : [m.s[1], m.s[0]];
    return a > b ? "W" : a < b ? "L" : "D";
  });
const placeOf = (w: SoccerWorld, league: number, team: number) => {
  const rows = w.standings[league];
  const r = rows?.find((x) => x[0] === team);
  return r ? `${ordinal(r[1])} · ${r[8]} pts` : null;
};

const betOf = (f: RawFixture, market: { id: string; title: string }, o: Outcome) =>
  o.book ? { sport: "soccer" as const, game: f.id, t: f.t, market: market.id, marketTitle: market.title, outcome: o.key, label: o.label, h: f.h, a: f.a, price: o.book.best, book: o.book.by, p: o.p } : undefined;

/** One fixture as a card: win chances with real prices beside each side, and key numbers below. */
export function FixtureCard({ w, f, tz, live }: { w: SoccerWorld; f: RawFixture; tz: string; live?: LiveState }) {
  const m = modelFor(w, f);
  const mk = m.markets.find((x) => x.id === "1x2")!;
  const [H, D, A] = mk.outcomes;
  const o25 = m.markets.find((x) => x.id === "goals")?.outcomes.find((o) => o.key === "over@2.5");
  const btts = m.markets.find((x) => x.id === "btts")?.outcomes[0];
  const best = edges(m)[0];
  const cd = countdown(f.t);
  const name = (id: number) => clubName(w.teams.get(id)?.name ?? "");
  const scored = live && (live.live || live.finished);
  return (
    <GameCard
      href={`/soccer/match/${f.id}${live?.live ? "?tab=live" : ""}`}
      top={<>
        <Clock size={11} className="shrink-0" />
        <span className="text-ink-2">{timeOnly(iso(f.t), tz)}</span>
        {f.round && <span className="truncate">· {f.round.replace(/^Regular season · /, "")}</span>}
      </>}
      status={live?.live ? <span className="inline-flex items-center gap-1 text-neg"><LiveDot /> <Num>{`${live.minute}'`}</Num></span>
        : live?.finished ? <span className="text-ink-2">FT</span>
        : cd ? <span className="text-accent">{cd}</span> : <span className="text-warn">Started</span>}
      rows={[
        { key: "h", crest: <Crest w={w} id={f.h} size={22} />, name: name(f.h), sub: placeOf(w, f.l, f.h) ?? undefined, form: formOf(w, f.h), p: H.p, color: HOME_C, bet: betOf(f, mk, H), ev: H.ev, score: scored ? live!.score[0] : null },
        { key: "d", name: "Draw", p: D.p, color: "var(--text-3)", bet: betOf(f, mk, D), ev: D.ev, minor: true },
        { key: "a", crest: <Crest w={w} id={f.a} size={22} />, name: name(f.a), sub: placeOf(w, f.l, f.a) ?? undefined, form: formOf(w, f.a), p: A.p, color: AWAY_C, bet: betOf(f, mk, A), ev: A.ev, score: scored ? live!.score[1] : null },
      ]}
      chips={[
        { label: "xG", value: `${m.lh.toFixed(1)}-${m.la.toFixed(1)}` },
        ...(o25 ? [{ label: "O2.5", value: `${Math.round(o25.p * 100)}%`, tone: o25.p >= 0.55 ? "text-pos" : undefined }] : []),
        ...(btts ? [{ label: "BTTS", value: `${Math.round(btts.p * 100)}%`, tone: btts.p >= 0.55 ? "text-pos" : undefined }] : []),
        { label: "Corners", value: (m.ch + m.ca).toFixed(1) },
      ]}
      edge={best && cd ? { label: `${best.o.label}${best.market.id === "1x2" ? "" : ` · ${best.market.title}`}`, ev: best.o.ev! } : null}
    />
  );
}

/** Every priced outcome in these fixtures, for the edges panel. */
export function edgeItems(w: SoccerWorld, fixtures: RawFixture[]): (EdgeItem & { group: string; t: number })[] {
  const name = (id: number) => clubName(w.teams.get(id)?.name ?? "");
  return fixtures.filter((f) => f.t * 1000 > Date.now()).flatMap((f) => {
    const m = modelFor(w, f);
    return m.markets.flatMap((mk) => mk.outcomes.filter((o) => o.book && o.ev !== undefined && o.p >= 0.05).map((o) => ({
      key: `${f.id}-${mk.id}-${o.key}`,
      href: `/soccer/match/${f.id}?tab=markets&m=${mk.group}`,
      crests: <><Crest w={w} id={f.h} size={20} /><Crest w={w} id={f.a} size={20} /></>,
      label: o.label,
      sub: `${mk.title} · ${name(f.h)} v ${name(f.a)}`,
      p: o.p, ev: o.ev!, bet: betOf(f, mk, o)!, group: mk.group, t: f.t,
    })));
  });
}

function SavedLink() {
  const n = useBets((s) => s.bets.filter((b) => b.sport === "soccer").length);
  return (
    <Link to="/saved" className={cn(PANEL, "flex items-center gap-2.5 px-3.5 py-3 hover:border-line-2")}>
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent"><Bookmark size={15} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink">Saved bets <Num className="text-accent">{String(n)}</Num></span>
        <span className="block text-[11px] text-ink-3">Tap any price to save it. Track it against the market here.</span>
      </span>
    </Link>
  );
}
