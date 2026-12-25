import { useMemo, useState, type ReactNode } from "react";
import { WeatherChip } from "@/components/WeatherChip";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ArrowUpRight, ChevronDown, Flame, Shield, X, Zap } from "lucide-react";
import { Empty, InjuryCross, InjuryTag, Num, PANEL, Skeleton, leagueTeams } from "@/components/ui";
import { PlayerFace, TeamLogo } from "@/components/media";
import { SportLogo } from "@/components/SportLogo";
import { Sheet } from "@/components/Sheet";
import { useAdapter, useAsync, useInjuries, useMarkets, useSlate } from "@/data/hooks";
import { useFeed } from "@/store/feed";
import { useSettings, useTimeZone } from "@/store/settings";
import { useUi } from "@/store/ui";
import { SPORTS } from "@/data/sports";
import { formatLine, relTime, shortName, tipOff } from "@/lib/format";
import { playerHref } from "@/lib/links";
import { cn } from "@/lib/cn";
import { CheatSheet, GamesSheet } from "../feed/FeedSheets";
import { useSchedule } from "../feed/useSchedule";
import type { DvpTeamRow, Injury, InjuryStatus, Player, Prop, Slate } from "@/data/types";
import { pickable } from "@/data/types";

const STATS: { key: string; label: string }[] = [
  { key: "pts", label: "Points" }, { key: "reb", label: "Rebounds" }, { key: "ast", label: "Assists" }, { key: "fg3m", label: "Threes" },
];
/** NFL soft spots: the stat that pays for each position. */
const NFL_STATS: Record<string, { key: string; label: string }[]> = {
  QB: [{ key: "pyd", label: "Passing yards" }, { key: "ptd", label: "Passing TDs" }],
  RB: [{ key: "ryd", label: "Rushing yards" }, { key: "td", label: "Touchdowns" }],
  WR: [{ key: "recyd", label: "Receiving yards" }, { key: "rec", label: "Receptions" }],
  TE: [{ key: "recyd", label: "Receiving yards" }, { key: "rec", label: "Receptions" }],
};
const STATUS_ORDER: InjuryStatus[] = ["Out", "Doubtful", "Questionable", "Probable"];
type Pane = "injuries" | "streaks" | "soft" | null;

/* ---------------------------------------------------------------- data */

interface InjRow { id: string; inj: Injury; p: Player }
interface SoftRow { def: string; att: string; pos: string; stat: string; rank: number; vs: number }

/** Official report for the teams in view: starters first, then by status. G League assignments left out. */
function useInjuryRows(slate: Slate | null, teamIds: Set<string>) {
  const injuries = useInjuries();
  const rows = useMemo<InjRow[]>(() => !slate ? [] : Object.entries(injuries?.players ?? {})
    .map(([id, inj]) => ({ id, inj, p: slate.players[id] }))
    .filter((r) => r.p && teamIds.has(r.p.teamId) && !/^G League/i.test(r.inj.reason))
    .sort((a, b) => Number(b.p.role === "starter") - Number(a.p.role === "starter") || STATUS_ORDER.indexOf(a.inj.status) - STATUS_ORDER.indexOf(b.inj.status)),
  [injuries, slate, teamIds]);
  return { rows, report: injuries?.report ?? null };
}

/** Longest current runs over the line, one per player. */
function useStreakRows(slate: Slate | null, gameIds: Set<string>) {
  const { byId } = useMarkets();
  return useMemo<Prop[]>(() => {
    if (!slate) return [];
    const seen = new Set<string>();
    return slate.props
      .filter((p) => gameIds.has(p.gameId) && byId[p.marketId]?.kind === "ou" && pickable(byId[p.marketId], p.line) && p.streak >= 4)
      .sort((a, b) => b.streak - a.streak || b.rates.l10 - a.rates.l10)
      .filter((p) => (seen.has(p.playerId) ? false : (seen.add(p.playerId), true)))
      .slice(0, 10);
  }, [slate, gameIds, byId]);
}

