import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Star } from "lucide-react";
import { ThemeToggle } from "@/layout/AppShell";
import { BookBadge, Empty, IconButton, Num, Skeleton, rankText } from "@/components/ui";
import { useAdapter, useAsync, useHeadline, useMarkets, useSlate } from "@/data/hooks";
import { useFavourites } from "@/store/favourites";
import { useSettings, useTimeZone } from "@/store/settings";
import { formatLine, formatOdds, ordinal, signed, tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import { OddsButtons, FavStar } from "../feed/OddsButtons";
import { bookMeta } from "../feed/PropCard";
import { rateTone } from "../feed/HitStrip";
import { GameLogChart } from "./GameLogChart";
import { MatchupSection } from "./sections/Matchup";
import { OddsSection } from "./sections/Odds";
import { DefenseSection } from "./sections/Defense";
import { ShootingSection } from "./sections/Shooting";
import { SimilarSection } from "./sections/Similar";
import { InjuriesSection } from "./sections/Injuries";
import { RankingsSection } from "./sections/Rankings";
import { AveragesCarousel } from "./AveragesCarousel";
import type { MarketDef, PlayerDetail, Prop } from "@/data/types";

const SECTIONS = [
  { id: "matchup", label: "Matchup" },
  { id: "odds", label: "Odds" },
  { id: "defence", label: "Defence" },
  { id: "shooting", label: "Shooting" },
  { id: "similar", label: "Similar" },
  { id: "injuries", label: "Injuries" },
  { id: "rankings", label: "Rankings" },
] as const;

export function PlayerPage() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const location = useLocation();
  const adapter = useAdapter();
  const { data, loading } = useAsync(() => adapter.getPlayerDetail(id), [id, adapter.sport]);
  const favPlayers = useFavourites((s) => s.players);
  const togglePlayer = useFavourites((s) => s.togglePlayer);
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
          <IconButton label={fav ? "Unfollow player" : "Follow player"} onClick={() => togglePlayer(id)}>
            <Star size={18} className={fav ? "fill-accent text-accent" : ""} />
          </IconButton>
          <ThemeToggle />
        </div>
      </div>

      {loading ? (
        <div className="space-y-3 p-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-56" />
        </div>
      ) : !data ? (
        <Empty title="Player not found" body="They may not be on this slate." />
      ) : (
        <Report
          data={data}
          marketId={params.get("market") ?? data.props[0]?.marketId ?? "pts"}
          setMarket={(m) => setParams({ market: m }, { replace: true })}
        />
      )}
    </div>
  );
}

function Report({ data, marketId, setMarket }: { data: PlayerDetail; marketId: string; setMarket: (m: string) => void }) {
  const tz = useTimeZone();
  const { byId, all } = useMarkets();
  const { data: slate } = useSlate();
  const { player, team, opponent, game } = data;
  const order = useMemo(() => Object.fromEntries(all.map((m, i) => [m.id, i])), [all]);
  const props = useMemo(() => data.props.slice().sort((a, b) => order[a.marketId] - order[b.marketId]), [data.props, order]);
  const prop = props.find((p) => p.marketId === marketId) ?? props[0];
  const market = byId[prop?.marketId ?? marketId] ?? byId.pts;
  const home = game.homeId === team.id;

  return (
    <div className="mx-auto max-w-6xl">
      <header className="px-4 pt-6 pb-4">
        <div className="text-sm text-ink-3">
          {team.city} {team.name} · {player.position}{player.height ? ` · ${player.height}` : ""}
        </div>
        <h1 className="mt-1 text-3xl leading-[1.05] tracking-[-0.01em] text-ink sm:text-[44px]">{player.name}</h1>
        <p className="mt-2 text-sm text-ink-2">
          {home ? "v" : "@"} {opponent.city} {opponent.name} · {tipOff(game.startsAt, tz)}
          {game.venue && <span className="text-ink-3"> · {game.venue}</span>}
        </p>
      </header>

      <div className="no-scrollbar flex gap-1 overflow-x-auto border-y border-line px-2 py-1.5">
        {props.map((p) => {
          const on = p.marketId === market.id;
          return (
            <button
              key={p.id}
              onClick={() => setMarket(p.marketId)}
              className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 text-sm transition-colors", on ? "bg-card-3 text-ink" : "text-ink-3 hover:text-ink")}
            >
              {byId[p.marketId].label}
              {byId[p.marketId].kind === "ou" && <span className={on ? "text-accent" : ""}><Num>{formatLine(p.line)}</Num></span>}
            </button>
          );
        })}
      </div>

      {prop ? (
        <div className="grid grid-cols-1 gap-x-10 gap-y-6 px-4 py-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
          <div className="min-w-0">
            <GameLogChart key={prop.id} log={data.log} market={market} line={prop.line} teams={slate?.teams ?? {}} opponentId={opponent.id} />
          </div>
          <Summary prop={prop} market={market} position={player.position} oppAbbr={opponent.abbr} />
        </div>
      ) : (
        <Empty title="No lines posted yet" />
      )}

      <SectionNav />

      <div className="pb-4">
        <Group id="matchup" title="Matchup"><MatchupSection data={data} /></Group>
        {prop && <Group id="odds" title="Odds"><OddsSection data={data} prop={prop} market={market} /></Group>}
        <Group id="defence" title="Defence"><DefenseSection data={data} market={market} /></Group>
        <Group id="shooting" title="Shooting"><ShootingSection data={data} /></Group>
        <Group id="similar" title="Similar players"><SimilarSection data={data} market={market} /></Group>
        <Group id="injuries" title="Injuries"><InjuriesSection data={data} /></Group>
        <Group id="rankings" title="Rankings"><RankingsSection data={data} /></Group>
      </div>

      <AveragesCarousel data={data} market={market} />
    </div>
  );
}

