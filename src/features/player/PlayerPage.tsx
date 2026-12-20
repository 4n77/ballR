import { useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, HeartPulse, ListOrdered, PieChart, Shield, Star, Target, Trophy, Users,
} from "lucide-react";
import { ThemeToggle } from "@/layout/AppShell";
import { TileTabs } from "@/components/Tabs";
import { Avatar, BookBadge, Chip, Empty, GradeBadge, IconButton, LeanTag, Num, Skeleton } from "@/components/ui";
import { useAdapter, useAsync, useHeadline, useMarkets } from "@/data/hooks";
import { useFavourites } from "@/store/favourites";
import { useTimeZone } from "@/store/settings";
import { formatLine, signed, tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import { HitBar } from "../feed/HitBar";
import { OddsButtons } from "../feed/OddsButtons";
import { bookMeta, MiniLog } from "../feed/PropCard";
import { MatchupSection } from "./sections/Matchup";
import { OddsSection } from "./sections/Odds";
import { DefenseSection } from "./sections/Defense";
import { ShootingSection } from "./sections/Shooting";
import { SimilarSection } from "./sections/Similar";
import { InjuriesSection } from "./sections/Injuries";
import { RankingsSection } from "./sections/Rankings";
import { AveragesCarousel } from "./AveragesCarousel";
import type { PlayerDetail, Prop } from "@/data/types";

type Section = "matchup" | "shooting" | "similar" | "injuries" | "odds" | "defense" | "rankings";

const ROW1 = [
  { value: "matchup", label: "Matchup", icon: <Trophy size={18} /> },
  { value: "shooting", label: "Shooting", icon: <Target size={18} /> },
  { value: "similar", label: "Similar", icon: <Users size={18} /> },
  { value: "injuries", label: "Injuries", icon: <HeartPulse size={18} /> },
];
const ROW2 = [
  { value: "odds", label: "Odds", icon: <PieChart size={18} /> },
  { value: "defense", label: "Defence", icon: <Shield size={18} /> },
  { value: "rankings", label: "Rankings", icon: <ListOrdered size={18} /> },
];

export function PlayerPage() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const adapter = useAdapter();
  const { data, loading } = useAsync(() => adapter.getPlayerDetail(id), [id, adapter.sport]);
  const [section, setSection] = useState<Section>("matchup");
  const favPlayers = useFavourites((s) => s.players);
  const togglePlayer = useFavourites((s) => s.togglePlayer);
  const fav = favPlayers.includes(id);

  const location = useLocation();
  const back = () => (location.key !== "default" ? nav(-1) : nav("/props"));

  return (
    <div>
      <div className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-2">
          <button onClick={back} className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-sm text-ink-2 hover:bg-card-2 hover:text-ink">
            <ArrowLeft size={18} /> Back
          </button>
          <div className="flex-1 truncate text-center text-sm text-ink-3">{data ? "Player research" : ""}</div>
          <IconButton label={fav ? "Unfollow player" : "Follow player"} onClick={() => togglePlayer(id)}>
            <Star size={18} className={fav ? "fill-accent text-accent" : ""} />
          </IconButton>
          <ThemeToggle />
        </div>
      </div>

      {loading ? (
        <div className="space-y-3 p-4">
          <Skeleton className="h-20" />
          <Skeleton className="h-40" />
          <Skeleton className="h-64" />
        </div>
      ) : !data ? (
        <Empty title="Player not found" body="They may not be on today's slate." />
      ) : (
        <PlayerBody
          data={data}
          marketId={params.get("market") ?? data.props[0]?.marketId ?? "pts"}
          setMarket={(m) => setParams({ market: m }, { replace: true })}
          section={section}
          setSection={setSection}
        />
      )}
    </div>
  );
}