/** Tonight's defences that give up the most to a position, by stat. */
function useSoftRows(games: Slate["games"]) {
  const adapter = useAdapter();
  const positions = adapter.positions;
  const tables = useAsync(() => Promise.all(positions.map((g) => adapter.getDvpTable("pos", g, "szn"))), [adapter.sport]);
  return useMemo<SoftRow[]>(() => {
    // The tables can still be the last sport's for a moment after switching.
    if (!tables.data || tables.data.length !== positions.length) return [];
    const out: SoftRow[] = [];
    for (const g of games) {
      for (const [def, att] of [[g.homeId, g.awayId], [g.awayId, g.homeId]]) {
        positions.forEach((pos, i) => {
          const row: DvpTeamRow | undefined = tables.data![i].find((r) => r.teamId === def);
          const n = tables.data![i].length;
          for (const s of adapter.sport === "nfl" ? NFL_STATS[pos] ?? [] : STATS) {
            const v = row?.stats[s.key];
            if (v && v.rank >= n - 5) out.push({ def, att, pos, stat: s.label, rank: v.rank, vs: v.vsLeague });
          }
        });
      }
    }
    return out.sort((a, b) => b.rank - a.rank || b.vs - a.vs).slice(0, 10);
  }, [tables.data, games, positions, adapter.sport]);
}

const softest = (rank: number) => (rank === leagueTeams ? "Softest" : `${leagueTeams + 1 - rank}${["", "st", "nd", "rd"][leagueTeams + 1 - rank] ?? "th"} softest`);

/** Tonight's best overs or unders: the model and recent form agree. Injured players left out. */
function usePickRows(slate: Slate | null, gameIds: Set<string>) {
  const { byId, visible } = useMarkets();
  const injuries = useInjuries();
  return useMemo(() => {
    if (!slate) return { over: [] as Prop[], under: [] as Prop[] };
    const vis = new Set(visible.map((m) => m.id));
    const hurt = (id: string) => ["Out", "Doubtful"].includes(injuries?.players[id]?.status ?? "");
    const pool = slate.props.filter((p) => gameIds.has(p.gameId) && vis.has(p.marketId) && byId[p.marketId]?.kind === "ou" && !byId[p.marketId]?.noValue && pickable(byId[p.marketId], p.line) && !hurt(p.playerId));
    const top = (list: Prop[]) => {
      const seen = new Set<string>();
      return list.filter((p) => (seen.has(p.playerId) ? false : (seen.add(p.playerId), true))).slice(0, 5);
    };
    return {
      over: top(pool.filter((p) => p.lean === "over" && p.hits >= 6).sort((a, b) => b.pOver - a.pOver)),
      under: top(pool.filter((p) => p.lean === "under" && p.hits <= 4).sort((a, b) => a.pOver - b.pOver)),
    };
  }, [slate, gameIds, byId, visible, injuries]);
}

/* ---------------------------------------------------------------- NFL launch banner */

const NFL_BANNER_KEY = "ballr.nflBanner";

/** Slim lime strip pointing to NFL. Closing it keeps it closed on this device. */
function NflBanner() {
  const sport = useSettings((s) => s.sport);
  const setSport = useSettings((s) => s.setSport);
  const nav = useNavigate();
  const [shut, setShut] = useState(() => localStorage.getItem(NFL_BANNER_KEY) === "closed");
  if (shut || sport === "nfl") return null;
  const close = () => { localStorage.setItem(NFL_BANNER_KEY, "closed"); setShut(true); };
  return (
    <div className="flex h-9 items-center gap-2 rounded-lg bg-accent pr-1 pl-3 text-sm text-accent-ink">
      <button onClick={() => { setSport("nfl"); nav("/"); window.scrollTo(0, 0); }} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <span className="font-bold">NFL</span>
        <span className="truncate">Live now</span>
        <span className="ml-auto inline-flex shrink-0 items-center gap-1 font-semibold">Take me there <ArrowRight size={14} /></span>
      </button>
      <button onClick={close} aria-label="Close" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-black/10"><X size={15} /></button>
    </div>
  );
}

/* ---------------------------------------------------------------- page */

