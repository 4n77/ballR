import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Empty, IconButton, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { soccerTraits } from "@/data/soccer/traits";
import { TraitList } from "@/features/player/Traits";
import { useSide } from "@/store/side";
import { PLAYER_STATS } from "@/data/soccer/markets";
import { over } from "@/data/soccer/math";
import { EMPTY, applyFilter, dvpTable, index, playerGames, type Filter, type Pos } from "@/data/soccer/analysis";
import type { SoccerWorld } from "@/data/soccer/world";
import type { PlayerStatKey, RawFixture } from "@/data/soccer/types";
import type { Team } from "@/data/types";
import { Face, clubName, propsFor, useSoccer } from "./common";
import { SoccerViewContext, abbr, type DefCell, type SoccerView, type StatDef } from "./player/view";
import { Hero } from "./player/Hero";
import { SoccerFilterSheet } from "./player/Filters";
import { GameLog, Splits, TeamNews, label } from "./player/Sections";
import { SoccerStatWeb } from "./player/StatWeb";
import { PlayerShotMap } from "./player/ShotMap";

const POS: Record<string, string> = { G: "Goalkeeper", D: "Defender", M: "Midfielder", F: "Forward" };
const MAX: Record<PlayerStatKey, number> = { goals: 3.5, assists: 2.5, ga: 3.5, shots: 10.5, sot: 6.5, obsot: 3.5, yellow: 1.5, fouls: 6.5, tackles: 8.5, passes: 120.5, fouled: 6.5, saves: 10.5 };

/** One player's season, built like the NBA page: a chart against a line you can drag, filters, splits and team news. */
export function SoccerPlayer() {
  const { id } = useParams();
  const { data: w, loading, error } = useSoccer();
  if (error) return <Empty title="Couldn't load soccer" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-20" /><Skeleton className="h-96" /></div>;
  return <Page key={id} w={w} pid={Number(id)} />;
}

function Page({ w, pid }: { w: SoccerWorld; pid: number }) {
  return <SoccerPlayerView w={w} pid={pid} />;
}

/**
 * The player page, or with fixture set just its chart, for the match page's player props. Stat and line
 * live in the URL either way, so the match page's market chips and the chart stay in step.
 */
