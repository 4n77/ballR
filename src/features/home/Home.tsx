import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Empty, Num, Skeleton } from "@/components/ui";
import { useMarkets, useSlate } from "@/data/hooks";
import { useFeed } from "@/store/feed";
import { useTimeZone } from "@/store/settings";
import { SPORTS } from "@/data/sports";
import { relTime, tipOff } from "@/lib/format";
import { CheatSheetBanner } from "../feed/PropsFeed";
import { TeamLogo } from "@/components/media";
import { CheatSheet } from "../feed/FeedSheets";
import { BoardHeader, PropCard } from "../feed/PropCard";

export function Home() {
  const { data: slate, loading, error } = useSlate();
  const { visible, byId } = useMarkets();
  const tz = useTimeZone();
  const nav = useNavigate();
  const setGames = useFeed((s) => s.setGames);
  const setMarket = useFeed((s) => s.setMarket);

  const top = useMemo(() => {
    if (!slate) return [];
    const vis = new Set(visible.map((m) => m.id));
    const seen = new Set<string>();
    return slate.props
      .filter((p) => vis.has(p.marketId) && byId[p.marketId].kind === "ou" && p.lean === "over" && p.rates.l10 >= 0.7)
      .sort((a, b) => b.edge - a.edge)
      .filter((p) => (seen.has(p.playerId) ? false : (seen.add(p.playerId), true)))
      .slice(0, 6);
  }, [slate, visible, byId]);

  const propCount = useMemo(() => {
    const m = new Map<string, number>();
    slate?.props.forEach((p) => m.set(p.gameId, (m.get(p.gameId) ?? 0) + 1));
    return m;
  }, [slate]);

  const withLines = useMemo(() => new Set(slate?.props.map((p) => p.playerId)).size, [slate]);

  if (error) return <Empty title="Couldn't load the slate" body={error.message} />;
  if (loading || !slate) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  const today = new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(new Date());

  return (
    <div>
      <section className="px-4 pt-7 pb-6">
        <p className="text-sm text-ink-3">{today}</p>
        <h1 className="mt-1 text-[40px] leading-[1.05] tracking-[-0.01em] text-ink sm:text-[52px]">
          <Num>{String(slate.games.length)}</Num> games.{" "}
          <span className="text-ink-3"><Num>{slate.props.length.toLocaleString("en-AU")}</Num> props.</span>
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-3">
          <span><Num>{String(withLines)}</Num> players with lines</span>
          <span>{slate.season} box scores · updated {relTime(slate.generatedAt)}</span>
        </div>
      </section>

      <CheatSheetBanner slate={slate} />
      <Link to={`/${slate.sport}/dvp`} className="group flex w-full items-center gap-4 border-b border-line px-4 py-3.5 transition-colors hover:bg-card">
        <span className="h-8 w-1 shrink-0 bg-ink-3" />
        <span className="min-w-0 flex-1">
          <span className="block text-base text-ink">Defence vs position</span>
          <span className="block truncate text-sm text-ink-3">All 30 teams by position or play style, season, L10 and L5</span>
        </span>
        <ArrowRight size={16} className="text-ink-3 transition-transform group-hover:translate-x-0.5" />
      </Link>

      <section className="pt-8">
        <div className="flex items-baseline justify-between px-4 pb-3">
          <h2 className="text-2xl text-ink">Strongest overs</h2>
          <Link to="/props" className="inline-flex items-center gap-1 text-sm text-ink-3 hover:text-accent">
            Full board <ArrowRight size={14} />
          </Link>
        </div>
        {top.length === 0 ? (
          <Empty title="Nothing stands out yet" body="No over has the model and the last 10 games in agreement." />
        ) : (
          <div className="border-t border-line">
            <BoardHeader />
            {top.map((p) => <PropCard key={p.id} prop={p} slate={slate} market={byId[p.marketId]} />)}
          </div>
        )}
      </section>

      <section className="pt-10">
        <h2 className="px-4 pb-3 text-2xl text-ink">Games</h2>
        <ul className="grid grid-cols-1 border-t border-line sm:grid-cols-2 lg:grid-cols-3">
          {slate.games.map((g) => (
            <li key={g.id} className="border-b border-line sm:odd:border-r lg:border-r">
              <button
                onClick={() => { setGames([g.id]); setMarket("multi"); nav("/props"); }}
                className="group flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-card"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-lg text-ink">
                    <TeamLogo team={slate.teams[g.awayId]} size={22} /> {slate.teams[g.awayId].abbr} <span className="text-ink-3">@</span> <TeamLogo team={slate.teams[g.homeId]} size={22} /> {slate.teams[g.homeId].abbr}
                  </div>
                  <div className="truncate text-xs text-ink-3">{tipOff(g.startsAt, tz)} · {propCount.get(g.id) ?? 0} props</div>
                </div>
                <ArrowRight size={16} className="text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="px-4 pt-10">
        <h2 className="text-2xl text-ink">Next up</h2>
        <p className="mt-1 text-sm text-ink-3">The same board for more sports. Not live yet.</p>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          {SPORTS.filter((s) => s.status === "soon").map((s) => (
            <span key={s.id} aria-disabled className="text-lg text-ink-3">
              {s.short}
            </span>
          ))}
        </div>
      </section>

      <CheatSheet slate={slate} />
    </div>
  );
}
