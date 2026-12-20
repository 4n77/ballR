import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Star } from "lucide-react";
import { ThemeToggle } from "@/layout/AppShell";
import { Empty, IconButton, Num, Skeleton, rankText } from "@/components/ui";
import { PlayerFace, TeamLogo } from "@/components/media";
import { UnderlineTabs } from "@/components/Tabs";
import { useAdapter, useAsync, useHeadline, useMarkets, useSlate } from "@/data/hooks";
import { useFavourites } from "@/store/favourites";
import { useSettings, useTimeZone } from "@/store/settings";
import { useUi } from "@/store/ui";
import { useGameFilter } from "@/store/player";
import { formatLine, formatOdds, ordinal, signed, tipOff } from "@/lib/format";
import { playerHref } from "@/lib/links";
import { cn } from "@/lib/cn";
import { EMPTY_FILTER, applyFilter, modelLine, type GameFilter, clampLine } from "@/stats/engine";
import { priceAt } from "@/data/pricing";
import { useSide } from "@/store/side";
import { OddsButtons } from "../feed/OddsButtons";
import { rateTone } from "../feed/HitStrip";
import { HeroChart } from "./HeroChart";
import { FilterSheet } from "./FilterSheet";
import { ViewContext, useView, type PlayerView } from "./view";
import { MatchupSection } from "./sections/Matchup";
import { VsOpponentSection } from "./sections/VsOpponent";
import { OddsSection } from "./sections/Odds";
import { DefenseSection } from "./sections/Defense";
import { ShootingSection } from "./sections/Shooting";
import { SimilarSection } from "./sections/Similar";
import { InjuriesSection } from "./sections/Injuries";
import { RankingsSection } from "./sections/Rankings";
import { SplitsSection } from "./sections/Splits";
import { GameLogSection } from "./sections/GameLog";
import { TeammatesSection } from "./sections/Teammates";
import { AveragesCarousel } from "./AveragesCarousel";
import type { MarketDef, PlayerDetail, Prop } from "@/data/types";

