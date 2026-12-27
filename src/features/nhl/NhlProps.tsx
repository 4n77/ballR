import { defaultDay, hasStarted, openGames, useNow } from "@/lib/schedule";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownWideNarrow } from "lucide-react";
import { Empty, GradeBadge, Num, PANEL, Segmented, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { dayKey, timeOnly } from "@/lib/format";
import { cn } from "@/lib/cn";
import { over } from "@/data/soccer/math";
import { NHL_STATS, type NhlProp } from "@/data/nhl/model";
import { dvpTable, posKey } from "@/data/nhl/analysis";
import type { NhlStat } from "@/data/nhl/types";
import type { Grade } from "@/data/types";
import { gradeProp } from "@/stats/grade";
import { StreakFlame, sideStreak } from "@/components/StreakFlame";
import { SideToggle } from "@/features/player/BarChart";
import { useOdds } from "@/features/soccer/common";
import { Crest, Face, abbrOf, propsFor, useNhl } from "./common";
import { BookmarkButton } from "@/features/common/BookmarkButton";

const iso = (t: number) => new Date(t * 1000).toISOString();
type Sort = "grade" | "chance" | "hits" | "proj";
const SORTS: { value: Sort; label: string }[] = [
  { value: "grade", label: "Grade" }, { value: "chance", label: "Chance" }, { value: "hits", label: "L10 hits" }, { value: "proj", label: "Projection" },
];
const SKATER_STATS = NHL_STATS.filter((s) => !s.goalie && s.key !== "toi");

/** The line closest to a coin flip for this player, from his model distribution. */
function mainLine(p: NhlProp) {
  let best = 0.5, gap = 1;
  for (let l = 0.5; l < p.pmf.length; l += 1) {
    const g = Math.abs(over(p.pmf, l) - 0.5);
    if (g < gap) { gap = g; best = l; }
  }
  return best;
}

/** Every skater dressing in the chosen games, with a line, chance, fair price, recent hits and a matchup grade. */
export function NhlProps() {
  const { data: w, loading, error } = useNhl();
  const tz = useTimeZone();
  const odds = useOdds();
  const [stat, setStat] = useState<NhlStat>("points");
  const [day, setDay] = useState<string | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [pos, setPos] = useState<"all" | "C" | "W" | "D">("all");
  const [sort, setSort] = useState<Sort>("grade");
  const [side, setSide] = useState<"over" | "under">("over");

  const days = useMemo(() => {
    if (!w) return [];
    const m = new Map<string, number>();
    for (const f of w.fixtures) if (f.t * 1000 > Date.now() - 3 * 3600e3) m.set(dayKey(iso(f.t), tz), (m.get(dayKey(iso(f.t), tz)) ?? 0) + 1);
    return [...m.entries()];
  }, [w, tz]);
  const now = useNow();
  const firstOpen = useMemo(() => (w ? defaultDay(w.fixtures, (f) => f.t * 1000, (f) => dayKey(iso(f.t), tz), now) : null), [w, tz, now]);
  const active = day ?? firstOpen ?? days[0]?.[0] ?? null;
  const games = useMemo(() => (w ? w.fixtures.filter((f) => dayKey(iso(f.t), tz) === active) : []), [w, active, tz]);
  // Games drop off 20 minutes after the start (markets have closed), unless it's the day's only game.
  const open = useMemo(() => openGames(games, (f) => f.t * 1000, now), [games, now]);
  const kept = picked.length ? games.filter((f) => picked.includes(f.id) && (games.length === 1 || !hasStarted(f.t * 1000, now))) : [];
  const chosen = kept.length ? kept : open;

  // Defence rank against each position for this stat: 1 allows the least.
  const ranks = useMemo(() => {
    if (!w) return new Map<string, Map<number, { rank: number; n: number }>>();
    const out = new Map<string, Map<number, { rank: number; n: number }>>();
    for (const pk of ["C", "W", "D"] as const) {
      const rows = dvpTable(w, pk).map((r) => ({ team: r.team, a: r.stats[stat]?.allowed })).filter((r): r is { team: number; a: number } => r.a != null).sort((a, b) => a.a - b.a);
      out.set(pk, new Map(rows.map((r, i) => [r.team, { rank: i + 1, n: rows.length }])));
    }
    return out;
  }, [w, stat]);

  const rows = useMemo(() => {
    if (!w) return [];
    return chosen.flatMap((f) => propsFor(w, f).filter((p) => p.stat === stat).map((p) => {
      const pl = w.players.get(p.player);
      const pk = posKey(pl?.pos ?? "C") as "C" | "W" | "D";
      const opp = p.team === f.h ? f.a : f.h;
      const r = ranks.get(pk)?.get(opp);
      const line = mainLine(p);
      const pOver = over(p.pmf, line);
      const pick = side === "over" ? pOver : 1 - pOver;
      const recent = p.recent.slice(0, 10);
      const hits = recent.filter((v) => (side === "over" ? v > line : v < line)).length;
      // Same grading as the other sports: model chance, form and matchup (no minutes or h2h in this feed).
      const graded = gradeProp({ side, line, vals: p.recent, pSide: pick, projection: p.mean, oppRank: r?.rank ?? 16, nTeams: r?.n ?? 32 });
      const grade: Grade = r ? graded.grade : "C";
      const streak = sideStreak(p.recent, line, side);
      return { f, p, pl, pk, opp, rank: r?.rank ?? 0, n: r?.n ?? 32, grade, score: graded.score, line, pick, recent, hits, streak };
    })).filter((x) => pos === "all" || x.pk === pos);
  }, [w, chosen, stat, ranks, side, pos]);

  const sorted = useMemo(() => {
    const s = rows.slice();
    if (sort === "grade") s.sort((a, b) => b.score - a.score || b.pick - a.pick);
    if (sort === "chance") s.sort((a, b) => b.pick - a.pick);
    if (sort === "hits") s.sort((a, b) => b.hits / (b.recent.length || 1) - a.hits / (a.recent.length || 1) || b.pick - a.pick);
    if (sort === "proj") s.sort((a, b) => b.p.mean - a.p.mean);
    return s;
  }, [rows, sort, side]);

  if (error) return <Empty title="Couldn't load the NHL" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-10" /><Skeleton className="h-96" /></div>;
  const def = NHL_STATS.find((s) => s.key === stat)!;

  return (
    <div className="space-y-3 px-3 pt-3 pb-6">
      <div className="flex items-center justify-between gap-3 px-1">
        <h1 className="text-xl text-ink">Props</h1>
        <span className="text-xs text-ink-3"><Num>{String(sorted.length)}</Num> players</span>
      </div>

      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {days.map(([d, n]) => {
          const date = new Date(`${d}T12:00:00`);
          return (
            <button key={d} onClick={() => { setDay(d); setPicked([]); }} aria-pressed={d === active}
              className={cn("flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-lg border text-xs", d === active ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>
              <span>{date.toLocaleDateString("en-AU", { weekday: "short" })}</span>
              <span className="text-base leading-tight text-ink">{date.getDate()}</span>
              <span className="text-[10px] text-ink-3"><Num>{String(n)}</Num></span>
            </button>
          );
        })}
      </div>

      {/* Games: all by default, tap to narrow. */}
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        <button onClick={() => setPicked([])} className={cn("h-11 shrink-0 rounded-lg border px-3 text-xs", !kept.length ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2")}>All games</button>
        {games.map((f) => {
          const on = picked.includes(f.id) && kept.includes(f);
          const gone = games.length > 1 && hasStarted(f.t * 1000, now);
          return (
            <button key={f.id} onClick={() => setPicked(on ? picked.filter((x) => x !== f.id) : [...picked, f.id])} aria-pressed={on}
              className={cn("flex h-11 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs", on ? "border-accent bg-accent-soft text-ink" : "border-line-2 text-ink-2 hover:text-ink", gone && "opacity-50")}>
              <Crest w={w} id={f.a} size={18} /> {abbrOf(w, f.a)} <span className="text-ink-3">@</span> {abbrOf(w, f.h)} <Crest w={w} id={f.h} size={18} />
              <span className="text-[10px] text-ink-3">{gone ? "Started" : timeOnly(iso(f.t), tz)}</span>
            </button>
          );
        })}
      </div>

      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {SKATER_STATS.map((s) => (
          <button key={s.key} onClick={() => setStat(s.key)} className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", stat === s.key ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2")}>{s.label}</button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SideToggle side={side} onSide={setSide} />
        <Segmented size="sm" value={pos} onChange={setPos} options={[{ value: "all", label: "All" }, { value: "C", label: "C" }, { value: "W", label: "W" }, { value: "D", label: "D" }]} />
        <span className="ml-auto flex items-center gap-1 text-xs text-ink-3">
          <ArrowDownWideNarrow size={14} />
          {SORTS.map((s) => (
            <button key={s.value} onClick={() => setSort(s.value)} className={cn("h-7 rounded-md border px-2", sort === s.value ? "border-accent text-accent" : "border-line text-ink-2")}>{s.label}</button>
          ))}
        </span>
      </div>

      {sorted.length ? (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map(({ f, p, pl, pk, opp, grade, rank, n, line, pick, recent, hits, streak }) => (
            <Link key={`${f.id}-${p.player}`} to={`/nhl/player/${p.player}?stat=${stat}&line=${line}&f=${f.id}`} className={cn(PANEL, "block p-3 hover:border-line-2")}>
              <div className="flex items-center gap-2.5">
                <Face w={w} id={p.player} team={p.team} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-ink">{pl?.name}</div>
                  <div className="flex items-center gap-1 text-[11px] text-ink-3">
                    {abbrOf(w, p.team)} · {pk} · {p.team === f.h ? "v" : "@"} <Crest w={w} id={opp} size={13} /> {abbrOf(w, opp)} · {timeOnly(iso(f.t), tz)}
                  </div>
                </div>
                <BookmarkButton bet={{
                  sport: "nhl", game: f.id, t: f.t, h: f.h, a: f.a, market: `prop:${p.player}:${stat}`, marketTitle: `${def.label} (player)`,
                  outcome: `${side}@${line}`, label: `${pl?.name ?? "Player"} ${side} ${line} ${def.short}`,
                  price: Math.round((1 / Math.max(0.01, pick)) * 100) / 100, book: "Fair", p: pick, href: `/nhl/player/${p.player}?stat=${stat}&line=${line}&f=${f.id}`,
                }} />
                <StreakFlame n={streak} side={side} />
                <div className="text-right">
                  <GradeBadge grade={grade} />
                  <div className="mt-0.5 text-[9px] text-ink-3">{rank ? <>D <Num>{`#${rank}/${n}`}</Num></> : "no rank"}</div>
                </div>
              </div>
              <div className="mt-2.5 grid grid-cols-4 gap-2 border-t border-line pt-2.5 text-center">
                <div>
                  <div className="text-[9px] text-ink-3 uppercase">{side === "over" ? "Over" : "Under"}</div>
                  <Num className="text-sm text-ink">{`${line} ${def.short}`}</Num>
                </div>
                <div>
                  <div className="text-[9px] text-ink-3 uppercase">Chance</div>
                  <Num className={cn("text-sm", pick >= 0.55 ? "text-pos" : pick <= 0.45 ? "text-neg" : "text-ink")}>{`${Math.round(pick * 100)}%`}</Num>
                </div>
                <div>
                  <div className="text-[9px] text-ink-3 uppercase">Fair</div>
                  <Num className="text-sm text-ink">{odds(1 / Math.max(0.01, pick))}</Num>
                </div>
                <div>
                  <div className="text-[9px] text-ink-3 uppercase">Proj</div>
                  <Num className="text-sm text-ink">{p.mean.toFixed(def.key === "sog" || def.key === "hits" || def.key === "fow" ? 1 : 2)}</Num>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-[10px] text-ink-3">L{recent.length}</span>
                <span className="flex flex-1 gap-[3px]">
                  {recent.slice().reverse().map((v, i) => {
                    const hit = side === "over" ? v > line : v < line;
                    return <span key={i} className={cn("h-4 flex-1 rounded-[2px] text-center text-[9px] leading-4", hit ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg")}><Num>{String(v)}</Num></span>;
                  })}
                </span>
                <Num className={cn("text-[11px]", hits / (recent.length || 1) >= 0.6 ? "text-pos" : hits / (recent.length || 1) <= 0.4 ? "text-neg" : "text-ink-2")}>{`${hits}/${recent.length}`}</Num>
              </div>
            </Link>
          ))}
        </div>
      ) : <Empty title="No props" body="No skaters for these games yet." />}
      <p className="px-1 text-[11px] leading-snug text-ink-3">
        Every skater expected to dress, healthy and with a game in the last three weeks. The line is the one closest to even for him. Grade is the opponent's defence against his position for this stat: A is the softest for the over. Bookmakers in this feed don't price NHL player props, so fair is the model's price.
      </p>
    </div>
  );
}
