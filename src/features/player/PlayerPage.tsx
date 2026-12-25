import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { WeatherNote } from "@/components/WeatherChip";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Columns2, GitCompareArrows, HeartPulse, ListOrdered, Percent, Shield, Star, Swords, Target, Trophy, Users, CloudSun } from "lucide-react";
import { ThemeToggle } from "@/layout/AppShell";
import { Card, Empty, IconButton, InjuryTag, Num, Skeleton } from "@/components/ui";
import { ModelCells, chanceTone, type ModelCell } from "@/features/common/ModelCells";
import { PlayerFace, TeamLogo } from "@/components/media";
import { IconTabs } from "@/components/Tabs";
import { useAdapter, useAsync, useInjuries, useMarkets, useSlate } from "@/data/hooks";
import { useFavourites } from "@/store/favourites";
import { useSettings, useTimeZone } from "@/store/settings";
import { useUi } from "@/store/ui";
import { useGameFilter } from "@/store/player";
import { formatLine, formatOdds, signed, tipOff } from "@/lib/format";
import { playerHref } from "@/lib/links";
import { cn } from "@/lib/cn";
import { EMPTY_FILTER, applyFilter, modelLine, type GameFilter, clampLine } from "@/stats/engine";
import { priceAt } from "@/data/pricing";
import { useSide } from "@/store/side";
import { HeroChart } from "./HeroChart";
import { TraitPills } from "./Traits";
import { FilterSheet } from "./FilterSheet";
import { ViewContext, useView, type PlayerView } from "./view";
import { MatchupSection } from "./sections/Matchup";
import { NflUsageSection } from "./sections/NflUsage";
import { StatWebSection } from "./sections/StatWebSection";
import { NflPassTypesSection, NflRushMapSection, NflZonesSection } from "./sections/NflZones";
import { LikelyDefendersSection, VsOpponentSection } from "./sections/VsOpponent";
import { OddsSection } from "./sections/Odds";
import { DefenseSection } from "./sections/Defense";
import { ShootingSection } from "./sections/Shooting";
import { SimilarSection } from "./sections/Similar";
import { InjuriesSection } from "./sections/Injuries";
import { OwnDefenceSection } from "./sections/Defenders";
import { RankingsSection } from "./sections/Rankings";
import { SplitsSection } from "./sections/Splits";
import { GameLogSection } from "./sections/GameLog";
import { TeammatesSection } from "./sections/Teammates";
import { AveragesCarousel } from "./AveragesCarousel";
import { sportUi } from "@/data/sportUi";
import { WeatherSection } from "./sections/Weather";
import { POS_MARKETS } from "@/data/adapters/nfl/markets";
import type { MarketDef, PlayerDetail, Prop } from "@/data/types";

const ICON = 18;
const TABS = [
  { value: "matchup", label: "Matchup", icon: <Swords size={ICON} /> },
  { value: "splits", label: "Splits", icon: <Columns2 size={ICON} /> },
  { value: "log", label: "Game log", short: "Log", icon: <ListOrdered size={ICON} /> },
  { value: "teammates", label: "With/without", short: "With", icon: <Users size={ICON} /> },
  { value: "shooting", label: "Shooting", short: "Shots", icon: <Target size={ICON} /> },
  { value: "defense", label: "Defence", icon: <Shield size={ICON} /> },
  { value: "similar", label: "Similar", icon: <GitCompareArrows size={ICON} /> },
  { value: "injuries", label: "Injuries", short: "Injury", icon: <HeartPulse size={ICON} /> },
  { value: "odds", label: "Odds", icon: <Percent size={ICON} /> },
  { value: "rankings", label: "Rankings", short: "Ranks", icon: <Trophy size={ICON} /> },
  { value: "weather", label: "Weather", icon: <CloudSun size={ICON} /> },
];

/** Old links (/player/:id) move to /nba/player/:slug with the same query. */
export function LegacyPlayerRedirect() {
  const { id = "" } = useParams();
  const { search } = useLocation();
  const adapter = useAdapter();
  const { data: slate, loading } = useSlate();
  if (loading) return <Skeleton className="m-4 h-40" />;
  const p = slate?.players[id];
  return <Navigate replace to={p ? `${playerHref(adapter.sport, p)}${search}` : "/props"} />;
}

