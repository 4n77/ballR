import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ChevronDown, Flame, Shield, Zap } from "lucide-react";
import { Empty, InjuryTag, Num, PANEL, Skeleton } from "@/components/ui";
import { PlayerFace, TeamLogo } from "@/components/media";
import { SportLogo } from "@/components/SportLogo";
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
import type { DvpTeamRow, InjuryStatus, Slate } from "@/data/types";

const POS: Record<string, string> = { G: "guards", F: "forwards", C: "centres" };
const STATS: { key: string; label: string }[] = [
  { key: "pts", label: "Points" }, { key: "reb", label: "Rebounds" }, { key: "ast", label: "Assists" }, { key: "fg3m", label: "Threes" },
];
const STATUS_ORDER: InjuryStatus[] = ["Out", "Doubtful", "Questionable", "Probable"];

function Panel({ title, icon, action, children }: { title: string; icon?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={PANEL}>
      <div className="flex items-center justify-between gap-3 px-3.5 pt-3 pb-2.5">
        <h2 className="flex items-center gap-2 text-base text-ink">{icon}{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Tonight at a glance: games, who is out, hot runs and soft matchups. The props themselves live on Props. */
export function Home() {
  const { data: slate, loading, error } = useSlate();
  const open = useUi((s) => s.open);
  const sched = useSchedule(slate);
  const teamIds = useMemo(() => new Set(sched.games.flatMap((g) => [g.homeId, g.awayId])), [sched.games]);

  if (error) return <Empty title="Couldn't load the slate" body={error.message} />;
  if (loading || !slate) {
    return (
      <div className="space-y-3 p-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-56" />
        <Skeleton className="h-56" />
      </div>
    );
  }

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
        <Tile icon={<Zap size={16} />} title="Cheat sheet" accent onClick={() => open("cheatsheet")} />
        <Tile icon={<Shield size={16} />} title="DvP" to={`/${slate.sport}/dvp`} />
      </div>

      <InjuryNews slate={slate} teamIds={teamIds} />
      <HotStreaks slate={slate} gameIds={sched.gameIds} />
      <SoftSpots slate={slate} games={sched.games} />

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

      <CheatSheet slate={slate} />
      <GamesSheet slate={slate} />
    </div>
  );
}

function Tile({ icon, title, onClick, to, accent }: { icon: ReactNode; title: string; onClick?: () => void; to?: string; accent?: boolean }) {
  const body = (
    <>
      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", accent ? "bg-accent-soft text-accent" : "bg-card-3 text-ink-2")}>{icon}</span>
      <span className="min-w-0 flex-1 truncate text-sm text-ink">{title}</span>
      <ArrowRight size={14} className="text-ink-3" />
    </>
  );
  const cls = cn(PANEL, "flex items-center gap-2.5 px-3 py-3 text-left transition-colors hover:border-accent");
  return to ? <Link to={to} className={cls}>{body}</Link> : <button onClick={onClick} className={cls}>{body}</button>;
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

/** Official injury report for the teams in view: starters first, then by status. G League assignments left out. */
function InjuryNews({ slate, teamIds }: { slate: Slate; teamIds: Set<string> }) {
  const injuries = useInjuries();
  const adapter = useAdapter();
  const [all, setAll] = useState(false);
  const rows = useMemo(() => Object.entries(injuries?.players ?? {})
    .map(([id, inj]) => ({ id, inj, p: slate.players[id] }))
    .filter((r) => r.p && teamIds.has(r.p.teamId) && !/^G League/i.test(r.inj.reason))
    .sort((a, b) => Number(b.p.role === "starter") - Number(a.p.role === "starter") || STATUS_ORDER.indexOf(a.inj.status) - STATUS_ORDER.indexOf(b.inj.status)),
  [injuries, slate, teamIds]);
  if (!injuries) return null;
  const shown = all ? rows : rows.slice(0, 6);
  return (
    <Panel title="Injury report" action={<span className="text-[11px] text-ink-3">{injuries.report}</span>}>
      {rows.length === 0 ? (
        <div className="border-t border-line px-4 py-4 text-sm text-ink-3">Nobody listed yet.</div>
      ) : (
        <ul className="border-t border-line">
          {shown.map(({ id, inj, p }) => (
            <li key={id} className="border-b border-line last:border-b-0">
              <Link to={playerHref(adapter.sport, p)} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-card-2">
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
      )}
      {rows.length > 6 && (
        <button onClick={() => setAll(!all)} className="w-full border-t border-line py-2.5 text-xs text-ink-3 hover:text-ink">
          {all ? "Show fewer" : "Show all"}
        </button>
      )}
    </Panel>
  );
}

/** Longest current runs over the line, one per player. */
function HotStreaks({ slate, gameIds }: { slate: Slate; gameIds: Set<string> }) {
  const { byId } = useMarkets();
  const adapter = useAdapter();
  const rows = useMemo(() => {
    const seen = new Set<string>();
    return slate.props
      .filter((p) => gameIds.has(p.gameId) && byId[p.marketId]?.kind === "ou" && p.streak >= 4)
      .sort((a, b) => b.streak - a.streak || b.rates.l10 - a.rates.l10)
      .filter((p) => (seen.has(p.playerId) ? false : (seen.add(p.playerId), true)))
      .slice(0, 5);
  }, [slate, gameIds, byId]);
  if (!rows.length) return null;
  return (
    <Panel title="On a run" icon={<Flame size={16} className="text-warn" />}>
      <ul className="border-t border-line">
        {rows.map((p) => {
          const pl = slate.players[p.playerId];
          return (
            <li key={p.id} className="border-b border-line last:border-b-0">
              <Link
                to={playerHref(adapter.sport, pl, { market: p.marketId, line: p.line, game: p.gameId })}
                className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-card-2"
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
    </Panel>
  );
}

/** Tonight's defences that give up the most to a position, by stat. */
function SoftSpots({ slate, games }: { slate: Slate; games: Slate["games"] }) {
  const adapter = useAdapter();
  const tables = useAsync(() => Promise.all(["G", "F", "C"].map((g) => adapter.getDvpTable("pos", g, "szn"))), [adapter.sport]);
  const rows = useMemo(() => {
    if (!tables.data) return [];
    const out: { def: string; att: string; pos: string; stat: string; rank: number; vs: number }[] = [];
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
    return out.sort((a, b) => b.rank - a.rank || b.vs - a.vs).slice(0, 5);
  }, [tables.data, games]);
  if (!rows.length) return null;
  return (
    <Panel title="Soft spots" action={<Link to={`/${slate.sport}/dvp`} className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-accent">DvP <ArrowRight size={12} /></Link>}>
      <ul className="border-t border-line">
        {rows.map((r) => (
          <li key={`${r.def}-${r.pos}-${r.stat}`} className="flex items-center gap-3 border-b border-line px-3.5 py-2.5 last:border-b-0">
            <TeamLogo team={slate.teams[r.def]} size={28} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-ink">{slate.teams[r.def].abbr} v {POS[r.pos]}</span>
              <span className="block truncate text-xs text-ink-3">{r.stat} · {slate.teams[r.att].abbr} {POS[r.pos]} up</span>
            </span>
            <span className="text-right">
              <span className="block text-sm text-pos"><Num>{`+${Math.round(r.vs * 100)}%`}</Num></span>
              <span className="block text-[10px] text-ink-3">{r.rank === 30 ? "softest" : `${31 - r.rank}${["", "st", "nd", "rd"][31 - r.rank] ?? "th"} softest`}</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
