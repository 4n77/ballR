import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { WEATHER_LABEL } from "./FeedSheets";
import { ArrowUpDown, Check, ChevronDown, ChevronRight, LayoutList, SlidersHorizontal, Table2, X, Zap } from "lucide-react";
import { Button, Empty, IconButton, Num, PANEL, Pill, Skeleton } from "@/components/ui";
import { useMarkets, useSlate } from "@/data/hooks";
import { EMPTY_FEED_FILTERS, filterCount, useFeed } from "@/store/feed";
import { PropTable } from "./PropTable";
import { useSide } from "@/store/side";
import { cn } from "@/lib/cn";
import { SORTS } from "./useFeedProps";
import { useUi } from "@/store/ui";
import { PropCard } from "./PropCard";
import { useFeedProps } from "./useFeedProps";
import { CheatSheet, FilterSheet, GamesSheet, SortSheet } from "./FeedSheets";
import { MarketsSheet } from "./MarketsSheet";
import { MarketTabs } from "./MarketTabs";
import { useSchedule } from "./useSchedule";
import type { Slate } from "@/data/types";

const PAGE = 24;

export function CheatSheetBanner({ slate }: { slate: Slate }) {
  const open = useUi((s) => s.open);
  const s = useSchedule(slate);
  const day = s.label;
  return (
    <button
      onClick={() => open("cheatsheet")}
      className="group mx-3 flex w-[calc(100%-1.5rem)] items-center gap-3 rounded-xl border border-line bg-card px-3.5 py-2.5 text-left transition-colors hover:border-accent"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent"><Zap size={16} /></span>
      <span className="min-w-0 flex-1 truncate text-sm text-ink">Cheat sheet <span className="text-ink-3">· {day}</span></span>
      <ChevronRight size={16} className="text-ink-3 transition-transform group-hover:translate-x-0.5" />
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
  const { byId } = useMarkets();
  const feed = useFeed();
  const { market, games, sort, view, setView } = feed;
  const open = useUi((s) => s.open);
  const props = useFeedProps(slate);
  const sched = useSchedule(slate);
  const [limit, setLimit] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);
  const filters = filterCount(feed);
  // Table view is for wider screens; phones always get cards.
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 640px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEffect(() => setLimit(PAGE), [market, games, sort, props.length]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setLimit((l) => l + PAGE), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [props.length]);


  if (error) return <Empty title="Couldn't load the slate" body={error.message} />;

  return (
    <div>
      <div className="sticky top-14 z-20 bg-bg">
        <MarketTabs />
        <div className="flex items-center gap-2 py-2.5 pr-4">
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pl-4">
          <Pill onClick={() => open("games")} active={!sched.isDefault} aria-label="Pick games">
            <span><Num>{String(sched.games.length)}</Num> games</span>
            <ChevronDown size={14} className="opacity-60" />
          </Pill>
          <Pill onClick={() => open("filter")} active={filters > 0} aria-label="Filter">
            <SlidersHorizontal size={14} /> <span className="hidden sm:inline">Filter</span>{filters ? <Num>{String(filters)}</Num> : null}
          </Pill>
        </div>
          <span className="hidden shrink-0 sm:block">
            <IconButton label={view === "cards" ? "Table view" : "Card view"} onClick={() => setView(view === "cards" ? "table" : "cards")} className="border border-line-2">
              {view === "cards" ? <Table2 size={16} /> : <LayoutList size={16} />}
            </IconButton>
          </span>
        </div>
      </div>

      {loading || !slate ? (
        <FeedSkeleton />
      ) : (
        <>
          {slate && <FilterChips slate={slate} />}
          <section className={cn(PANEL, "mx-3 mb-4")}>
            <div className="flex items-center gap-2 py-3 pr-3.5">
              <SortMenu />
              <SideToggle compact />
            </div>
            {props.length === 0 ? (
              <Empty
                title="No props match"
                body="Try clearing filters or picking more games."
                action={<Button onClick={() => { useFeed.getState().resetFilters(); useFeed.getState().setGames([]); }}>Reset filters</Button>}
              />
            ) : view === "table" && wide ? (
              <div className="border-t border-line"><PropTable props={props.slice(0, limit)} slate={slate} /></div>
            ) : (
              <div className="border-t border-line [&>*:last-child]:border-b-0 lg:grid lg:grid-cols-2 lg:[&>*:nth-child(odd)]:border-r lg:[&>*:nth-last-child(2):nth-child(odd)]:border-b-0">
                {props.slice(0, limit).map((p) => <PropCard key={p.id} prop={p} slate={slate} market={byId[p.marketId]} />)}
              </div>
            )}
          </section>
          {limit < props.length && <div ref={sentinel} className="h-10" />}
          <MarketsSheet />
          <FilterSheet count={props.length} slate={slate} />
          <SortSheet />
          <GamesSheet slate={slate} />
          <CheatSheet slate={slate} />
        </>
      )}
    </div>
  );
}