function Group({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <div id={`sec-${id}`} data-sec={id} className="scroll-mt-28 pt-8">
      <h2 className="px-4 pb-1 text-2xl text-ink">{title}</h2>
      {children}
    </div>
  );
}

function SectionNav() {
  const [active, setActive] = useState("matchup");
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>("[data-sec]")];
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vis) setActive((vis.target as HTMLElement).dataset.sec!);
      },
      { rootMargin: "-120px 0px -60% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    // Scroll only the tab strip, never the page.
    const strip = bar.current;
    const el = strip?.querySelector<HTMLElement>(`[data-k="${active}"]`);
    if (strip && el) strip.scrollTo({ left: el.offsetLeft - 16, behavior: "smooth" });
  }, [active]);
  return (
    <nav className="sticky top-14 z-20 border-y border-line bg-bg/95 backdrop-blur-md" aria-label="Report sections">
      <div ref={bar} className="no-scrollbar flex gap-5 overflow-x-auto px-4">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            data-k={s.id}
            onClick={() => document.getElementById(`sec-${s.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className={cn("relative shrink-0 py-3 text-sm transition-colors", active === s.id ? "text-ink" : "text-ink-3 hover:text-ink-2")}
          >
            {s.label}
            <span className={cn("absolute inset-x-0 -bottom-px h-0.5 bg-accent transition-opacity", active === s.id ? "opacity-100" : "opacity-0")} />
          </button>
        ))}
      </div>
    </nav>
  );
}

function Summary({ prop, market, position, oppAbbr }: { prop: Prop; market: MarketDef; position: string; oppAbbr: string }) {
  const adapter = useAdapter();
  const headline = useHeadline();
  const fmt = useSettings((s) => s.oddsFormat);
  const price = headline(prop);
  const book = bookMeta(adapter.books, price.book);
  const yes = market.kind === "yesno";
  const diff = prop.projection - price.line;
  const cells: { k: string; v: string; tone?: string }[] = [
    { k: "Projection", v: yes ? `${Math.round(prop.projection * 100)}%` : prop.projection.toFixed(1) },
    yes
      ? { k: "L5 hit", v: `${Math.round(prop.rates.l5 * 100)}%`, tone: rateTone(prop.rates.l5) }
      : { k: "Proj v line", v: signed(diff), tone: diff > 0 ? "text-pos" : "text-neg" },
    { k: `${oppAbbr} v ${position}s`, v: ordinal(prop.oppRank), tone: rankText(prop.oppRank) },
    yes
      ? { k: "L20 hit", v: `${Math.round(prop.rates.l20 * 100)}%`, tone: rateTone(prop.rates.l20) }
      : { k: "Model over chance", v: `${Math.round(prop.pOver * 100)}%`, tone: prop.lean === "over" ? "text-pos" : prop.lean === "under" ? "text-neg" : "text-ink" },
    { k: "L10 hit", v: `${Math.round(prop.rates.l10 * 100)}%`, tone: rateTone(prop.rates.l10) },
    { k: "Season hit", v: `${Math.round(prop.rates.szn * 100)}%`, tone: rateTone(prop.rates.szn) },
  ];
  return (
    <aside className="min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm text-ink-3">{book.id === "model" ? "Model line" : "Best price"}</div>
          <div className="mt-0.5 text-2xl text-ink">
            {yes ? market.label : <><Num>{formatLine(price.line)}</Num> <span className="text-ink-2">{market.short}</span></>}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-ink-3">
            {book.id === "model" ? "Fair odds, no bookmaker margin" : <><BookBadge code={book.code} name={book.name} size={16} /> {book.name} · {prop.prices.length} books</>}
          </div>
        </div>
        <FavStar prop={prop} className="-mr-2" />
      </div>
      <div className="mt-4"><OddsButtons prop={prop} price={price} market={market} /></div>
      <dl className="mt-5 grid grid-cols-2 border-t border-line">
        {cells.map((c, i) => (
          <div key={c.k} className={cn("border-b border-line py-3", i % 2 === 0 ? "pr-3" : "border-l pl-3")}>
            <dt className="text-xs text-ink-3">{c.k}</dt>
            <dd className={cn("mt-0.5 text-lg", c.tone ?? "text-ink")}><Num>{c.v}</Num></dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-ink-3">
        Line: the half point near recent form that splits his last 20 games most evenly. Projection weights recent games and adds the matchup and home court. Fair over {formatOdds(price.over, fmt)} is the model's {Math.round(prop.pOver * 100)}% chance as odds.
      </p>
    </aside>
  );
}
