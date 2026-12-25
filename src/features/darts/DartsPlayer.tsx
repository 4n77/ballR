import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Minus, Plus } from "lucide-react";
import { GradeWhy } from "@/components/GradeWhy";
import { Empty, IconButton, Num, PANEL, Segmented, Skeleton } from "@/components/ui";
import { StreakFlame } from "@/components/StreakFlame";
import { BarChart } from "@/features/player/BarChart";
import { useTimeZone } from "@/store/settings";
import { shortDate, tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Team } from "@/data/types";
import { D_STATS, hasStat, overChance, scaleTo, statVal, type DStat } from "@/data/darts/model";
import { tourOf, type DartsWorld, type PlayerMatch } from "@/data/darts/world";
import { P1_C, PlayerBadge, modelFor, nameOf, propsFor, shortOf, useDarts } from "./common";

type Range = "10" | "20" | "30" | "all";
type Fmt = "all" | "sets" | "legs";

const flagLogo = (flag: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><text x="16" y="17" font-size="26" text-anchor="middle" dominant-baseline="central">${flag}</text></svg>`)}`;
function asTeam(w: DartsWorld, id: number): Team {
  const p = w.players.get(id);
  const sur = shortOf(w, id).replace(/[^A-Za-z]/g, "");
  return { id: String(id), name: p?.n ?? "", city: "", abbr: sur.slice(0, 3).toUpperCase(), logo: flagLogo(p?.flag ?? "🎯") };
}

/** One player's stats match by match, against a line you can move, like the other sports' player pages. */
export function DartsPlayer() {
  const { id } = useParams();
  const pid = Number(id);
  const { data: w, loading, error } = useDarts();
  const [q, setQ] = useSearchParams();
  const nav = useNavigate();
  const tz = useTimeZone();
  const stat = (q.get("stat") as DStat) || "avg";
  const [range, setRange] = useState<Range>("20");
  const [fmtSel, setFmt] = useState<Fmt | null>(null);
  const [side, setSide] = useState<"over" | "under">("over");
  const [lineOverride, setLine] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [scaleSel, setScale] = useState<boolean | null>(null);
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(q);
    for (const [k, v] of Object.entries(patch)) { if (v == null) next.delete(k); else next.set(k, v); }
    setQ(next, { replace: true });
  };

  const next = useMemo(() => {
    if (!w) return null;
    const mid = Number(q.get("match"));
    return w.fixtures.find((f) => f.id === mid && f.p.includes(pid)) ?? w.fixtures.find((f) => f.p.includes(pid) && f.st !== "finished") ?? null;
  }, [w, q, pid]);

  if (error) return <Empty title="Couldn't load darts" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-32" /><Skeleton className="h-80" /></div>;
  const p = w.players.get(pid);
  if (!p) return <Empty title="Player not found" body="Players show here while they have a match in the next week." />;

  const s = D_STATS.find((x) => x.id === stat)!;
  const all = (w.byPlayer.get(pid) ?? []).filter((m) => hasStat(m.stats, stat));
  const fmt: Fmt = fmtSel ?? "all";
  const pool = all.filter((m) => fmt === "all" || m.sets === (fmt === "sets"));
  const shown = range === "all" ? pool : pool.slice(0, Number(range));
  const prop = next ? propsFor(w, next).find((x) => x.player === pid && x.stat === stat) : undefined;
  const m = next ? modelFor(w, next) : null;
  const i = next ? (next.p[0] === pid ? 0 : 1) as 0 | 1 : 0;
  // Counts can be scaled to the next match's expected legs, so a 9-leg match and a 25-leg one compare.
  const scaled = s.count && !!m && (scaleSel ?? true);
  const val = (x: PlayerMatch) => (scaled ? scaleTo(statVal(x.stats!, stat)!, x.legs, m!.expLegs) : statVal(x.stats!, stat)!);
  const line = lineOverride ?? prop?.line ?? Math.round(median(pool.slice(0, 20).map(val))) + 0.5;
  const vals = shown.map(val);
  const hit = (v: number) => (side === "over" ? v > line : v < line);
  const hits = vals.filter(hit).length;
  const pOver = m ? overChance(m, i, stat, line).p : null;
  const pSide = pOver == null ? null : side === "over" ? pOver : 1 - pOver;
  const step = stat === "hc" ? 5 : 1;
  const tiles: [string, number][] = [["L5", 5], ["L10", 10], ["L20", 20], ["All", pool.length]];

  return (
    <div className="mx-auto max-w-5xl pb-8">
      <div className="flex items-center gap-2 px-2 pt-2">
        <IconButton label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}><ArrowLeft size={18} /></IconButton>
        <span className="text-xs text-ink-3">Darts</span>
      </div>
      <header className="flex items-center gap-3 px-4 pt-1 pb-3">
        <PlayerBadge w={w} id={pid} size={64} color={P1_C} />
        <div className="min-w-0">
          <h1 className="truncate text-2xl leading-tight text-ink">{p.n}</h1>
          <p className="text-xs text-ink-3">{p.c}{p.rk ? ` · #${p.rk} Order of Merit` : ""}{p.pz ? ` · £${Math.round(p.pz / 1000)}k` : ""}</p>
          <p className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-ink-3">
            {p.elo && <span>ELO <Num className="text-ink-2">{String(Math.round(p.elo))}</Num></span>}
            {p.avg && <span>avg <Num className="text-ink-2">{p.avg.toFixed(1)}</Num></span>}
            {p.co && <span>checkout <Num className="text-ink-2">{`${p.co.toFixed(1)}%`}</Num></span>}
            {p.lw && <span>legs won <Num className="text-ink-2">{`${Math.round(p.lw)}%`}</Num></span>}
          </p>
        </div>
      </header>

      {next && (
        <Link to={`/darts/match/${next.id}`} className={cn(PANEL, "mx-3 mb-3 flex items-center gap-3 px-3.5 py-2.5 hover:border-line-2")}>
          <PlayerBadge w={w} id={next.p[1 - i]} size={28} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-ink">v {nameOf(w, next.p[1 - i])}</span>
            <span className="block truncate text-[11px] text-ink-3">{tourOf(w, next)}{next.rd ? ` · ${next.rd}` : ""} · {tipOff(new Date(next.t * 1000).toISOString(), tz)}</span>
          </span>
          {m && <span className="text-right"><Num className="block text-base text-ink">{`${Math.round((i === 0 ? m.p1 : 1 - m.p1) * 100)}%`}</Num><span className="text-[10px] text-ink-3">to win</span></span>}
        </Link>
      )}

      <div className="no-scrollbar mx-3 mb-2 flex gap-1.5 overflow-x-auto">
        {D_STATS.map((x) => (
          <button key={x.id} onClick={() => { set({ stat: x.id }); setLine(null); setSel(null); }} aria-pressed={stat === x.id}
            className={cn("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm whitespace-nowrap", stat === x.id ? "border-accent bg-accent-soft text-ink" : "border-line text-ink-2")}>
            {x.short}
            {next && <Num className={stat === x.id ? "text-accent" : "text-ink-3"}>{String(propsFor(w, next).find((pp) => pp.player === pid && pp.stat === x.id)?.line ?? "")}</Num>}
          </button>
        ))}
      </div>

      <section className={cn(PANEL, "mx-3 p-3")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <Num className="text-3xl text-ink">{vals.length ? `${Math.round((hits / vals.length) * 100)}%` : "-"}</Num>
            <span className="text-sm text-ink-3"><Num>{`${hits}/${vals.length}`}</Num> {side} {s.label}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <IconButton label="Lower the line" onClick={() => setLine(Math.max(0.5, line - step))}><Minus size={16} /></IconButton>
            <Num className="w-14 text-center text-lg text-ink">{String(line)}</Num>
            <IconButton label="Raise the line" onClick={() => setLine(line + step)}><Plus size={16} /></IconButton>
          </div>
        </div>
        <div className="no-scrollbar mt-2.5 flex gap-1.5 overflow-x-auto">
          {tiles.map(([k, n]) => {
            const v = pool.slice(0, n).map(val);
            const h = v.filter(hit).length;
            const r = v.length ? h / v.length : 0;
            return (
              <div key={k} className="min-w-[76px] flex-1 rounded-lg border border-line px-2.5 py-1.5">
                <div className="text-[11px] text-ink-3">{k}</div>
                <Num className={cn("block text-base", !v.length ? "text-ink-3" : r >= 0.6 ? "text-pos" : r <= 0.4 ? "text-neg" : "text-ink")}>{v.length ? `${Math.round(r * 100)}%` : "-"}</Num>
                <Num className="text-[11px] text-ink-3">{`${h}/${v.length}`}</Num>
              </div>
            );
          })}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <Segmented value={side} onChange={(v) => setSide(v as "over" | "under")} options={[{ value: "over", label: "O" }, { value: "under", label: "U" }]} />
          <Segmented value={range} onChange={(v) => setRange(v as Range)} options={[{ value: "10", label: "L10" }, { value: "20", label: "L20" }, { value: "30", label: "L30" }, { value: "all", label: "All" }]} />
          <Segmented value={fmt} onChange={(v) => setFmt(v as Fmt)} options={[{ value: "all", label: "All" }, { value: "sets", label: "Sets" }, { value: "legs", label: "Legs" }]} />
          {s.count && m && <Segmented value={scaled ? "s" : "r"} onChange={(v) => setScale(v === "s")} options={[{ value: "s", label: "Scaled" }, { value: "r", label: "Raw" }]} />}
        </div>
        <div className="mt-3">
          {shown.length ? (
            <BarChart
              pick={side}
              bars={shown.slice().reverse().map((x) => barOf(w, x, stat, next?.p[1 - i], tz, val(x)))}
              line={line}
              onLine={(n) => setLine(n)}
              maxLine={stat === "hc" ? 170 : stat === "co" ? 100 : stat === "avg" ? 120 : 60}
              height={220}
              avg={vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined}
              selected={sel}
              onSelect={setSel}
            />
          ) : <p className="py-8 text-center text-sm text-ink-3">No matches with stats in this view.</p>}
        </div>
        {prop && pSide != null && (
          <div className="mt-3 grid grid-cols-4 gap-1.5 text-center">
            {[["Projection", prop.projection.toFixed(1)], ["Fair line", String(prop.line)], [`${side === "over" ? "Over" : "Under"} chance`, `${Math.round(pSide * 100)}%`], ["Fair odds", (1 / Math.max(0.01, pSide)).toFixed(2)]].map(([k, v]) => (
              <div key={k} className="rounded-md bg-card-2 px-1 py-1.5">
                <div className="truncate text-[10px] text-ink-3">{k}</div>
                <Num className="text-sm text-ink">{v}</Num>
              </div>
            ))}
          </div>
        )}
        {prop && (
          <div className="mt-2 rounded-md bg-card-2 px-2.5 py-2">
            <div className="flex justify-end"><StreakFlame n={side === "over" ? Math.max(0, prop.streak) : Math.max(0, -prop.streak)} side={side} /></div>
            <GradeWhy result={prop.grades[side]} side={side} />
          </div>
        )}
        <p className="mt-2 text-[11px] text-ink-3">
          {s.count ? (scaled ? `Scaled: each match's count is scaled to the ${Math.round(m!.expLegs)} legs this one should run (a legs match runs far fewer than a sets match). Raw shows the counts as played. ` : "Raw counts: a sets match runs far more legs than a legs match, so compare like with like using the format switch. ") : ""}
          Dashed outline: matches against {next ? shortOf(w, next.p[1 - i]) : "the next opponent"}.
        </p>
      </section>

      <section className={cn(PANEL, "mx-3 mt-3")}>
        <h3 className="border-b border-line px-3.5 py-2 text-sm text-ink">Match log</h3>
        <ul className="divide-y divide-line px-3.5">
          {shown.slice(0, 30).map((x) => (
            <li key={x.id} className="flex items-center gap-2 py-2 text-xs">
              <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] text-[10px]", x.won ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg")}>{x.won ? "W" : "L"}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-ink-2">{w.players.get(x.opp)?.flag} {nameOf(w, x.opp)} <Num className="text-ink">{`${x.for}-${x.against}`}</Num></span>
                <span className="block truncate text-[10px] text-ink-3">{x.tour}{x.round ? ` · ${x.round}` : ""}</span>
              </span>
              <span className="grid shrink-0 grid-cols-3 gap-2 text-right text-[11px]">
                <span><Num className="text-ink">{x.stats![0].toFixed(1)}</Num><span className="block text-[9px] text-ink-3">avg</span></span>
                <span><Num className="text-ink">{String(x.stats![2])}</Num><span className="block text-[9px] text-ink-3">180s</span></span>
                <span><Num className="text-ink">{String(x.stats![5])}</Num><span className="block text-[9px] text-ink-3">high</span></span>
              </span>
              <span className="w-11 shrink-0 text-right text-[10px] text-ink-3">{shortDate(new Date(x.t * 1000).toISOString(), tz)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function median(a: number[]) { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; }

function barOf(w: DartsWorld, x: PlayerMatch, _stat: DStat, nextOpp: number | undefined, tz: string, v: number) {
  const s = x.stats!;
  return {
    key: String(x.id), value: v, date: new Date(x.t * 1000).toISOString(), opp: asTeam(w, x.opp), outline: x.opp === nextOpp,
    title: `${shortDate(new Date(x.t * 1000).toISOString(), tz)} v ${nameOf(w, x.opp)}: ${x.won ? "won" : "lost"} ${x.for}-${x.against}${x.sets ? " sets" : " legs"}. Avg ${s[0].toFixed(1)}, ${s[2]} x 180, checkout ${s[1] == null ? "n/a" : `${s[1].toFixed(0)}%`}, high ${s[5]}.`,
  };
}