export function SoccerPlayerView({ w, pid, fixture }: { w: SoccerWorld; pid: number; fixture?: RawFixture }) {
  const [q, setQ] = useSearchParams();
  const nav = useNavigate();
  const { side, setSide } = useSide();
  const player = w.players.get(pid);
  const all = useMemo(() => playerGames(w, pid), [w, pid]);
  const traits = useMemo(() => soccerTraits(w, pid), [w, pid]);
  const team = all[0]?.team ?? player?.team ?? null;
  const pos = (["G", "D", "M", "F"].includes(player?.pos ?? "") ? player!.pos : "M") as Pos;
  const stats: StatDef[] = PLAYER_STATS
    .filter((s) => (pos === "G" ? s.key === "saves" || s.key === "yellow" : s.key !== "saves"))
    .map((s) => ({ ...s, max: MAX[s.key] }));
  const stat = stats.find((s) => s.key === q.get("stat")) ?? stats[0];
  const defaultLine = stat.lines[Math.min(stat.key === "shots" || stat.key === "tackles" ? 1 : 0, stat.lines.length - 1)];
  const line = Number(q.get("line") ?? defaultLine);
  const setParams = useCallback((p: Record<string, string>) => {
    const n = new URLSearchParams(q);
    for (const [k, x] of Object.entries(p)) n.set(k, x);
    setQ(n, { replace: true });
  }, [q, setQ]);
  const setLine = (n: number) => {
    const next = n > line ? Math.ceil(n - 0.5) + 0.5 : Math.floor(n - 0.5) + 0.5;
    setParams({ line: String(Math.min(stat.max, Math.max(0.5, next))) });
  };
  const setStat = (k: PlayerStatKey) => {
    const s = stats.find((x) => x.key === k)!;
    setParams({ stat: k, line: String(s.lines[Math.min(k === "shots" || k === "tackles" ? 1 : 0, s.lines.length - 1)]) });
  };

  const [filter, setFilter] = useState<Filter>(EMPTY);
  const [sheet, setSheet] = useState(false);
  useEffect(() => { if (!fixture) window.scrollTo(0, 0); }, [pid, fixture]);

  // Defence v his position for this stat, per competition. Rank 1 allows the least.
  const defTables = useMemo(() => {
    const cache = new Map<number, Map<number, DefCell>>();
    return (league: number) => {
      let m = cache.get(league);
      if (m) return m;
      const rows = dvpTable(w, league, pos).map((r) => ({
        team: r.team,
        allowed: stat.key === "ga" ? (r.stats.goals?.allowed ?? 0) + (r.stats.assists?.allowed ?? 0) : r.stats[stat.key]?.allowed ?? 0,
      }));
      const lo = Math.min(...rows.map((r) => r.allowed)), hi = Math.max(...rows.map((r) => r.allowed));
      const lg = rows.reduce((a, r) => a + r.allowed, 0) / (rows.length || 1);
      const sorted = rows.slice().sort((a, b) => a.allowed - b.allowed);
      m = new Map(rows.map((r) => [r.team, {
        allowed: r.allowed, rank: sorted.indexOf(r) + 1, n: rows.length,
        y: hi > lo ? (r.allowed - lo) / (hi - lo) : 0.5, vsLeague: lg ? r.allowed / lg - 1 : 0,
      }]));
      cache.set(league, m);
      return m;
    };
  }, [w, pos, stat.key]);
  const def = useCallback((t: number, league: number) => defTables(league).get(t) ?? null, [defTables]);
  const tables = useMemo(() => {
    const m = new Map<number, Map<number, { rank: number; n: number }>>();
    for (const [lg, raw] of Object.entries(w.standings ?? {})) {
      const rows = (raw as unknown[]).flatMap((r) => (Array.isArray(r) && Array.isArray(r[0]) ? r : [r])) as (number | string)[][];
      m.set(Number(lg), new Map(rows.map((r) => [Number(r[0]), { rank: Number(r[1]), n: rows.length }])));
    }
    return m;
  }, [w]);
  const ctx = useMemo(() => ({
    oppRank: (t: number, league: number) => { const d = def(t, league); return d ? { rank: d.rank, n: d.n } : null; },
    tableRank: (t: number, league: number) => tables.get(league)?.get(t) ?? null,
    since: (id: number) => (team == null ? 0 : index(w).since.get(id)?.get(team) ?? Infinity),
  }), [def, w, team, tables]);
  // Only games where this stat is known: outside-the-box shots need the match's shot map.
  const known = useMemo(() => all.filter((g) => Number.isFinite(g.stats[stat.key])), [all, stat.key]);
  const { pool, games } = useMemo(() => applyFilter(known, filter, ctx), [known, filter, ctx]);

  const next = useMemo(() => {
    if (team == null) return null;
    if (fixture) return fixture;
    const fid = Number(q.get("f"));
    return w.fixture.get(fid) ?? w.fixtures.find((f) => (f.h === team || f.a === team) && !f.live) ?? w.fixtures.find((f) => f.h === team || f.a === team) ?? null;
  }, [w, team, q, fixture]);
  const nextOpp = next ? (next.h === team ? next.a : next.h) : null;
  const prop = useMemo(() => (next ? propsFor(w, next).find((x) => x.player === pid && x.stat === stat.key) : undefined), [w, next, pid, stat.key]);

  const teamCache = useMemo(() => new Map<number, Team>(), []);
  const asTeam = useCallback((tid: number): Team => {
    let t = teamCache.get(tid);
    if (!t) {
      const name = clubName(w.teams.get(tid)?.name ?? "");
      t = { id: String(tid), name, city: "", abbr: abbr(name), logo: w.teams.get(tid)?.logo };
      teamCache.set(tid, t);
    }
    return t;
  }, [w, teamCache]);

  if (!player && !all.length) return <Empty title="Player not found" />;

  const view: SoccerView = {
    w, pid, player, team, pos, stat, stats, setStat, line, defaultLine, setLine, side, setSide,
    filter, patch: (p) => setFilter((f) => ({ ...f, ...p })), reset: () => setFilter(EMPTY),
    all, pool, games, next, nextOpp, prop, pOver: prop ? over(prop.pmf, line) : null,
    def, ctx, asTeam, name: (x) => w.players.get(x)?.short ?? String(x),
  };

  if (fixture) {
    return (
      <SoccerViewContext.Provider value={view}>
        <div className="space-y-3">
          <Hero onOpenFilters={() => setSheet(true)} />
          <SoccerFilterSheet open={sheet} onClose={() => setSheet(false)} />
        </div>
      </SoccerViewContext.Provider>
    );
  }

  return (
    <SoccerViewContext.Provider value={view}>
      <div className="mx-auto max-w-5xl pb-8">
        <div className="px-2 pt-2"><IconButton label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}><ArrowLeft size={18} /></IconButton></div>
        <header className="flex items-center gap-3 px-4 pb-3">
          <Face w={w} id={pid} team={team ?? undefined} size={60} />
          <div className="min-w-0">
            <h1 className="line-clamp-2 text-xl leading-tight text-ink sm:text-2xl">{player?.name ?? "Player"}</h1>
            <p className="mt-0.5 text-sm text-ink-3">{team != null ? clubName(w.teams.get(team)?.name ?? "") : ""} · {POS[pos]} · {all.length} games</p>
            {player?.inj && <p className="mt-1 text-xs text-neg">{label(player.inj)}</p>}
          </div>
        </header>
        <TraitList list={traits} />

        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 pb-3">
          {stats.map((s) => (
            <button key={s.key} onClick={() => setStat(s.key)}
              className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", s.key === stat.key ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2 hover:text-ink")}>
              {s.label}
            </button>
          ))}
        </div>

        <div className="space-y-3 px-3">
          <Hero onOpenFilters={() => setSheet(true)} />
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 [&>*]:min-w-0">
            <Splits />
            <div className="space-y-3"><TeamNews /></div>
          </div>
          {["goals", "shots", "sot", "obsot"].includes(stat.key) ? (
            <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 [&>*]:min-w-0">
              <SoccerStatWeb />
              <PlayerShotMap />
            </div>
          ) : <SoccerStatWeb />}
          <GameLog />
        </div>
        <SoccerFilterSheet open={sheet} onClose={() => setSheet(false)} />
      </div>
    </SoccerViewContext.Provider>
  );
}
