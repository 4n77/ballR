import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ChevronDown, ChevronRight } from "lucide-react";
import { Empty, Num, Skeleton } from "@/components/ui";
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

const TOP = 8;

/** A plain link row: accent bar, title, one line of detail. */
function LinkRow({ title, sub, onClick, to, accent }: { title: string; sub: string; onClick?: () => void; to?: string; accent?: boolean }) {
  const body = (
    <>
      <span className={cn("h-7 w-1 shrink-0", accent ? "bg-accent" : "bg-ink-3")} />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] text-ink">{title}</span>
        <span className="block truncate text-xs text-ink-3">{sub}</span>
      </span>
      <ChevronRight size={16} className="text-ink-3 transition-transform group-hover:translate-x-0.5" />
    </>
  );
  const cls = "group flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left transition-colors hover:bg-card";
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

      <div className="flex items-center justify-between gap-3 px-4 pt-3 text-xs text-ink-3">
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

      <section className="pt-4">
        <div className="flex items-baseline justify-between px-4">
          <h1 className="text-2xl text-ink">
            Top {market === "multi" ? "" : `${statName} `}{sideWord}
          </h1>
          <Link to="/props" className="inline-flex items-center gap-1 text-sm text-ink-3 hover:text-accent">
            All {statName} <ArrowRight size={14} />
          </Link>
        </div>
        <div className="flex items-center gap-2 pt-3 pr-4 pb-3">
          <div className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto pl-4" role="radiogroup" aria-label="Sort">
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
          <SideToggle />
        </div>
        {top.length === 0 ? (
          <Empty title="Nothing here yet" body="No prop matches this stat and day. Try another stat, sort or day." />
        ) : (
          <div className="border-t border-line lg:grid lg:grid-cols-2 lg:[&>*:nth-child(odd)]:border-r">
            {top.map((p) => <PropCard key={p.id} prop={p} slate={slate} market={byId[p.marketId]} />)}
          </div>
        )}
      </section>

      <section className="pt-8">
        <LinkRow accent title="Cheat sheet" sub="Best overs, unders, hot streaks and soft matchups" onClick={() => open("cheatsheet")} />
        <LinkRow title="Defence vs position" sub="All 30 teams by position or play style" to={`/${slate.sport}/dvp`} />
      </section>

      <section className="pt-8">
        <h2 className="px-4 pb-3 text-xl text-ink">Games <span className="text-sm text-ink-3">{viewing}</span></h2>
        <ul className="grid grid-cols-1 border-t border-line sm:grid-cols-2 lg:grid-cols-3">
          {sched.games.map((g) => (
            <li key={g.id} className="border-b border-line sm:odd:border-r lg:border-r">
              <button
                onClick={() => { setGames([g.id]); nav("/props"); }}
                className="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-card"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-base text-ink">
                    <TeamLogo team={slate.teams[g.awayId]} size={20} /> {slate.teams[g.awayId].abbr} <span className="text-ink-3">@</span> <TeamLogo team={slate.teams[g.homeId]} size={20} /> {slate.teams[g.homeId].abbr}
                  </div>
                  <div className="truncate text-xs text-ink-3">{tipOff(g.startsAt, tz)} · {propCount.get(g.id) ?? 0} props</div>
                </div>
                <ArrowRight size={16} className="text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="px-4 pt-8">
        <h2 className="text-xl text-ink">Next up</h2>
        <p className="mt-1 text-sm text-ink-3">The same board for more sports. Not live yet.</p>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          {SPORTS.filter((s) => s.status === "soon").map((s) => (
            <span key={s.id} aria-disabled className="text-base text-ink-3">{s.short}</span>
          ))}
        </div>
      </section>

      <CheatSheet slate={slate} />
      <GamesSheet slate={slate} />
      <MarketsSheet />
    </div>
  );
}
