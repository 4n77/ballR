import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ChevronDown, Flame, Shield, Zap } from "lucide-react";
import { Empty, InjuryCross, InjuryTag, Num, PANEL, Skeleton } from "@/components/ui";
import { PlayerFace, TeamLogo } from "@/components/media";
import { SportLogo } from "@/components/SportLogo";
import { Sheet } from "@/components/Sheet";
import { useAdapter, useAsync, useInjuries, useMarkets, useSlate } from "@/data/hooks";
import { useFeed } from "@/store/feed";
import { useTimeZone } from "@/store/settings";
import { useUi } from "@/store/ui";
import { SPORTS } from "@/data/sports";
import { formatLine, relTime, shortName, tipOff } from "@/lib/format";
import { playerHref } from "@/lib/links";
import { cn } from "@/lib/cn";
import { CheatSheet, GamesSheet } from "../feed/FeedSheets";
import { useSchedule } from "../feed/useSchedule";
import type { DvpTeamRow, Injury, InjuryStatus, Player, Prop, Slate } from "@/data/types";

const POS: Record<string, string> = { G: "guards", F: "forwards", C: "centres" };
const STATS: { key: string; label: string }[] = [
  { key: "pts", label: "Points" }, { key: "reb", label: "Rebounds" }, { key: "ast", label: "Assists" }, { key: "fg3m", label: "Threes" },
];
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
      .filter((p) => gameIds.has(p.gameId) && byId[p.marketId]?.kind === "ou" && p.streak >= 4)
      .sort((a, b) => b.streak - a.streak || b.rates.l10 - a.rates.l10)
      .filter((p) => (seen.has(p.playerId) ? false : (seen.add(p.playerId), true)))
      .slice(0, 10);
  }, [slate, gameIds, byId]);
}

/** Tonight's defences that give up the most to a position, by stat. */
function useSoftRows(games: Slate["games"]) {
  const adapter = useAdapter();
  const tables = useAsync(() => Promise.all(["G", "F", "C"].map((g) => adapter.getDvpTable("pos", g, "szn"))), [adapter.sport]);
  return useMemo<SoftRow[]>(() => {
    if (!tables.data) return [];
    const out: SoftRow[] = [];
    for (const g of games) {
      for (const [def, att] of [[g.homeId, g.awayId], [g.awayId, g.homeId]]) {
        ["G", "F", "C"].forEach((pos, i) => {
          const row: DvpTeamRow | undefined = tables.data![i].find((r) => r.teamId === def);
          for (const s of STATS) {
            const v = row?.stats[s.key];
            if (v && v.rank >= 25) out.push({ def, att, pos, stat: s.label, rank: v.rank, vs: v.vsLeague });
          }
        });
      }
    }
    return out.sort((a, b) => b.rank - a.rank || b.vs - a.vs).slice(0, 10);
  }, [tables.data, games]);
}

const softest = (rank: number) => (rank === 30 ? "Softest" : `${31 - rank}${["", "st", "nd", "rd"][31 - rank] ?? "th"} softest`);

/* ---------------------------------------------------------------- page */