function PlayerBody({
  data, marketId, setMarket, section, setSection,
}: {
  data: PlayerDetail;
  marketId: string;
  setMarket: (m: string) => void;
  section: Section;
  setSection: (s: Section) => void;
}) {
  const tz = useTimeZone();
  const { byId, all } = useMarkets();
  const { player, team, opponent, game } = data;
  const order = useMemo(() => Object.fromEntries(all.map((m, i) => [m.id, i])), [all]);
  const props = useMemo(() => data.props.slice().sort((a, b) => order[a.marketId] - order[b.marketId]), [data.props, order]);
  const prop = props.find((p) => p.marketId === marketId) ?? props[0];
  const market = byId[prop?.marketId ?? marketId] ?? byId.pts;
  const home = game.homeId === team.id;

  return (
    <div className="mx-auto max-w-6xl">
      <header className="flex items-center gap-4 px-4 pt-5 pb-4">
        <Avatar name={player.name} team={team.abbr} size={64} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5">
            <h1 className="text-2xl text-ink">{player.name}</h1>
            <span className="text-base text-ink-3">
              {player.position} · {player.height}
            </span>
          </div>
          <p className="mt-1 text-sm text-ink-2">
            {team.abbr} {home ? "vs" : "@"} {opponent.abbr}
            <span className="mx-1.5 text-ink-3">·</span>
            {tipOff(game.startsAt, tz)}
            {game.venue && <span className="text-ink-3"> · {game.venue}</span>}
          </p>
        </div>
      </header>

      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-3">
        {props.map((p) => (
          <button
            key={p.id}
            onClick={() => setMarket(p.marketId)}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm transition-colors",
              p.marketId === market.id ? "border-transparent bg-ink text-bg" : "border-line bg-card text-ink-2 hover:border-line-2",
            )}
          >
            {byId[p.marketId].label}
            {byId[p.marketId].kind === "ou" && <span className="opacity-60"><Num>{formatLine(p.line)}</Num></span>}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 px-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
        <div className="min-w-0 space-y-4 lg:sticky lg:top-[72px]">
          {prop ? <PropSummary prop={prop} position={player.position} oppAbbr={opponent.abbr} /> : <Empty title="No lines posted yet" />}
          <div className="space-y-1.5">
            <TileTabs value={section} onChange={(v) => setSection(v as Section)} items={ROW1} />
            <TileTabs value={section} onChange={(v) => setSection(v as Section)} items={ROW2} />
          </div>
        </div>

        <div key={section + market.id} className="anim-fade min-w-0 space-y-4">
          {section === "matchup" && <MatchupSection data={data} />}
          {section === "odds" && prop && <OddsSection prop={prop} market={market} />}
          {section === "defense" && <DefenseSection data={data} market={market} />}
          {section === "shooting" && <ShootingSection data={data} />}
          {section === "similar" && <SimilarSection data={data} market={market} />}
          {section === "injuries" && <InjuriesSection data={data} />}
          {section === "rankings" && <RankingsSection data={data} />}
        </div>
      </div>

      <div className="mt-6">
        <AveragesCarousel data={data} market={market} />
      </div>
    </div>
  );
}

function PropSummary({ prop, position, oppAbbr }: { prop: Prop; position: string; oppAbbr: string }) {
  const adapter = useAdapter();
  const { byId } = useMarkets();
  const headline = useHeadline();
  const price = headline(prop);
  const market = byId[prop.marketId];
  const book = bookMeta(adapter.books, price.book);
  const avg10 = prop.l10.reduce((a, b) => a + b.value, 0) / Math.max(1, prop.l10.length);
  return (
    <section className="rounded-lg border border-line bg-card">
      <div className="flex items-center justify-between gap-3 px-4 pt-4">
        <div className="flex items-center gap-2">
          <BookBadge code={book.code} name={book.name} size={22} />
          <span className="text-xl text-ink">
            {market.kind === "yesno" ? market.label : <><Num>{formatLine(price.line)}</Num> {market.label}</>}
          </span>
        </div>
        <LeanTag lean={prop.lean} />
      </div>
      <div className="grid grid-cols-3 gap-px overflow-hidden px-4 pt-4">
        <Stat label="Projection" value={market.kind === "yesno" ? `${Math.round(prop.projection * 100)}%` : String(prop.projection)} />
        <Stat label="L10 avg" value={avg10.toFixed(1)} />
        <Stat
          label="Edge"
          value={`${signed(prop.edge * 100, 0)}%`}
          tone={prop.edge > 0.03 ? "pos" : prop.edge < -0.03 ? "neg" : undefined}
        />
      </div>
      <div className="mx-4 mt-4 flex items-center gap-3 rounded-md bg-card-2 px-3 py-2">
        <span className="label shrink-0">L10</span>
        <HitBar hits={prop.l10.map((x) => x.hit)} className="min-w-0 flex-1" />
        <span className="h-5 w-px bg-line-2" />
        <span className="label shrink-0">Matchup</span>
        <GradeBadge grade={prop.grade} />
      </div>
      <div className="px-4 pt-4">
        <MiniLog prop={prop} line={price.line} />
      </div>
      <div className="px-4 pt-3 pb-4">
        <OddsButtons prop={prop} price={price} market={market} />
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <Chip>{oppAbbr} vs {position}: #{prop.oppRank} of 30</Chip>
          <Chip>{prop.prices.length} books</Chip>
        </div>
      </div>
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "pos" | "neg" }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className={cn("mt-1 text-xl", tone === "pos" ? "text-pos" : tone === "neg" ? "text-neg" : "text-ink")}>
        <Num>{value}</Num>
      </div>
    </div>
  );
}