/** Sort button with a menu in the style of iOS: grouped rows, a tick on the current one. */
export function SortMenu() {
  const sort = useFeed((s) => s.sort);
  const setSort = useFeed((s) => s.setSort);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, maxH: 480 });
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const current = SORTS.find((x) => x.value === sort);
  const groups = [...new Set(SORTS.map((x) => x.group))];
  useLayoutEffect(() => {
    if (!open) return;
    const r = btn.current?.getBoundingClientRect();
    // Fixed to the button (the panel clips overflow). Without room below it moves up to clear the
    // bottom tab bar, as iOS menus do, and scrolls only if the whole screen is too short.
    const h = menu.current?.scrollHeight ?? 400;
    const floor = window.innerHeight - 84;
    if (r) setPos({ top: Math.max(64, Math.min(r.bottom + 6, floor - h)), left: r.left, maxH: floor - 64 });
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const shut = () => setOpen(false);
    window.addEventListener("keydown", esc);
    window.addEventListener("scroll", shut, { passive: true });
    window.addEventListener("resize", shut);
    return () => { window.removeEventListener("keydown", esc); window.removeEventListener("scroll", shut); window.removeEventListener("resize", shut); };
  }, [open]);
  return (
    <div className="min-w-0 flex-1 pl-3.5">
      <button
        ref={btn}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Sort by ${current?.label ?? ""}`}
        className={cn(
          "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors",
          open ? "border-accent text-accent" : "border-line-2 text-ink hover:border-accent",
        )}
      >
        <ArrowUpDown size={14} className="text-ink-3" />
        <span className="text-ink-3">Sort</span>
        <span>{current?.short}</span>
        <ChevronDown size={14} className={cn("opacity-60 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden />
          <div
            ref={menu}
            role="menu"
            aria-label="Sort by"
            style={{ top: pos.top, left: pos.left, maxHeight: pos.maxH }}
            className="anim-menu fixed z-50 w-[260px] origin-top-left overflow-y-auto overscroll-contain rounded-[14px] border border-line-2 bg-card-2/95 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl"
          >
            {groups.map((g, gi) => (
              <div key={g} className={cn(gi > 0 && "border-t-[6px] border-bg/70")}>
                <div className="px-4 pt-2 pb-1 text-[11px] text-ink-3">{g}</div>
                {g === "Hit rate" || g === "Other" ? (
                  // Short options sit side by side, like the small control row at the top of an iOS menu.
                  <div className={cn("grid gap-1 px-2 pb-2", g === "Other" ? "grid-cols-3" : "grid-cols-5")}>
                    {SORTS.filter((x) => x.group === g).map((x) => (
                      <button
                        key={x.value}
                        role="menuitemradio"
                        aria-checked={sort === x.value}
                        aria-label={g === "Hit rate" ? `${x.label} hit rate` : x.label}
                        onClick={() => { setSort(x.value); setOpen(false); }}
                        className={cn(
                          "h-10 rounded-[9px] text-[13px] transition-colors",
                          sort === x.value ? "bg-accent text-bg" : "bg-card-3 text-ink hover:bg-line-2",
                        )}
                      >
                        {x.value === "szn" ? "Szn" : x.short}
                      </button>
                    ))}
                  </div>
                ) : SORTS.filter((x) => x.group === g).map((x) => (
                  <button
                    key={x.value}
                    role="menuitemradio"
                    aria-checked={sort === x.value}
                    onClick={() => { setSort(x.value); setOpen(false); }}
                    className="flex h-10 w-full items-center gap-2 border-t border-line pr-4 pl-2.5 text-left text-[15px] text-ink first:border-t-0 hover:bg-card-3 active:bg-card-3"
                  >
                    <span className="flex w-5 shrink-0 justify-center">{sort === x.value && <Check size={16} strokeWidth={2.5} className="text-accent" />}</span>
                    <span className="flex-1 truncate">{x.label}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Active feed filters as removable chips. */
function FilterChips({ slate }: { slate: Slate }) {
  const f = useFeed();
  const set = f.setFilter;
  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (f.teams.length) chips.push({ key: "t", label: f.teams.map((t) => slate.teams[t]?.abbr).join(", "), clear: () => set({ teams: [] }) });
  if (f.positions.length) chips.push({ key: "p", label: f.positions.join(", "), clear: () => set({ positions: [] }) });
  if (f.oddsMin !== null || f.oddsMax !== null) chips.push({ key: "o", label: `Odds ${f.oddsMin ?? "any"} to ${f.oddsMax ?? "any"}`, clear: () => set({ oddsMin: null, oddsMax: null }) });
  if (f.minRate) chips.push({ key: "r", label: `${f.rateWindow.toUpperCase()} hit ${f.minRate * 100}%+`, clear: () => set({ minRate: 0 }) });
  if (f.grades.length) chips.push({ key: "g", label: `Grade ${f.grades.join(", ")}`, clear: () => set({ grades: [] }) });
  if (f.lean !== "any") chips.push({ key: "l", label: `Lean ${f.lean}`, clear: () => set({ lean: "any" }) });
  if (f.teammateOut) chips.push({ key: "m", label: "Teammate out", clear: () => set({ teammateOut: false }) });
  if (f.weather?.length) chips.push({ key: "w", label: `Weather: ${f.weather.map((k) => WEATHER_LABEL[k] ?? k).join(", ")}`, clear: () => set({ weather: [] }) });
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5 px-4 pb-3">
      {chips.map((c) => (
        <button key={c.key} onClick={c.clear} className="inline-flex h-7 items-center gap-1 rounded-[6px] bg-accent-soft px-2 text-xs text-accent">
          {c.label} <X size={12} />
        </button>
      ))}
      <button onClick={() => set(EMPTY_FEED_FILTERS)} className="h-7 px-1.5 text-xs text-ink-3 hover:text-ink hover:underline">Reset all</button>
    </div>
  );
}

/** Over/under switch for the whole board. The player page uses the same setting. */
export function SideToggle({ compact }: { compact?: boolean }) {
  const side = useSide((s) => s.side);
  const setSide = useSide((s) => s.setSide);
  if (compact) {
    // One button that flips between over and under; the colour says which is on.
    return (
      <button
        onClick={() => setSide(side === "over" ? "under" : "over")}
        aria-label={`Showing ${side}s. Switch to ${side === "over" ? "under" : "over"}`}
        className={cn(
          "inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-xs transition-colors",
          side === "over" ? "bg-pos text-bg" : "bg-neg text-bg",
        )}
      >
        {side === "over" ? "Over" : "Under"} <ArrowUpDown size={12} />
      </button>
    );
  }
  return (
    <div role="radiogroup" aria-label="Side" className="inline-flex h-9 shrink-0 rounded-full border border-line-2 p-0.5">
      {(["over", "under"] as const).map((s) => (
        <button
          key={s}
          role="radio"
          aria-checked={side === s}
          onClick={() => setSide(s)}
          className={cn("rounded-full px-2.5 text-xs transition-colors", side === s ? (s === "over" ? "bg-pos text-bg" : "bg-neg text-bg") : "text-ink-3 hover:text-ink")}
        >
          {s === "over" ? "Over" : "Under"}
        </button>
      ))}
    </div>
  );
}
