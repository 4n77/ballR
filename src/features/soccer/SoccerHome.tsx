import { defaultDay } from "@/lib/schedule";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Bookmark, ChevronLeft, List } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { Empty, Num, PANEL, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { dayKey, ordinal, relTime, timeOnly, whenNext } from "@/lib/format";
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
  const [allOpen, setAllOpen] = useState(false);
  const live = useLiveList();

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

  if (error) return <Empty title="Couldn't load soccer" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-10" /><Skeleton className="h-64" /><Skeleton className="h-64" /></div>;
  if (!w.fixtures.length) return <Empty title="No fixtures soon" body="Covered leagues have no matches in the next two weeks." />;

  const withGames = w.leagues.filter((l) => w.fixtures.some((f) => f.l === l.id));
  // Every covered competition, with when it next plays: the first fixture in the window, else the feed's next kickoff.
  const nextOf = (id: number) => {
    const t = w.fixtures.filter((f) => f.l === id).map((f) => f.t).sort((a, b) => a - b)[0] ?? w.leagues.find((l) => l.id === id)?.next;
    return t ? whenNext(iso(t), tz) : "No games scheduled";
  };
  const leaguesToday = withGames.filter((l) => w.fixtures.some((f) => f.l === l.id && dayKey(iso(f.t), tz) === active));
  const picked = league != null ? w.league.get(league) : null;
  // One league: every fixture it has coming up, by date. Otherwise the chosen day, by league.
  const groups: { key: string; head: ReactNode; list: RawFixture[] }[] = picked
    ? [...new Set(w.fixtures.filter((f) => f.l === picked.id).map((f) => dayKey(iso(f.t), tz)))].map((d) => ({
        key: d,
        head: <span className="text-ink">{new Date(`${d}T12:00:00`).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}</span>,
        list: w.fixtures.filter((f) => f.l === picked.id && dayKey(iso(f.t), tz) === d),
      }))
    : leaguesToday.map((l) => ({
        key: String(l.id),
        head: <button onClick={() => setLeague(l.id)} className="inline-flex min-w-0 items-center gap-2 text-ink hover:text-accent"><LeagueBadge id={l.id} /> <span className="truncate">{l.name}</span> <span className="shrink-0 text-ink-3">{l.country}</span></button>,
        list: list.filter((f) => f.l === l.id),
      }));
  const shown = picked ? w.fixtures.filter((f) => f.l === picked.id) : list;

  return (
    <div className="px-3 pt-3 pb-6">
      <div className="mb-3 flex items-center justify-between gap-3 px-1">
        <h1 className="text-xl text-ink">Soccer</h1>
        <span className="text-xs text-ink-3">updated {relTime(w.generatedAt)}</span>
      </div>

      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[210px_minmax(0,1fr)_340px] [&>*]:min-w-0">
        {/* Every league, like a club's sidebar: tap one to see all its fixtures. */}
        <nav className={cn(PANEL, "hidden overflow-hidden lg:sticky lg:top-3 lg:block")} aria-label="Leagues">
          <div className="border-b border-line px-3 py-2 text-[11px] tracking-wide text-ink-3 uppercase">Leagues</div>
          <ul className="max-h-[calc(100vh-120px)] overflow-y-auto py-1">
            <li><LeagueRow on={league == null} onClick={() => setLeague(null)} label="All matches" /></li>
            {w.leagues.map((l) => (
              <li key={l.id}><LeagueRow on={league === l.id} onClick={() => setLeague(l.id)} icon={<LeagueBadge id={l.id} />} label={l.name} sub={nextOf(l.id)} /></li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-3">
          {picked ? (
            <div className="flex items-center gap-2">
              <button onClick={() => setLeague(null)} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-line-2 px-3 text-xs text-ink-2 hover:text-ink"><ChevronLeft size={14} /> All matches</button>
              <div className="flex min-w-0 items-center gap-2 text-sm text-ink"><LeagueBadge id={picked.id} size={22} /> <span className="truncate">{picked.name}</span></div>
            </div>
          ) : (
            <>
              <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
                {days.map(([d]) => {
                  const date = new Date(`${d}T12:00:00`);
                  return (
                    <button key={d} onClick={() => setDay(d)} aria-pressed={d === active}
                      className={cn("flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-lg border text-xs transition-colors", d === active ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>
                      <span>{date.toLocaleDateString("en-AU", { weekday: "short" })}</span>
                      <span className="text-base leading-tight text-ink">{date.getDate()}</span>
                    </button>
                  );
                })}
              </div>
              {/* Phones: only the leagues playing that day, plus the full list in a sheet. */}
              <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 lg:hidden">
                <button onClick={() => setAllOpen(true)} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-line-2 px-3 text-xs text-ink-2"><List size={13} /> All leagues</button>
                {leaguesToday.map((l) => (
                  <button key={l.id} onClick={() => setLeague(l.id)} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line-2 pr-3 pl-1.5 text-xs text-ink">
                    <LeagueBadge id={l.id} /> {l.name}
                  </button>
                ))}
              </div>
            </>
          )}

          {picked && !groups.length && (
            <div className={cn(PANEL, "px-4 py-6 text-sm text-ink-2")}>
              Next game: <span className="text-ink">{nextOf(picked.id)}</span>. Fixtures show here from two weeks out.
            </div>
          )}
          {groups.map((g) => (
            <section key={g.key} className="space-y-2">
              <h2 className="flex items-center justify-between gap-2 px-1 text-sm">{g.head}</h2>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-1">
                {g.list.map((f) => <FixtureCard key={f.id} w={w} f={f} tz={tz} live={live.data?.get(f.id)} />)}
              </div>
            </section>
          ))}
        </div>

        <div className="order-first space-y-3 lg:sticky lg:top-3 lg:order-none">
          <EdgesPanel day={edgeItems(w, shown)} week={edgeItems(w, w.fixtures)} allHref="/props" />
          <SavedLink />
        </div>
      </div>

      <Sheet open={allOpen} onClose={() => setAllOpen(false)} title="Leagues" subtitle="Tap one for all its fixtures.">
        <ul className="-mx-1">
          {w.leagues.map((l) => (
            <li key={l.id}><LeagueRow on={league === l.id} onClick={() => { setLeague(l.id); setAllOpen(false); }} icon={<LeagueBadge id={l.id} />} label={l.name} sub={nextOf(l.id)} /></li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}

function LeagueBadge({ id, size = 20 }: { id: number; size?: number }) {
  return <img src={leagueLogo(id)} alt="" className="shrink-0 rounded-full bg-white object-contain p-0.5" style={{ width: size, height: size }} />;
}

function LeagueRow({ on, onClick, icon, label, sub }: { on: boolean; onClick: () => void; icon?: ReactNode; label: string; sub?: string }) {
  return (
    <button onClick={onClick} aria-pressed={on}
      className={cn("flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors", on ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-card-2 hover:text-ink")}>
      {icon ?? <span className="h-5 w-5 shrink-0" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{label}</span>
        {sub && <span className="block truncate text-[10px] text-ink-3">{sub}</span>}
      </span>
    </button>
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
        <img src={leagueLogo(f.l)} alt="" className="h-4 w-4 shrink-0 rounded-full bg-white object-contain p-px" />
        <span className="truncate">{w.leagues.find((l) => l.id === f.l)?.name}</span>
        <span className="shrink-0 text-ink-2">· {timeOnly(iso(f.t), tz)}</span>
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