export function PlayerPage() {
  const { slug = "" } = useParams();
  const nav = useNavigate();
  const location = useLocation();
  const adapter = useAdapter();
  const gameId = new URLSearchParams(location.search).get("game") ?? undefined;
  const { data, loading, error } = useAsync(async () => {
    const id = await adapter.resolvePlayer(slug);
    return id ? adapter.getPlayerDetail(id, gameId) : null;
  }, [slug, gameId, adapter.sport]);
  const favPlayers = useFavourites((s) => s.players);
  const togglePlayer = useFavourites((s) => s.togglePlayer);
  const id = data?.player.id ?? "";
  const fav = favPlayers.includes(id);
  const back = () => (location.key !== "default" ? nav(-1) : nav("/props"));

  return (
    <div>
      <div className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-2">
          <button onClick={back} className="inline-flex h-9 items-center gap-1.5 rounded-[6px] px-2 text-sm text-ink-2 hover:text-ink">
            <ArrowLeft size={18} /> Back
          </button>
          <div className="flex-1 truncate text-center text-sm text-ink">{data?.player.name ?? ""}</div>
          <IconButton label={fav ? "Unfollow player" : "Follow player"} onClick={() => id && togglePlayer(id)} disabled={!id}>
            <Star size={18} className={fav ? "fill-accent text-accent" : ""} />
          </IconButton>
          <ThemeToggle />
        </div>
      </div>

      {loading ? (
        <div className="space-y-3 p-4">
          <div className="flex items-center gap-3"><Skeleton className="h-16 w-16 rounded-full" /><Skeleton className="h-10 flex-1" /></div>
          <Skeleton className="h-9" />
          <Skeleton className="h-64" />
          <Skeleton className="h-40" />
        </div>
      ) : error ? (
        <Empty title="Could not load the data" body={error.message} />
      ) : !data ? (
        <Empty title="No game for this player" body="Reports cover players with a game this week or next (US schedule, Monday to Sunday)." action={<button onClick={() => nav("/props")} className="h-9 rounded-md border border-line-2 px-4 text-sm text-ink">Go to props</button>} />
      ) : (
        <Report data={data} />
      )}
    </div>
  );
}