/** Tonight at a glance: the games, then four tiles that open the detail. The props themselves live on Props. */
export function Home() {
  const { data: slate, loading, error } = useSlate();
  const open = useUi((s) => s.open);
  const sched = useSchedule(slate);
  const teamIds = useMemo(() => new Set(sched.games.flatMap((g) => [g.homeId, g.awayId])), [sched.games]);
  const inj = useInjuryRows(slate, teamIds);
  const streaks = useStreakRows(slate, sched.gameIds);
  const soft = useSoftRows(sched.games);
  const { byId } = useMarkets();
  const [pane, setPane] = useState<Pane>(null);

  if (error) return <Empty title="Couldn't load the slate" body={error.message} />;
  if (loading || !slate) {
    return (
      <div className="space-y-3 p-3">
        <Skeleton className="h-28" />
        <div className="grid grid-cols-2 gap-3"><Skeleton className="aspect-square" /><Skeleton className="aspect-square" /><Skeleton className="aspect-square" /><Skeleton className="aspect-square" /></div>
      </div>
    );
  }

  const topStreak = streaks[0];
  const topSoft = soft[0];

  return (
    <div className="space-y-3 px-3 pt-3 pb-6">
      <div className="flex items-center justify-between gap-3 px-1">
        <button onClick={() => open("games")} className="inline-flex items-center gap-1.5 text-xl text-ink" aria-label="Pick day and games">
          {sched.label} <ChevronDown size={16} className="text-ink-3" />
        </button>
        <span className="text-xs text-ink-3">updated {relTime(slate.generatedAt)}</span>
      </div>

      <Games slate={slate} games={sched.games} />

      <div className="grid grid-cols-2 gap-3">
        <Tile icon={<span className="flex h-8 w-8 items-center justify-center rounded-lg bg-neg-soft"><InjuryCross status="Out" size={14} /></span>} title="Injuries" onClick={() => setPane("injuries")}>
          {inj.rows.length ? (
            <div className="space-y-1.5">
              {inj.rows.slice(0, 3).map((r) => (
                <div key={r.id} className="flex items-center gap-1.5">
                  <InjuryCross status={r.inj.status} size={11} />
                  <span className="min-w-0 truncate text-xs text-ink-2">{shortName(r.p.name)}</span>
                </div>
              ))}
            </div>
          ) : <span className="text-xs text-ink-3">{inj.report ? "Nobody listed" : "No report yet"}</span>}
        </Tile>

        <Tile icon={<span className="flex h-8 w-8 items-center justify-center rounded-lg bg-warn-soft text-warn"><Flame size={16} /></span>} title="On a run" onClick={() => setPane("streaks")}>
          {topStreak ? (
            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                <PlayerFace player={slate.players[topStreak.playerId]} team={slate.teams[slate.players[topStreak.playerId].teamId]} size={34} />
                <div className="mt-1.5 truncate text-xs text-ink-2">{shortName(slate.players[topStreak.playerId].name)}</div>
                <div className="truncate text-[11px] text-ink-3">O <Num>{formatLine(topStreak.line)}</Num> {byId[topStreak.marketId]?.short}</div>
              </div>
              <span className="text-3xl leading-none text-pos"><Num>{String(topStreak.streak)}</Num></span>
            </div>
          ) : <span className="text-xs text-ink-3">No long runs</span>}
        </Tile>

        <Tile icon={<span className="flex h-8 w-8 items-center justify-center rounded-lg bg-pos-soft text-pos"><Shield size={16} /></span>} title="Soft spots" onClick={() => setPane("soft")}>
          {topSoft ? (
            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                <TeamLogo team={slate.teams[topSoft.def]} size={34} />
                <div className="mt-1.5 truncate text-xs text-ink-2">v {POS[topSoft.pos]}</div>
                <div className="truncate text-[11px] text-ink-3">{topSoft.stat}</div>
              </div>
              <span className="shrink-0 text-xl leading-none text-pos"><Num>{`+${Math.round(topSoft.vs * 100)}%`}</Num></span>
            </div>
          ) : <span className="text-xs text-ink-3">Nothing stands out</span>}
        </Tile>

        <Tile icon={<span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent"><Zap size={16} /></span>} title="Cheat sheet" onClick={() => open("cheatsheet")}>
          <span className="text-xs text-ink-3">Best picks by stat</span>
        </Tile>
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

      <Sheet open={pane === "injuries"} onClose={() => setPane(null)} title="Injury report" subtitle={inj.report ? `NBA official · ${inj.report}` : "NBA official"}>
        <InjuryList slate={slate} rows={inj.rows} onPick={() => setPane(null)} />
      </Sheet>
      <Sheet open={pane === "streaks"} onClose={() => setPane(null)} title="On a run" subtitle="Straight games over the line">
        <StreakList slate={slate} rows={streaks} onPick={() => setPane(null)} />
      </Sheet>
      <Sheet
        open={pane === "soft"}
        onClose={() => setPane(null)}
        title="Soft spots"
        subtitle="Defences that give up the most, this season"
        footer={<Link to={`/${slate.sport}/dvp`} onClick={() => setPane(null)} className="flex h-10 items-center justify-center gap-1 rounded-md border border-line-2 text-sm text-ink hover:border-accent">Full DvP table <ArrowRight size={14} /></Link>}
      >
        <SoftList slate={slate} rows={soft} />
      </Sheet>
      <CheatSheet slate={slate} />
      <GamesSheet slate={slate} />
    </div>
  );
}

/** Square tile: icon and title on top, a small preview below. */
function Tile({ icon, title, onClick, children }: { icon: ReactNode; title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} className={cn(PANEL, "flex aspect-square flex-col justify-between p-3.5 text-left transition-colors hover:border-accent")}>
      <span className="flex items-center justify-between gap-2">
        {icon}
        <ArrowRight size={14} className="text-ink-3" />
      </span>
      <span className="block min-w-0">
        <span className="mb-2 block text-base text-ink">{title}</span>
        {children}
      </span>
    </button>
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
            <span className="border-t border-line pt-2 text-center text-xs text-ink-2">{tipOff(g.startsAt, tz)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------------------------------------- sheet lists */

function InjuryList({ slate, rows, onPick }: { slate: Slate; rows: InjRow[]; onPick: () => void }) {
  const adapter = useAdapter();
  if (!rows.length) return <p className="py-4 text-sm text-ink-3">Nobody listed for these games yet.</p>;
  return (
    <ul className="-mx-4">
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

function StreakList({ slate, rows, onPick }: { slate: Slate; rows: Prop[]; onPick: () => void }) {
  const { byId } = useMarkets();
  const adapter = useAdapter();
  if (!rows.length) return <p className="py-4 text-sm text-ink-3">No player is on a run of four or more.</p>;
  return (
    <ul className="-mx-4">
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
  if (!rows.length) return <p className="py-4 text-sm text-ink-3">No defence ranks in the softest six for these games.</p>;
  return (
    <ul className="-mx-4">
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
