import { useMemo, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ChevronDown, Shield, Zap } from "lucide-react";
import { Empty, Num, PANEL, Skeleton } from "@/components/ui";
import { useMarkets, useSlate } from "@/data/hooks";
import { useFeed } from "@/store/feed";
import { useTimeZone } from "@/store/settings";
import { useUi } from "@/store/ui";
import { useSide } from "@/store/side";
import { SPORTS } from "@/data/sports";
import { relTime, tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import { TeamLogo } from "@/components/media";
import { CheatSheet, GamesSheet } from "../feed/FeedSheets";
import { MarketsSheet } from "../feed/MarketsSheet";
import { MarketTabs } from "../feed/MarketTabs";
import { PropCard } from "../feed/PropCard";
import { SideToggle } from "../feed/PropsFeed";
import { SORTS, sortProps } from "../feed/useFeedProps";
import { useSchedule } from "../feed/useSchedule";

const TOP = 6;

/** A small square-ish link tile: icon, title, one short line. */
function Tile({ icon, title, sub, onClick, to, accent }: { icon: ReactNode; title: string; sub: string; onClick?: () => void; to?: string; accent?: boolean }) {
  const body = (
    <>
      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", accent ? "bg-accent-soft text-accent" : "bg-card-3 text-ink-2")}>{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-sm text-ink">{title}</span>
        <span className="block truncate text-[11px] text-ink-3">{sub}</span>
      </span>
    </>
  );
  const cls = cn(PANEL, "flex items-center gap-2.5 px-3 py-3 text-left transition-colors hover:border-accent");
  return to ? <Link to={to} className={cls}>{body}</Link> : <button onClick={onClick} className={cls}>{body}</button>;
}

export function Home() {
  const { data: slate, loading, error } = useSlate();
  const { visible, byId } = useMarkets();
  const tz = useTimeZone();
  const nav = useNavigate();
  const open = useUi((s) => s.open);
  const market = useFeed((s) => s.market);
  const setGames = useFeed((s) => s.setGames);
  const sort = useFeed((s) => s.sort);
  const setSort = useFeed((s) => s.setSort);
  const side = useSide((s) => s.side);
  const sched = useSchedule(slate);

  // Best props for the day in view, one per player, in the stat picked on the bar and the sort picked below.
  const top = useMemo(() => {
    if (!slate) return [];
    const allowed = new Set(market === "multi" ? visible.filter((m) => m.kind === "ou").map((m) => m.id) : [market]);
    const seen = new Set<string>();
    const pool = slate.props.filter((p) =>
      sched.gameIds.has(p.gameId) && allowed.has(p.marketId) && (sort !== "edge" || byId[p.marketId].kind !== "ou" || p.lean === side));
    return sortProps(pool, sort, slate, side)
      .filter((p) => (seen.has(p.playerId) ? false : (seen.add(p.playerId), true)))
      .slice(0, TOP);
  }, [slate, visible, byId, market, sched.gameIds, sort, side]);

  const propCount = useMemo(() => {
    const m = new Map<string, number>();
    slate?.props.forEach((p) => m.set(p.gameId, (m.get(p.gameId) ?? 0) + 1));
    return m;
  }, [slate]);

  if (error) return <Empty title="Couldn't load the slate" body={error.message} />;
  if (loading || !slate) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-10" />
        <Skeleton className="h-14" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  const viewing = sched.label;
  const dayProps = sched.games.reduce((n, g) => n + (propCount.get(g.id) ?? 0), 0);
  const statName = market === "multi" ? "props" : byId[market]?.label.toLowerCase() ?? "props";
  const sideWord = byId[market]?.kind === "yesno" ? (side === "over" ? "yes" : "no") : side === "over" ? "overs" : "unders";

  return (
    <div>
      <div className="sticky top-14 z-20 bg-bg">
        <MarketTabs />
      </div>

      <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-3 text-xs text-ink-3">
        <button
          onClick={() => open("games")}
          className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-line-2 px-3 text-sm text-ink-2 hover:text-ink"
          aria-label="Pick games"
        >
          <span><Num>{String(sched.games.length)}</Num> games</span> <ChevronDown size={14} className="opacity-60" />
        </button>
        <span className="text-right">
          {viewing} · <Num>{dayProps.toLocaleString("en-AU")}</Num> props
          <span className="block">updated {relTime(slate.generatedAt)}</span>
        </span>
      </div>

      <div className="space-y-3 px-3 pb-6">
        {/* Top props */}
        <section className={PANEL}>
          <div className="flex items-center justify-between gap-3 px-3.5 pt-3">
            <h1 className="text-lg text-ink">
              Top {market === "multi" ? "" : `${statName} `}{sideWord}
            </h1>
            <Link to="/props" className="inline-flex items-center gap-1 text-sm text-ink-3 hover:text-accent">
              All <ArrowRight size={14} />
            </Link>
          </div>
          <div className="flex items-center gap-2 pt-2.5 pr-3.5 pb-3">
            <div className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto pl-3.5" role="radiogroup" aria-label="Sort">
              {SORTS.filter((s) => s.value !== "name" && s.value !== "time").map((s) => (
                <button
                  key={s.value}
                  role="radio"
                  aria-checked={sort === s.value}
                  onClick={() => setSort(s.value)}
                  title={s.hint}
                  className={cn(
                    "h-8 shrink-0 rounded-[6px] border px-2.5 text-xs transition-colors",
                    sort === s.value ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2 hover:text-ink",
                  )}
                >
                  {s.short}
                </button>
              ))}
            </div>
            <SideToggle compact />
          </div>
          {top.length === 0 ? (
            <Empty title="Nothing here yet" body="No prop matches this stat. Try another stat, sort or game." />
          ) : (
            <div className="border-t border-line [&>*:last-child]:border-b-0 lg:grid lg:grid-cols-2 lg:[&>*:nth-child(odd)]:border-r lg:[&>*:nth-last-child(2):nth-child(odd)]:border-b-0">
              {top.map((p) => <PropCard key={p.id} prop={p} slate={slate} market={byId[p.marketId]} />)}
            </div>
          )}
        </section>

        {/* Tools */}
        <div className="grid grid-cols-2 gap-3">
          <Tile icon={<Zap size={16} />} title="Cheat sheet" sub="Best picks" accent onClick={() => open("cheatsheet")} />
          <Tile icon={<Shield size={16} />} title="Defence v pos" sub="All 30 teams" to={`/${slate.sport}/dvp`} />
        </div>

        {/* Games: a sideways strip of small tiles */}
        <section className={PANEL}>
          <div className="flex items-baseline justify-between gap-3 px-3.5 pt-3">
            <h2 className="text-sm text-ink-2">Games</h2>
            <span className="text-xs text-ink-3">{viewing}</span>
          </div>
          <ul className="no-scrollbar flex snap-x gap-2 overflow-x-auto p-3.5">
            {sched.games.map((g) => (
              <li key={g.id} className="shrink-0 snap-start">
                <button
                  onClick={() => { setGames([g.id]); nav("/props"); }}
                  className="flex w-[124px] flex-col gap-1.5 rounded-lg border border-line bg-card-2 px-2.5 py-2 text-left transition-colors hover:border-accent"
                >
                  <span className="flex items-center gap-1.5 text-sm text-ink">
                    <TeamLogo team={slate.teams[g.awayId]} size={18} /> {slate.teams[g.awayId].abbr}
                  </span>
                  <span className="flex items-center gap-1.5 text-sm text-ink">
                    <TeamLogo team={slate.teams[g.homeId]} size={18} /> {slate.teams[g.homeId].abbr}
                  </span>
                  <span className="truncate text-[11px] text-ink-3">{tipOff(g.startsAt, tz)} · <Num>{String(propCount.get(g.id) ?? 0)}</Num></span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* More sports */}
        <section className={cn(PANEL, "flex items-center gap-3 px-3.5 py-3")}>
          <span className="shrink-0 text-xs text-ink-3">Coming soon</span>
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
            {SPORTS.filter((s) => s.status === "soon").map((s) => (
              <span key={s.id} aria-disabled className="shrink-0 rounded-full border border-line px-2.5 py-1 text-xs text-ink-3">{s.short}</span>
            ))}
          </div>
        </section>
      </div>

      <CheatSheet slate={slate} />
      <GamesSheet slate={slate} />
      <MarketsSheet />
    </div>
  );
}
