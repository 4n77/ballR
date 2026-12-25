import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Empty, IconButton, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { nhlTraits } from "@/data/nhl/traits";
import { TraitList } from "@/features/player/Traits";
import { useSide } from "@/store/side";
import { NHL_STATS } from "@/data/nhl/model";
import { over } from "@/data/soccer/math";
import { EMPTY, applyFilter, dvpTable, playerGames, posKey, since, type Filter } from "@/data/nhl/analysis";
import type { NhlWorld } from "@/data/nhl/world";
import type { NhlStat } from "@/data/nhl/types";
import { Face, POS_NAME, asTeam, injLabel, isOut, nick, propsFor, useDark, useNhl } from "./common";
import { NhlViewContext, type DefCell, type NhlView } from "./player/view";
import { Hero } from "./player/Hero";
import { NhlFilterSheet } from "./player/Filters";
import { GameLog, Splits, TeamNews } from "./player/Sections";
import { NhlStatWeb } from "./player/StatWeb";

/** One player's season like the NBA page: a chart against a line you can drag, filters, splits, with/without and the log. */
export function NhlPlayer() {
  const { id } = useParams();
  const { data: w, loading, error } = useNhl();
  if (error) return <Empty title="Couldn't load the NHL" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-20" /><Skeleton className="h-96" /></div>;
  return <Page key={id} w={w} pid={Number(id)} />;
}

/** The usual line for each stat: the middle preset for counts that are rarely zero. */
const usual = (k: NhlStat, lines: number[]) => lines[Math.min(k === "sog" || k === "saves" || k === "fow" || k === "toi" || k === "hits" ? 1 : 0, lines.length - 1)];

function Page({ w, pid }: { w: NhlWorld; pid: number }) {
  const [q, setQ] = useSearchParams();
  const nav = useNavigate();
  const dark = useDark();
  const { side, setSide } = useSide();
  const player = w.players.get(pid);
  const goalie = player?.pos === "G" || w.goalieGames.has(pid);
  const all = useMemo(() => playerGames(w, pid), [w, pid]);
  const traits = useMemo(() => nhlTraits(w, pid), [w, pid]);
  const team = player?.team ?? all[0]?.team ?? null;
  const pos = goalie ? "G" : posKey(player?.pos ?? "C");
  const stats = NHL_STATS.filter((s) => (goalie ? s.goalie : !s.goalie && (s.key !== "fow" || pos === "C")));
  const stat = stats.find((s) => s.key === q.get("stat")) ?? stats[0];
  const next = useMemo(() => (team == null ? null : w.fixture.get(Number(q.get("f"))) ?? w.fixtures.find((f) => f.h === team || f.a === team) ?? null), [w, team, q]);
  const nextOpp = next ? (next.h === team ? next.a : next.h) : null;
  const prop = useMemo(() => (next ? propsFor(w, next).find((x) => x.player === pid && x.stat === stat.key) : undefined), [w, next, pid, stat.key]);
  // No book lines for props: the usual line sits at the model's expectation, else a preset.
  const lineFor = (k: NhlStat, lines: number[]) => {
    const m = next ? propsFor(w, next).find((x) => x.player === pid && x.stat === k)?.mean : undefined;
    return m != null ? Math.max(0.5, Math.floor(m) + 0.5) : usual(k, lines);
  };
  const defaultLine = lineFor(stat.key, stat.lines);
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
  const setStat = (k: NhlStat) => { const s = stats.find((x) => x.key === k)!; setParams({ stat: k, line: String(lineFor(k, s.lines)) }); };
  const [filter, setFilter] = useState<Filter>(EMPTY);
  const [sheet, setSheet] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); }, [pid]);

  // Defence v his position for this stat. Rank 1 allows the least.
  const defMap = useMemo(() => {
    const key = stat.key;
    if (key === "toi") return new Map<number, DefCell>();
    const rows = dvpTable(w, pos).map((r) => ({ team: r.team, allowed: r.stats[key]?.allowed })).filter((r): r is { team: number; allowed: number } => r.allowed != null);
    if (!rows.length) return new Map<number, DefCell>();
    const lo = Math.min(...rows.map((r) => r.allowed)), hi = Math.max(...rows.map((r) => r.allowed));
    const lg = rows.reduce((a, r) => a + r.allowed, 0) / rows.length;
    const sorted = rows.slice().sort((a, b) => a.allowed - b.allowed);
    return new Map(rows.map((r) => [r.team, { allowed: r.allowed, rank: sorted.indexOf(r) + 1, n: rows.length, y: hi > lo ? (r.allowed - lo) / (hi - lo) : 0.5, vsLeague: lg ? r.allowed / lg - 1 : 0 }]));
  }, [w, pos, stat.key]);
  const def = useCallback((t: number) => defMap.get(t) ?? null, [defMap]);
  const table = useMemo(() => {
    const rows = [...w.standings].sort((a, b) => b[5] - a[5]);
    return new Map(rows.map((r, i) => [r[0], { rank: i + 1, n: rows.length }]));
  }, [w]);
  const ctx = useMemo(() => ({
    oppRank: (t: number) => { const d = def(t); return d ? { rank: d.rank, n: d.n } : null; },
    tableRank: (t: number) => table.get(t) ?? null,
    since: (id: number) => (team == null ? 0 : since(w).get(id)?.get(team) ?? Infinity),
  }), [def, w, team, table]);
  const { pool, games } = useMemo(() => applyFilter(all, filter, ctx), [all, filter, ctx]);


  if (!player && !all.length) return <Empty title="Player not found" />;

  const view: NhlView = {
    w, pid, player, team, pos, goalie, stat, stats, setStat, line, defaultLine, setLine, side, setSide,
    filter, patch: (p) => setFilter((f) => ({ ...f, ...p })), reset: () => setFilter(EMPTY),
    all, pool, games, next, nextOpp, prop, pOver: prop ? over(prop.pmf, line) : null,
    def, ctx, asTeam: (id) => asTeam(w, id, dark), name: (x) => w.players.get(x)?.short ?? String(x),
  };
  const toi = all.length ? all.reduce((s, g) => s + g.toi, 0) / all.length : 0;

  return (
    <NhlViewContext.Provider value={view}>
      <div className="mx-auto max-w-5xl pb-8">
        <div className="px-2 pt-2"><IconButton label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}><ArrowLeft size={18} /></IconButton></div>
        <header className="flex items-center gap-3 px-4 pb-3">
          <Face w={w} id={pid} team={team ?? undefined} size={60} />
          <div className="min-w-0">
            <h1 className="line-clamp-2 text-xl leading-tight text-ink sm:text-2xl">{player?.name ?? "Player"}</h1>
            <p className="mt-0.5 text-sm text-ink-3">{team != null ? nick(w, team) : ""} · {POS_NAME[player?.pos ?? ""] ?? "Skater"}{player?.num ? ` · #${player.num}` : ""} · {all.length} games{goalie ? "" : ` · ${toi.toFixed(1)} min`}</p>
            {player?.inj && <p className={cn("mt-1 text-xs", isOut(player.inj) ? "text-neg" : "text-yellow")} title={player.inj[1]}>{injLabel(player.inj)}</p>}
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
          <NhlStatWeb />
          <GameLog />
        </div>
        <NhlFilterSheet open={sheet} onClose={() => setSheet(false)} />
      </div>
    </NhlViewContext.Provider>
  );
}