function Report({ data }: { data: PlayerDetail }) {
  const tz = useTimeZone();
  const injuries = useInjuries();
  const adapter = useAdapter();
  const { byId, all } = useMarkets();
  const { data: slate } = useSlate();
  const showToast = useUi((s) => s.showToast);
  const [params, setParams] = useSearchParams();
  const { player, team, opponent, game } = data;
  const home = game.homeId === team.id;

  // URL state: tab, market and line.
  const tabs = useMemo(() => TABS.filter((t) => !sportUi(adapter.sport).hiddenTabs.includes(t.value) && (t.value !== "weather" || adapter.sport === "nfl")), [adapter.sport]);
  const tab = tabs.some((t) => t.value === params.get("tab")) ? params.get("tab")! : "matchup";
  const propsByMarket = useMemo(() => Object.fromEntries(data.props.map((p) => [p.marketId, p])), [data.props]);
  const marketId = byId[params.get("market") ?? ""] ? params.get("market")! : data.props[0]?.marketId ?? (adapter.sport === "nfl" ? POS_MARKETS[player.position]?.[0] : undefined) ?? adapter.markets[0].id;
  const market: MarketDef = byId[marketId];
  // NFL maps follow the market: a run map for backs and quarterbacks on rushing markets, target maps otherwise.
  const baseMkt = market.parent ?? market.id;
  const rushMap = ["ryd", "car", "rry", "pry"].includes(baseMkt) && ["RB", "QB"].includes(player.position);
  const passMaps = !["ryd", "car"].includes(baseMkt);
  const prop: Prop | null = propsByMarket[marketId] ?? null;
  const defaultLine = useMemo(() => {
    if (market.kind === "yesno") return 0.5;
    if (prop) return prop.line;
    const cur = data.games.filter((g) => g.season === "current");
    return modelLine(cur.map((g) => market.value(g.stats)), cur.map((g) => g.minutes));
  }, [market, prop, data.games]);
  const urlLine = Number.parseFloat(params.get("line") ?? "");
  // While the line is being dragged it lives in state; the URL catches up once it settles.
  // Writing the URL on every step trips Safari's limit on history updates and freezes the drag.
  const [live, setLive] = useState<{ market: string; line: number } | null>(null);
  const lineTimer = useRef<number | undefined>(undefined);
  const liveLine = live?.market === marketId ? live.line : null;
  const line = market.kind === "yesno" ? 0.5 : clampLine(liveLine ?? (Number.isFinite(urlLine) ? urlLine : defaultLine), market.max);
  useEffect(() => {
    setLive(null);
    return () => window.clearTimeout(lineTimer.current);
  }, [marketId]);
  const side = useSide((s) => s.side);
  const setSide = useSide((s) => s.setSide);

  // Model chances and fair odds at whatever line is showing: the same formula that priced the feed.
  const priced = useMemo(() => priceAt(data, market, line), [data, market, line]);
  const probs = priced.probs;
  const price = useMemo(() => ({ over: priced.over, under: priced.under }), [priced]);

  const update = useCallback((p: Record<string, string | null>) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, val] of Object.entries(p)) {
        if (val === null) next.delete(k);
        else next.set(k, val);
      }
      return next;
    }, { replace: true });
  }, [setParams]);

  // Filters for this player, kept for the session.
  const stored = useGameFilter((s) => s.byPlayer[player.id]);
  const patchStore = useGameFilter((s) => s.patch);
  const resetStore = useGameFilter((s) => s.reset);
  const filter: GameFilter = stored ?? EMPTY_FILTER;
  const ranks = useAsync(() => adapter.getOppRanks(player.position, market.primaryStat), [player.position, market.primaryStat]);
  const oppRank = useCallback((t: string) => ranks.data?.[t] ?? 15, [ranks.data]);

  const chartRef = useRef<HTMLDivElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const teams = useMemo(() => slate?.teams ?? {}, [slate]);
  const players = useMemo(() => slate?.players ?? {}, [slate]);
  const statLabel = useCallback(
    (k: string) => adapter.stats.find((s) => s.key === k)?.label ?? ({ usg: "USG%", fga: "FGA", fg3a: "3PA", tshare: "Tgt %", airyd: "Air Yds", td: "TD" } as Record<string, string>)[k] ?? k.toUpperCase(),
    [adapter],
  );

  const view: PlayerView = useMemo(() => {
    const ctx = { tonightOpp: opponent.id, oppRank };
    // A quarter or half market only counts games that play-by-play covers.
    const mdata = market.needs ? { ...data, games: data.games.filter((g) => g.stats[market.needs!] != null) } : data;
    const { pool, games } = applyFilter(mdata.games, filter, ctx);
    return {
      ...ctx, data: mdata, market, prop, line, defaultLine, filter, pool, games, teams, players, statLabel,
      setLine: (n) => {
        const c = clampLine(n, market.max);
        setLive({ market: market.id, line: c });
        window.clearTimeout(lineTimer.current);
        lineTimer.current = window.setTimeout(() => update({ line: c === defaultLine ? null : String(c) }), 500);
      },
      patch: (p) => patchStore(player.id, p),
      reset: () => resetStore(player.id),
      toggleWithout: (pid) => {
        const on = filter.without.includes(pid);
        patchStore(player.id, { without: on ? filter.without.filter((x) => x !== pid) : [...filter.without, pid], with: filter.with.filter((x) => x !== pid) });
        showToast(on ? `Removed: without ${players[pid]?.name ?? ""}` : `Showing games without ${players[pid]?.name ?? ""}`);
        chartRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      },
      toggleWith: (pid) => {
        const on = filter.with.includes(pid);
        patchStore(player.id, { with: on ? filter.with.filter((x) => x !== pid) : [...filter.with, pid], without: filter.without.filter((x) => x !== pid) });
        showToast(on ? `Removed: with ${players[pid]?.name ?? ""}` : `Showing games with ${players[pid]?.name ?? ""}`);
        chartRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      },
      setTab: (t) => update({ tab: t }),
      sport: adapter.sport, side, setSide, probs, price,
    };
  }, [adapter.sport, side, setSide, probs, price, data, market, prop, line, defaultLine, filter, oppRank, opponent.id, teams, players, statLabel, update, patchStore, resetStore, player.id, showToast]);

  // Tabs keep their own scroll position. Visited tabs stay mounted so switching back is instant.
  const scrolls = useRef<Record<string, number>>({});
  const tabsRef = useRef<HTMLDivElement>(null);
  const [visited, setVisited] = useState<string[]>([tab]);
  const selectTab = (t: string) => {
    scrolls.current[tab] = window.scrollY;
    if (!visited.includes(t)) setVisited([...visited, t]);
    update({ tab: t });
  };
  useLayoutEffect(() => {
    const bar = tabsRef.current;
    if (!bar) return;
    const top = bar.getBoundingClientRect().top + window.scrollY - 56;
    const saved = scrolls.current[tab];
    if (saved !== undefined) window.scrollTo(0, saved);
    else if (window.scrollY > top) window.scrollTo(0, top);
  }, [tab]);

  const order = useMemo(() => Object.fromEntries(all.map((m, i) => [m.id, i])), [all]);
  const markets = useMemo(
    () => adapter.markets.filter((m) => !m.parent && (!m.needs || data.games.some((g) => g.stats[m.needs!] != null)) && (adapter.sport !== "nfl" || propsByMarket[m.id] || POS_MARKETS[player.position]?.includes(m.id))).sort((a, b) => Number(!!propsByMarket[b.id] && !b.cardOnly) - Number(!!propsByMarket[a.id] && !a.cardOnly) || (order[a.id] ?? 999) - (order[b.id] ?? 999)),
    [adapter.markets, adapter.sport, player.position, propsByMarket, order, data.games],
  );

  const summary = prop ? <Summary prop={prop} market={market} /> : <NoProp market={market} />;

  return (
    <ViewContext.Provider value={view}>
      <div className="mx-auto max-w-6xl">
        <header className="flex items-center gap-3 px-4 pt-4 pb-3">
          <PlayerFace player={player} team={team} size={56} />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className={cn("truncate leading-tight tracking-[-0.01em] text-ink", player.name.length > 18 ? "text-xl sm:text-3xl" : "text-2xl sm:text-4xl")} title={player.name}>{player.name}</h1>
              <InjuryTag injury={injuries?.players[player.id]} />
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-ink-2">
              <span className="text-ink-3">{team.abbr} · {player.position}</span>
              <span className="text-ink-3">·</span>
              {home ? "v" : "@"} <TeamLogo team={opponent} size={16} /> {opponent.abbr} · {tipOff(game.startsAt, tz)}
            </p>
            <WeatherNote weather={game.weather} className="mt-0.5" />
          </div>
        </header>
        <TraitPills playerId={player.id} />

        {/* Market switcher: every market, with tonight's line where the model has one. */}
        <div className="flex items-center gap-1.5 pb-1">
        <div className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto px-3">
          {markets.map((m) => {
            const on = m.id === market.id || m.id === market.parent;
            const p = propsByMarket[m.id];
            return (
              <button
                key={m.id}
                onClick={() => update({ market: m.id, line: null })}
                className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors", on ? "border-accent bg-accent-soft text-ink" : p ? "border-line text-ink-2 hover:text-ink" : "border-transparent text-ink-3 hover:text-ink-2")}
              >
                {m.short}
                {p && m.kind === "ou" && <span className={on ? "text-accent" : ""}><Num>{formatLine(p.line)}</Num></span>}
              </button>
            );
          })}
        </div>

        {/* Part of the game: full game, first quarter or first half, where play-by-play has them. */}
        {(() => {
          const root = market.parent ?? market.id;
          const parts = adapter.markets.filter((m) => m.parent === root && data.games.some((g) => g.stats[m.needs ?? ""] != null));
          if (!parts.length) return null;
          return (
            <div className="shrink-0 pr-3" aria-label="Period">
              <div className="inline-flex rounded-full border border-line-2 bg-card-2 p-0.5">
                {[byId[root], ...parts].map((m) => (
                  <button key={m.id} type="button" onClick={() => update({ market: m.id, line: null })}
                    className={cn("h-7 rounded-full px-2.5 text-xs font-medium transition-colors", m.id === market.id ? "bg-accent text-bg" : "text-ink-2 hover:bg-card-3 hover:text-ink")}>
                    {m.period === "q1" ? "Q1" : m.period === "h1" ? "1H" : "Game"}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        </div>

        {/* Wide screens put the model beside the pick, with the chart full width under both; phones get it on Match. */}
        <div ref={chartRef} className="min-w-0 scroll-mt-16 px-3 pt-2 pb-4"><HeroChart onOpenFilters={() => setFiltersOpen(true)} aside={summary} /></div>
        <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} />

        <div ref={tabsRef}>
          <IconTabs value={tab} onChange={selectTab} items={tabs} />
        </div>

        <div className="min-h-[70vh] pt-3 pb-1">
          {tabs.filter((t) => visited.includes(t.value) || t.value === tab).map((t) => (
            <div key={t.value} hidden={t.value !== tab} role="tabpanel">
              {t.value === "matchup" && <><VsOpponentSection /><StatWebSection />{adapter.sport === "nfl" && !["DL", "LB"].includes(player.position) && <>{rushMap && <NflRushMapSection />}{passMaps && <><NflZonesSection /><NflPassTypesSection /></>}<NflUsageSection /></>}<MatchupSection data={data} /><AveragesCarousel data={data} market={market} /></>}
              {t.value === "splits" && <Card><SplitsSection /></Card>}
              {t.value === "log" && <Card><GameLogSection /></Card>}
              {t.value === "teammates" && <Card><TeammatesSection /></Card>}
              {t.value === "shooting" && <ShootingSection data={data} />}
              {t.value === "defense" && <>{adapter.sport !== "nfl" && <LikelyDefendersSection />}{adapter.getDefenderProfile && <OwnDefenceSection />}<DefenseSection data={data} market={market} />{adapter.sport === "nfl" && rushMap && <NflRushMapSection />}{adapter.sport === "nfl" && passMaps && !["DL", "LB"].includes(player.position) && <NflZonesSection />}</>}
              {t.value === "similar" && <SimilarSection data={data} market={market} />}
              {t.value === "injuries" && <InjuriesSection data={data} />}
              {t.value === "odds" && <OddsSection data={data} prop={prop} market={market} />}
              {t.value === "rankings" && <RankingsSection data={data} />}
              {t.value === "weather" && <WeatherSection />}
            </div>
          ))}
        </div>

      </div>
    </ViewContext.Provider>
  );
}

function NoProp({ market }: { market: MarketDef }) {
  const v = useView();
  const fmt = useSettings((st) => st.oddsFormat);
  return (
    <div className="flex items-center gap-2">
      <ModelCells className="w-24 shrink-0" cells={[{ k: `Fair · ${Math.round(v.probs[v.side] * 100)}%`, v: formatOdds(v.price[v.side], fmt), tone: chanceTone(v.probs[v.side]) }]} />
      <p className="min-w-0 text-[11px] leading-snug text-ink-3">No model line for {market.label.toLowerCase()}, so the price uses his form only.</p>
    </div>
  );
}

/** Fair prices and the model's numbers, at the line and side on screen. */
function Summary({ prop, market }: { prop: Prop; market: MarketDef }) {
  const v = useView();
  const yes = market.kind === "yesno";
  const { line, side } = v;
  const diff = prop.projection - line;
  const fmt = useSettings((st) => st.oddsFormat);
  // The opponent's rank and the head-to-head record are already on the chart and the Match tab.
  const cells: ModelCell[] = [
    { k: "Projection", v: yes ? `${Math.round(prop.projection * 100)}%` : prop.projection.toFixed(1) },
    ...(yes ? [] : [{ k: "Proj v line", v: signed(diff), tone: diff === 0 ? "" : (diff > 0) === (side === "over") ? "text-pos" : "text-neg" }]),
    { k: `Fair · ${Math.round(v.probs[side] * 100)}%`, v: formatOdds(v.price[side], fmt), tone: chanceTone(v.probs[side]) },
    { k: "Lean", v: prop.lean === "none" ? "None" : prop.lean === "over" ? "Over" : "Under", tone: prop.lean === "over" ? "text-pos" : prop.lean === "under" ? "text-neg" : "text-ink-3" },
  ];
  // Always one line, so the card keeps its height as the line moves.
  const note = <>Model line <Num>{formatLine(prop.line)}</Num>{v.probs.push > 0.005 ? <Num>{` · push ${Math.round(v.probs.push * 100)}%`}</Num> : null}</>;
  return <ModelCells cells={cells} note={note} />;
}