/** Tonight at a glance: the games, then cards that show their top rows and open the full list. */
export function Home() {
  const { data: slate, loading, error } = useSlate();
  const open = useUi((s) => s.open);
  const sched = useSchedule(slate);
  const teamIds = useMemo(() => new Set(sched.games.flatMap((g) => [g.homeId, g.awayId])), [sched.games]);
  const inj = useInjuryRows(slate, teamIds);
  const streaks = useStreakRows(slate, sched.gameIds);
  const adapter = useAdapter();
  const soft = useSoftRows(sched.games);
  const picks = usePickRows(slate, sched.gameIds);
  const [side, setSide] = useState<"over" | "under">("over");
  const [pane, setPane] = useState<Pane>(null);

  if (error) return <Empty title="Couldn't load the slate" body={error.message} />;
  if (loading || !slate) {
    return (
      <div className="space-y-3 p-3">
        <Skeleton className="h-24" />
        <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
      </div>
    );
  }

  return (
    <div className="space-y-3 px-3 pt-3 pb-6">
      <NflBanner />
      <div className="flex items-center justify-between gap-3 px-1">
        <button onClick={() => open("games")} className="inline-flex items-center gap-1.5 text-xl text-ink" aria-label="Pick day and games">
          {sched.label} <ChevronDown size={16} className="text-ink-3" />
        </button>
        <span className="text-xs text-ink-3">updated {relTime(slate.generatedAt)}</span>
      </div>

      <Games slate={slate} games={sched.games} />

      <div className="grid items-start gap-3 md:grid-cols-2">
        <Card
          icon={<Zap size={15} />} tone="accent" title="Best picks" onMore={() => open("cheatsheet")}
          extra={
            <div className="flex rounded-md border border-line p-0.5 text-xs">
              {(["over", "under"] as const).map((k) => (
                <button key={k} onClick={() => setSide(k)} aria-pressed={side === k}
                  className={cn("h-6 rounded-[4px] px-2 capitalize transition-colors", side === k ? (k === "over" ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg") : "text-ink-3 hover:text-ink")}>
                  {k}s
                </button>
              ))}
            </div>
          }
        >
          <PickList slate={slate} rows={picks[side]} />
        </Card>

        <Card icon={<Flame size={15} />} tone="warn" title="On a run" onMore={streaks.length > 4 ? () => setPane("streaks") : undefined}>
          <StreakList slate={slate} rows={streaks.slice(0, 5)} />
        </Card>

        <Card icon={<Shield size={15} />} tone="pos" title="Soft spots" onMore={soft.length > 4 ? () => setPane("soft") : undefined}>
          <SoftList slate={slate} rows={soft.slice(0, 5)} />
        </Card>

        <Card icon={<InjuryCross status="Out" size={13} />} tone="neg" title="Injuries" sub={inj.report ?? undefined} onMore={inj.rows.length > 5 ? () => setPane("injuries") : undefined}>
          <InjuryList slate={slate} rows={inj.rows.slice(0, 5)} empty={inj.report ? "Nobody listed for these games" : "No report yet"} />
        </Card>
      </div>

      <section className={cn(PANEL, "flex items-center gap-3 px-3.5 py-3")}>
        <span className="shrink-0 text-xs text-ink-3">Soon</span>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {SPORTS.filter((s) => s.status === "soon").map((s) => (
            <span key={s.id} aria-disabled className="flex shrink-0 items-center gap-1.5 rounded-full border border-line py-1 pr-2.5 pl-1.5 text-xs text-ink-3">
              <SportLogo sport={s} size={16} /> {s.short}
            </span>
          ))}
        </div>
      </section>

      {SPORTS.filter((s) => s.status === "external" && s.href).map((s) => (
        <a key={s.id} href={s.href} target="_blank" rel="noopener noreferrer"
          className={cn(PANEL, "flex items-center gap-3 px-3.5 py-3 transition-colors hover:border-accent")}>
          <SportLogo sport={s} size={32} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-ink">{s.name} is on {s.brand}</span>
            <span className="block text-xs text-ink-3">Separate site and subscription</span>
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-accent">Take me there <ArrowUpRight size={14} /></span>
        </a>
      ))}

      <Sheet open={pane === "injuries"} onClose={() => setPane(null)} title="Injury report" subtitle={`${adapter.sport === "nfl" ? "NFL" : "NBA"} official${inj.report ? ` · ${inj.report}` : ""}`}>
        <div className="-mx-4"><InjuryList slate={slate} rows={inj.rows} onPick={() => setPane(null)} empty="Nobody listed for these games yet." /></div>
      </Sheet>
      <Sheet open={pane === "streaks"} onClose={() => setPane(null)} title="On a run" subtitle="Straight games over the line">
        <div className="-mx-4"><StreakList slate={slate} rows={streaks} onPick={() => setPane(null)} /></div>
      </Sheet>
      <Sheet
        open={pane === "soft"}
        onClose={() => setPane(null)}
        title="Soft spots"
        subtitle="Defences that give up the most, this season"
        footer={<Link to={`/${slate.sport}/dvp`} onClick={() => setPane(null)} className="flex h-10 items-center justify-center gap-1 rounded-md border border-line-2 text-sm text-ink hover:border-accent">Full DvP table <ArrowRight size={14} /></Link>}
      >
        <div className="-mx-4"><SoftList slate={slate} rows={soft} /></div>
      </Sheet>
      <CheatSheet slate={slate} />
      <GamesSheet slate={slate} />
    </div>
  );
}

const TONE = { accent: "bg-accent-soft text-accent", warn: "bg-warn-soft text-warn", pos: "bg-pos-soft text-pos", neg: "bg-neg-soft text-neg" };

/** A card with its top rows inline. "All" opens the full list. */
function Card({ icon, tone, title, sub, extra, onMore, children }: {
  icon: ReactNode; tone: keyof typeof TONE; title: string; sub?: string; extra?: ReactNode; onMore?: () => void; children: ReactNode;
}) {
  return (
    <section className={PANEL}>
      <header className="flex items-center gap-2.5 border-b border-line px-3.5 py-2.5">
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", TONE[tone])}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-ink">{title}</span>
          {sub && <span className="block truncate text-[11px] text-ink-3">{sub}</span>}
        </span>
        {extra}
        {onMore && (
          <button onClick={onMore} className="inline-flex h-7 items-center gap-0.5 rounded-md px-1.5 text-xs text-ink-3 hover:text-ink">
            All <ArrowRight size={12} />
          </button>
        )}
      </header>
      {children}
    </section>
  );
}

/** Big game tiles: both logos and tip-off. Tap for that game's props. */
function Games({ slate, games }: { slate: Slate; games: Slate["games"] }) {
  const tz = useTimeZone();
  const nav = useNavigate();
  const setGames = useFeed((s) => s.setGames);
  if (!games.length) return <div className={cn(PANEL, "px-4 py-6 text-center text-sm text-ink-3")}>No games on this day.</div>;
  const Side = ({ id }: { id: string }) => (
    <span className="flex min-w-0 flex-col items-center gap-1">
      <TeamLogo team={slate.teams[id]} size={34} />
      <span className="text-sm text-ink">{slate.teams[id].abbr}</span>
    </span>
  );
  return (
    <ul className="no-scrollbar -mx-3 flex snap-x gap-2 overflow-x-auto px-3">
      {games.map((g) => (
        <li key={g.id} className="shrink-0 snap-start">
          <button
            onClick={() => { setGames([g.id]); nav("/props"); }}
            className={cn(PANEL, "flex w-[150px] flex-col gap-2 px-3 pt-3 pb-2.5 transition-colors hover:border-accent")}
          >
            <span className="grid grid-cols-[1fr_auto_1fr] items-center gap-1">
              <Side id={g.awayId} />
              <span className="text-xs text-ink-3">@</span>
              <Side id={g.homeId} />
            </span>
            {/* Weather sits beside the time as an icon, so every card keeps the same height. */}
            <span className="flex items-center justify-center gap-1.5 border-t border-line pt-2 text-center text-xs whitespace-nowrap text-ink-2">
              {tipOff(g.startsAt, tz)}
              <WeatherChip weather={g.weather} label={false} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------------------------------------- sheet lists */

function InjuryList({ slate, rows, onPick, empty }: { slate: Slate; rows: InjRow[]; onPick?: () => void; empty: string }) {
  const adapter = useAdapter();
  if (!rows.length) return <p className="px-4 py-4 text-sm text-ink-3">{empty}</p>;
  return (
    <ul>
      {rows.map(({ id, inj, p }) => (
        <li key={id} className="border-b border-line last:border-b-0">
          <Link to={playerHref(adapter.sport, p)} onClick={onPick} className="flex items-center gap-3 px-4 py-2.5 hover:bg-card-2">
            <PlayerFace player={p} team={slate.teams[p.teamId]} size={32} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-ink">{p.name}</span>
              <span className="block truncate text-xs text-ink-3">{slate.teams[p.teamId]?.abbr} · {inj.reason || inj.status}</span>
            </span>
            <InjuryTag injury={inj} reason={false} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function StreakList({ slate, rows, onPick }: { slate: Slate; rows: Prop[]; onPick?: () => void }) {
  const { byId } = useMarkets();
  const adapter = useAdapter();
  if (!rows.length) return <p className="px-4 py-4 text-sm text-ink-3">No player is on a run of four or more.</p>;
  return (
    <ul>
      {rows.map((p) => {
        const pl = slate.players[p.playerId];
        return (
          <li key={p.id} className="border-b border-line last:border-b-0">
            <Link
              to={playerHref(adapter.sport, pl, { market: p.marketId, line: p.line, game: p.gameId })}
              onClick={onPick}
              className="flex items-center gap-3 px-4 py-2.5 hover:bg-card-2"
            >
              <PlayerFace player={pl} team={slate.teams[pl.teamId]} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-ink">{shortName(pl.name)}</span>
                <span className="block text-xs text-ink-3">O <Num>{formatLine(p.line)}</Num> {byId[p.marketId]?.short}</span>
              </span>
              <span className="flex items-end gap-[3px]" aria-hidden>
                {p.recent.slice(-8).map((r, i) => (
                  <span key={i} className={cn("w-1.5 rounded-full", r.value > p.line ? "h-5 bg-pos" : "h-3 bg-neg/60")} />
                ))}
              </span>
              <span className="w-7 text-right text-lg text-pos"><Num>{String(p.streak)}</Num></span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function SoftList({ slate, rows }: { slate: Slate; rows: SoftRow[] }) {
  const POS = useAdapter().positionNames;
  if (!rows.length) return <p className="px-4 py-4 text-sm text-ink-3">No defence ranks in the softest six for these games.</p>;
  return (
    <ul>
      {rows.map((r) => (
        <li key={`${r.def}-${r.pos}-${r.stat}`} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
          <TeamLogo team={slate.teams[r.def]} size={28} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-ink">{slate.teams[r.def].abbr} v {POS[r.pos]}</span>
            <span className="block truncate text-xs text-ink-3">{r.stat} · {slate.teams[r.att].abbr} {POS[r.pos]} up</span>
          </span>
          <span className="text-right">
            <span className="block text-sm text-pos"><Num>{`+${Math.round(r.vs * 100)}%`}</Num></span>
            <span className="block text-[10px] text-ink-3">{softest(r.rank)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function PickList({ slate, rows }: { slate: Slate; rows: Prop[] }) {
  const { byId } = useMarkets();
  const adapter = useAdapter();
  if (!rows.length) return <p className="px-4 py-4 text-sm text-ink-3">Nothing qualifies right now.</p>;
  return (
    <ul>
      {rows.map((p) => {
        const pl = slate.players[p.playerId];
        const over = p.lean === "over";
        return (
          <li key={p.id} className="border-b border-line last:border-b-0">
            <Link to={playerHref(adapter.sport, pl, { market: p.marketId, line: p.line, game: p.gameId })} className="flex items-center gap-3 px-4 py-2.5 hover:bg-card-2">
              <PlayerFace player={pl} team={slate.teams[pl.teamId]} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-ink">{shortName(pl.name)}</span>
                <span className="block text-xs text-ink-3">{over ? "O" : "U"} <Num>{formatLine(p.line)}</Num> {byId[p.marketId]?.short} · <Num>{`${p.hits}/10`}</Num></span>
              </span>
              <span className={cn("text-right text-base", over ? "text-pos" : "text-neg")}>
                <Num>{`${Math.round((over ? p.pOver : 1 - p.pOver) * 100)}%`}</Num>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
