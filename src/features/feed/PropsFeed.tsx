import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown, ChevronDown, ChevronRight, ClipboardList, LayoutList, Rows3, Settings2, SlidersHorizontal } from "lucide-react";
import { UnderlineTabs } from "@/components/Tabs";
import { Button, Empty, IconButton, Pill, Skeleton } from "@/components/ui";
import { useMarkets, useSlate } from "@/data/hooks";
import { useFeed } from "@/store/feed";
import { useSettings, useTimeZone } from "@/store/settings";
import { useUi } from "@/store/ui";
import { PropCard } from "./PropCard";
import { useFeedProps } from "./useFeedProps";
import { CheatSheet, FilterSheet, GamesSheet, SortSheet } from "./FeedSheets";
import { MarketsSheet } from "./MarketsSheet";
import { cn } from "@/lib/cn";
import type { Slate } from "@/data/types";

const PAGE = 24;

export function CheatSheetBanner({ slate }: { slate: Slate }) {
  const open = useUi((s) => s.open);
  const tz = useTimeZone();
  const first = slate.games[0]?.startsAt ?? slate.generatedAt;
  const badge = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: tz }).format(new Date(first)).toUpperCase();
  return (
    <button
      onClick={() => open("cheatsheet")}
      className="flex w-full items-center gap-3 rounded-lg border border-line bg-card p-3 text-left transition-colors hover:border-line-2"
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-md bg-card-2 text-ink-2">
        <ClipboardList size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="text-base text-ink">NBA cheat sheet</span>
          <span className="rounded-[4px] bg-accent px-1.5 text-[10px] leading-[18px] text-accent-ink">{badge}</span>
        </span>
        <span className="block truncate text-sm text-ink-3">Best overs, unders, streaks and soft matchups</span>
      </span>
      <ChevronRight size={18} className="text-ink-3" />
    </button>
  );
}

function FeedSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 px-4 lg:grid-cols-2">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="rounded-lg border border-line bg-card p-4">
          <div className="flex gap-3">
            <Skeleton className="h-11 w-11 rounded-full" />
            <div className="flex-1 space-y-2"><Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-28" /></div>
          </div>
          <Skeleton className="mt-4 h-9" />
          <Skeleton className="mt-3 h-11" />
        </div>
      ))}
    </div>
  );
}

export function PropsFeed() {
  const { data: slate, loading, error } = useSlate();
  const { visible, byId } = useMarkets();
  const { market, setMarket, games, sort } = useFeed();
  const open = useUi((s) => s.open);
  const view = useSettings((s) => s.view);
  const setView = useSettings((s) => s.setView);
  const props = useFeedProps(slate);
  const [limit, setLimit] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);
  const { minHits, grades, lean } = useFeed();
  const filters = (minHits ? 1 : 0) + (grades.length ? 1 : 0) + (lean !== "any" ? 1 : 0);

  useEffect(() => setLimit(PAGE), [market, games, sort, minHits, grades, lean]);
  useEffect(() => {
    if (market !== "multi" && !visible.some((m) => m.id === market)) setMarket("multi");
  }, [visible, market, setMarket]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setLimit((l) => l + PAGE), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [props.length]);

  const tabs = useMemo(
    () => [{ value: "multi", label: <span className="inline-flex items-center gap-1">Multi market · {visible.length}</span> }, ...visible.map((m) => ({ value: m.id, label: m.label }))],
    [visible],
  );

  if (error) return <Empty title="Couldn't load the slate" body={error.message} />;

  return (
    <div>
      <div className="sticky top-14 z-20 bg-bg">
        <UnderlineTabs
          value={market}
          onChange={setMarket}
          items={tabs}
          trailing={
            <IconButton label="Customise markets" onClick={() => open("markets")}>
              <Settings2 size={18} />
            </IconButton>
          }
        />
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4 py-3">
          <Pill onClick={() => open("games")} active={games.length > 0}>
            {games.length ? `${games.length} of ${slate?.games.length ?? 0} games` : `${slate?.games.length ?? 0} games`}
            <ChevronDown size={14} className="opacity-60" />
          </Pill>
          <Pill onClick={() => open("filter")} active={filters > 0}>
            <SlidersHorizontal size={14} /> Filter{filters ? ` · ${filters}` : ""}
          </Pill>
          <div className="flex-1" />
          <Pill onClick={() => open("sort")}>
            <ArrowUpDown size={14} /> Sort
          </Pill>
          <div className="flex shrink-0 rounded-md border border-line bg-card p-0.5">
            {(["card", "compact"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                aria-label={v === "card" ? "Card view" : "List view"}
                aria-pressed={view === v}
                className={cn("flex h-8 w-8 items-center justify-center rounded-[5px]", view === v ? "bg-card-3 text-ink" : "text-ink-3")}
              >
                {v === "card" ? <Rows3 size={16} /> : <LayoutList size={16} />}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading || !slate ? (
        <FeedSkeleton />
      ) : (
        <>
          <div className="px-4 pb-3">
            <CheatSheetBanner slate={slate} />
          </div>
          <div className="flex items-center justify-between px-4 pb-2 text-xs text-ink-3">
            <span>{props.length.toLocaleString("en-AU")} props</span>
            {slate.source === "sample" && <span className="rounded-[4px] border border-line px-1.5 py-0.5">Sample data</span>}
          </div>
          {props.length === 0 ? (
            <Empty
              title="No props match"
              body="Try clearing filters or picking more games."
              action={<Button onClick={() => { useFeed.getState().resetFilters(); useFeed.getState().setGames([]); }}>Clear filters</Button>}
            />
          ) : view === "compact" ? (
            <div className="mx-4 overflow-hidden rounded-lg border border-line bg-card">
              {props.slice(0, limit).map((p) => (
                <PropCard key={p.id} prop={p} slate={slate} market={byId[p.marketId]} />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 px-4 lg:grid-cols-2">
              {props.slice(0, limit).map((p) => (
                <PropCard key={p.id} prop={p} slate={slate} market={byId[p.marketId]} />
              ))}
            </div>
          )}
          {limit < props.length && <div ref={sentinel} className="h-10" />}
          <MarketsSheet />
          <FilterSheet count={props.length} />
          <SortSheet />
          <GamesSheet slate={slate} />
          <CheatSheet slate={slate} />
        </>
      )}
    </div>
  );
}