const TABS = [
  { value: "matchup", label: "Matchup" },
  { value: "splits", label: "Splits" },
  { value: "log", label: "Game log" },
  { value: "teammates", label: "With/without" },
  { value: "shooting", label: "Shooting" },
  { value: "defense", label: "Defense" },
  { value: "similar", label: "Similar" },
  { value: "injuries", label: "Injuries" },
  { value: "odds", label: "Odds" },
  { value: "rankings", label: "Rankings" },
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
  const adapter = useAdapter();
  const { byId, all } = useMarkets();
  const { data: slate } = useSlate();
  const showToast = useUi((s) => s.showToast);
  const [params, setParams] = useSearchParams();
  const { player, team, opponent, game } = data;
  const home = game.homeId === team.id;

  // URL state: tab, market and line.
  const tab = TABS.some((t) => t.value === params.get("tab")) ? params.get("tab")! : "matchup";
  const propsByMarket = useMemo(() => Object.fromEntries(data.props.map((p) => [p.marketId, p])), [data.props]);
  const marketId = byId[params.get("market") ?? ""] ? params.get("market")! : data.props[0]?.marketId ?? "pts";
  const market: MarketDef = byId[marketId];
  const prop: Prop | null = propsByMarket[marketId] ?? null;
  const defaultLine = useMemo(() => {
    if (market.kind === "yesno") return 0.5;
    if (prop) return prop.line;
    return modelLine(data.games.filter((g) => g.season === "current").map((g) => market.value(g.stats)));
  }, [market, prop, data.games]);
  const urlLine = Number.parseFloat(params.get("line") ?? "");
  const line = market.kind === "yesno" ? 0.5 : clampLine(Number.isFinite(urlLine) ? urlLine : defaultLine, market.max);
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
    (k: string) => adapter.stats.find((s) => s.key === k)?.label ?? ({ usg: "USG%", fga: "FGA", fg3a: "3PA" } as Record<string, string>)[k] ?? k.toUpperCase(),
    [adapter],
  );

  const view: PlayerView = useMemo(() => {
    const ctx = { tonightOpp: opponent.id, oppRank };
    const { pool, games } = applyFilter(data.games, filter, ctx);
    return {
      ...ctx, data, market, prop, line, defaultLine, filter, pool, games, teams, players, statLabel,
      setLine: (n) => { const c = clampLine(n, market.max); update({ line: c === defaultLine ? null : String(c) }); },
      patch: (p) => patchStore(player.id, p),
      reset: () => resetStore(player.id),
      toggleWithout: (pid) => {
        const on = filter.without.includes(pid);
        patchStore(player.id, { without: on ? filter.without.filter((x) => x !== pid) : [...filter.without, pid], with: filter.with.filter((x) => x !== pid) });
        showToast(on ? `Removed: without ${players[pid]?.name ?? ""}` : `Showing games without ${players[pid]?.name ?? ""}`);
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
    () => adapter.markets.slice().sort((a, b) => Number(!!propsByMarket[b.id]) - Number(!!propsByMarket[a.id]) || order[a.id] - order[b.id]),
    [adapter.markets, propsByMarket, order],
  );

  return (
    <ViewContext.Provider value={view}>
      <div className="mx-auto max-w-6xl">
        <header className="flex items-center gap-4 px-4 pt-6 pb-4">
          <PlayerFace player={player} team={team} size={72} />
          <div className="min-w-0">
            <div className="text-sm text-ink-3">
              {team.city} {team.name} · {player.position}{player.height ? ` · ${player.height}` : ""}{player.number ? ` · #${player.number}` : ""}
            </div>
            <h1 className="mt-0.5 text-3xl leading-[1.05] tracking-[-0.01em] text-ink sm:text-[44px]">{player.name}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-sm text-ink-2">
              {home ? "v" : "@"} <TeamLogo team={opponent} size={18} /> {opponent.city} {opponent.name} · {tipOff(game.startsAt, tz)}
              {game.venue && <span className="text-ink-3"> · {game.venue}</span>}
            </p>
          </div>
        </header>

        {/* Market switcher: every market, with tonight's line where the model has one. */}
        <div className="no-scrollbar flex gap-1 overflow-x-auto border-y border-line px-2 py-1.5">
          {markets.map((m) => {
            const on = m.id === market.id;
            const p = propsByMarket[m.id];
            return (
              <button
                key={m.id}
                onClick={() => update({ market: m.id, line: null })}
                className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 text-sm transition-colors", on ? "bg-card-3 text-ink" : p ? "text-ink-2 hover:text-ink" : "text-ink-3 hover:text-ink-2")}
              >
                {m.short}
                {p && m.kind === "ou" && <span className={on ? "text-accent" : ""}><Num>{formatLine(p.line)}</Num></span>}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-x-10 gap-y-6 px-4 py-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
          <div ref={chartRef} className="min-w-0 scroll-mt-16"><HeroChart onOpenFilters={() => setFiltersOpen(true)} /></div>
          {prop ? <Summary prop={prop} market={market} position={player.position} oppAbbr={opponent.abbr} /> : <NoProp market={market} />}
        </div>
        <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} />

        <div ref={tabsRef} className="sticky top-14 z-20 bg-bg/95 backdrop-blur-md">
          <UnderlineTabs value={tab} onChange={selectTab} items={TABS} className="border-t" />
        </div>

        <div className="min-h-[70vh] pt-4 pb-4">
          {TABS.filter((t) => visited.includes(t.value) || t.value === tab).map((t) => (
            <div key={t.value} hidden={t.value !== tab} role="tabpanel">
              {t.value === "matchup" && <><VsOpponentSection /><MatchupSection data={data} /></>}
              {t.value === "splits" && <SplitsSection />}
              {t.value === "log" && <GameLogSection />}
              {t.value === "teammates" && <TeammatesSection />}
              {t.value === "shooting" && <ShootingSection data={data} />}
              {t.value === "defense" && <DefenseSection data={data} market={market} />}
              {t.value === "similar" && <SimilarSection data={data} market={market} />}
              {t.value === "injuries" && <InjuriesSection data={data} />}
              {t.value === "odds" && <OddsSection data={data} prop={prop} market={market} />}
              {t.value === "rankings" && <RankingsSection data={data} />}
            </div>
          ))}
        </div>

        <AveragesCarousel data={data} market={market} />
      </div>
    </ViewContext.Provider>
  );
}

function NoProp({ market }: { market: MarketDef }) {
  return (
    <aside className="min-w-0 text-sm">
      <div className="text-sm text-ink-3">No model line tonight</div>
      <p className="mt-1 text-ink-2">
        {market.label} is below the model's minimum for him, so the line starts at the half point that splits his season most evenly. The fair odds above use his form only, with no matchup adjustment. Move the line to test any number.
      </p>
    </aside>
  );
}

/** Model line, fair prices and hit rates, all at the line and side on screen. */
function Summary({ prop, market, position, oppAbbr }: { prop: Prop; market: MarketDef; position: string; oppAbbr: string }) {
  const v = useView();
  const headline = useHeadline();
  const fmt = useSettings((s) => s.oddsFormat);
  const yes = market.kind === "yesno";
  const { line, side } = v;
  // Prices at the current line, so the slip gets exactly what is shown.
  const price = { ...headline(prop), line, over: v.price.over, under: v.price.under };
  const diff = prop.projection - line;
  const at = (games: typeof v.data.games) => {
    const vals = games.map((g) => market.value(g.stats));
    const hit = vals.filter((x) => (side === "over" ? x > line : x < line)).length;
    return { n: vals.length, rate: vals.length ? hit / vals.length : 0 };
  };
  const season = v.data.games.filter((g) => g.season === "current");
  const l10 = at(season.slice(0, 10));
  const szn = at(season);
  const h2h = at(v.data.games.filter((g) => g.opp === v.tonightOpp));
  const sideWord = side === "over" ? (yes ? "yes" : "over") : yes ? "no" : "under";
  const cells: { k: string; v: string; tone?: string }[] = [
    { k: "Projection", v: yes ? `${Math.round(prop.projection * 100)}%` : prop.projection.toFixed(1) },
    yes ? { k: "Model line", v: "Yes / no" } : { k: "Proj v line", v: signed(diff), tone: diff === 0 ? "" : (diff > 0) === (side === "over") ? "text-pos" : "text-neg" },
    { k: `${oppAbbr} v ${position}s`, v: ordinal(prop.oppRank), tone: rankText(prop.oppRank) },
    { k: `Model ${sideWord} chance`, v: `${Math.round(v.probs[side] * 100)}%`, tone: v.probs[side] >= 0.55 ? "text-pos" : v.probs[side] <= 0.45 ? "text-neg" : "text-ink" },
    { k: `L10 ${sideWord}`, v: l10.n ? `${Math.round(l10.rate * 100)}%` : "-", tone: rateTone(l10.rate) },
    { k: `Season ${sideWord}`, v: szn.n ? `${Math.round(szn.rate * 100)}%` : "-", tone: rateTone(szn.rate) },
    { k: `H2H ${sideWord} (${h2h.n})`, v: h2h.n ? `${Math.round(h2h.rate * 100)}%` : "-", tone: h2h.n ? rateTone(h2h.rate) : "text-ink-3" },
    { k: "Lean at model line", v: prop.lean === "none" ? "None" : prop.lean === "over" ? "Over" : "Under", tone: prop.lean === "over" ? "text-pos" : prop.lean === "under" ? "text-neg" : "text-ink-3" },
  ];
  return (
    <aside className="min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm text-ink-3">{line === prop.line ? "Model line" : `Your line (model ${formatLine(prop.line)})`}</div>
          <div className="mt-0.5 text-2xl text-ink">
            {yes ? market.label : <><Num>{formatLine(line)}</Num> <span className="text-ink-2">{market.short}</span></>}
          </div>
          <div className="mt-1 text-xs text-ink-3">Fair odds at this line, no bookmaker margin</div>
        </div>
      </div>
      <div className="mt-4"><OddsButtons prop={prop} price={price} market={market} side={side} onSide={v.setSide} /></div>
      <dl className="mt-5 grid grid-cols-2 border-t border-line">
        {cells.map((c, i) => (
          <div key={c.k} className={cn("border-b border-line py-3", i % 2 === 0 ? "pr-3" : "border-l pl-3")}>
            <dt className="text-xs text-ink-3">{c.k}</dt>
            <dd className={cn("mt-0.5 text-lg", c.tone ?? "text-ink")}><Num>{c.v}</Num></dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-ink-3">
        Model line: the half point near recent form that splits his last 20 games most evenly. Fair {sideWord} {formatOdds(price[side], fmt)} is the model's {Math.round(v.probs[side] * 100)}% chance at {formatLine(line)} as odds{v.probs.push > 0.005 ? `, with a ${Math.round(v.probs.push * 100)}% push refunded` : ""}. Bookmakers do not price player props in this data.
      </p>
    </aside>
  );
}
