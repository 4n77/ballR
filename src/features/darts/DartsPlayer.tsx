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
type OppF = "all" | "top" | "rest" | "like";
type EventF = "all" | "tv" | "floor" | "euro";
type ResF = "all" | "won" | "lost";

/** What each stat is, for people new to darts. */
const WHAT: Record<DStat, string> = {
  avg: "Points per visit of three darts across the match. Tour level is about 93; 100+ is world class.",
  "180": "Visits of 180, the maximum: three treble 20s. Depends on how many legs are played.",
  co: "Share of darts at a winning double that hit. Every leg must finish on a double.",
  hc: "His biggest finish of the match. 170 is the highest possible checkout.",
  "140": "Visits scoring 140 to 179. Depends on how many legs are played.",
  "100": "Visits scoring 100 to 139. Depends on how many legs are played.",
};
const EVENT: Record<Exclude<EventF, "all">, { label: string; cats: string[] }> = {
  tv: { label: "TV events", cats: ["pdc_major"] },
  floor: { label: "Players Champs", cats: ["pdc_protour"] },
  euro: { label: "Euro Tour", cats: ["pdc_euro"] },
};
const OPP_C = "#9d7bff";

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
  const [oppF, setOppF] = useState<OppF>("all");
  const [eventF, setEventF] = useState<EventF>("all");
  const [resF, setResF] = useState<ResF>("all");
  const [showOpp, setShowOpp] = useState(true);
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
  const nextOpp = next ? next.p[next.p[0] === pid ? 1 : 0] : undefined;
  const nextOppAvg = nextOpp != null ? w.players.get(nextOpp)?.avg ?? null : null;
  const rkOf = (id: number) => w.players.get(id)?.rk ?? 999;
  // "Players like him": a season average within 3 points of the next opponent's.
  const like = (x: PlayerMatch) => { const a = w.players.get(x.opp)?.avg; return nextOppAvg != null && a != null && Math.abs(a - nextOppAvg) <= 3; };
  const keep = (x: PlayerMatch, o: OppF, e: EventF, r: ResF, f: Fmt) =>
    (f === "all" || x.sets === (f === "sets"))
    && (o === "all" || (o === "top" ? rkOf(x.opp) <= 32 : o === "rest" ? rkOf(x.opp) > 32 : like(x)))
    && (e === "all" || EVENT[e].cats.includes(x.cat))
    && (r === "all" || x.won === (r === "won"));
  const pool = all.filter((x) => keep(x, oppF, eventF, resF, fmt));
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
  const oppVal = (x: PlayerMatch) => { const o = x.oppStats ? statVal(x.oppStats, stat) : null; return o == null ? null : scaled ? scaleTo(o, x.legs, m!.expLegs) : o; };
  const chartBars = shown.slice().reverse();
  const oppVals = chartBars.map(oppVal);
  const markOpp = showOpp && oppVals.some((v) => v != null);
  // Averages bunch between 80 and 105, so their axis starts near the lowest one instead of at zero.
  const lows = [...vals, ...(markOpp ? oppVals.filter((v): v is number => v != null) : []), line];
  const floor = stat === "avg" && vals.length ? Math.max(0, Math.floor((Math.min(...lows) - 4) / 5) * 5) : 0;
  // Whole numbers when the bars are thin: lines end in .5, so rounding never moves a bar across one.
  const round = stat === "avg" && chartBars.length > 10;
  const filtersOn = oppF !== "all" || eventF !== "all" || resF !== "all" || fmt !== "all";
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

      <p className="mx-4 mb-2 text-[11px] leading-snug text-ink-3">{WHAT[stat]}</p>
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
          {s.count && m && <Segmented value={scaled ? "s" : "r"} onChange={(v) => setScale(v === "s")} options={[{ value: "s", label: "Scaled" }, { value: "r", label: "Raw" }]} />}
        </div>
        <div className="mt-2 space-y-1.5 rounded-lg border border-line p-2">
          <FilterRow label="Opponent" value={oppF} onChange={setOppF} options={[
            { value: "all", label: "All" }, { value: "top", label: "Top 32" }, { value: "rest", label: "Outside 32" },
            ...(nextOppAvg != null ? [{ value: "like" as const, label: `Like ${shortOf(w, nextOpp!)}` }] : []),
          ]} />
          <FilterRow label="Event" value={eventF} onChange={setEventF} options={[{ value: "all", label: "All" }, ...(Object.entries(EVENT) as [EventF, { label: string }][]).map(([k, v]) => ({ value: k, label: v.label }))]} />
          <FilterRow label="Format" value={fmt} onChange={setFmt} options={[{ value: "all", label: "All" }, { value: "sets", label: "Sets" }, { value: "legs", label: "Legs" }]} />
          <FilterRow label="Result" value={resF} onChange={setResF} options={[{ value: "all", label: "All" }, { value: "won", label: "Won" }, { value: "lost", label: "Lost" }]} />
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <label className="flex items-center gap-1.5 text-[11px] text-ink-2">
              <input type="checkbox" checked={showOpp} onChange={(e) => setShowOpp(e.target.checked)} className="accent-[var(--accent)]" />
              <span className="inline-block h-0.5 w-3 rounded" style={{ background: OPP_C }} /> Opponent's figure
            </label>
            {filtersOn && <button onClick={() => { setOppF("all"); setEventF("all"); setResF("all"); setFmt("all"); }} className="text-[11px] text-accent">Clear filters</button>}
          </div>
          {oppF === "like" && nextOppAvg != null && <p className="text-[10px] text-ink-3">Opponents with a season average within 3 of {shortOf(w, nextOpp!)}'s {nextOppAvg.toFixed(1)}.</p>}
        </div>
        <div className="mt-3">
          {shown.length ? (
            <BarChart
              pick={side}
              bars={chartBars.map((x) => barOf(w, x, stat, nextOpp, tz, round ? Math.round(val(x)) : val(x), oppVal(x)))}
              line={line}
              onLine={(n) => setLine(n)}
              floor={floor}
              step={step}
              reach={markOpp ? Math.max(...oppVals.map((v) => v ?? 0)) : undefined}
              layers={markOpp ? (max, min) => oppVals.map((v, k) => v == null ? null : (
                <line key={k} x1={k + 0.12} x2={k + 0.88} y1={100 - ((v - min) / (max - min)) * 100} y2={100 - ((v - min) / (max - min)) * 100}
                  stroke={OPP_C} strokeWidth={2.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              )) : undefined}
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
          {markOpp ? "Purple mark: what his opponent did in that match. " : ""}Dashed outline: matches against {next ? shortOf(w, next.p[1 - i]) : "the next opponent"}.
        </p>
      </section>

      <Splits w={w} all={all} val={val} line={line} side={side} nextOpp={nextOpp} nextOppAvg={nextOppAvg} rkOf={rkOf} like={like}
        onPick={(o, e, r, f) => { setOppF(o); setEventF(e); setResF(r); setFmt(f); setRange("all"); }} />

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

function barOf(w: DartsWorld, x: PlayerMatch, stat: DStat, nextOpp: number | undefined, tz: string, v: number, ov: number | null) {
  const s = x.stats!;
  const sv = statVal(s, stat);
  return {
    key: String(x.id), value: v, date: new Date(x.t * 1000).toISOString(), opp: asTeam(w, x.opp), outline: x.opp === nextOpp,
    title: `${shortDate(new Date(x.t * 1000).toISOString(), tz)} v ${nameOf(w, x.opp)}: ${x.won ? "won" : "lost"} ${x.for}-${x.against}${x.sets ? " sets" : " legs"}. Avg ${s[0].toFixed(1)}, ${s[2]} x 180, checkout ${s[1] == null ? "n/a" : `${s[1].toFixed(0)}%`}, high ${s[5]}.${ov != null ? ` Opponent's ${D_STATS.find((d) => d.id === stat)!.label.toLowerCase()}: ${ov}.` : ""}${sv != null && sv !== v ? ` Shown ${v} (actual ${sv}).` : ""}`,
  };
}

function FilterRow<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-[62px] shrink-0 text-[11px] text-ink-3">{label}</span>
      <div className="no-scrollbar flex min-w-0 gap-1 overflow-x-auto">
        {options.map((o) => (
          <button key={o.value} onClick={() => onChange(o.value)} aria-pressed={value === o.value}
            className={cn("h-7 shrink-0 rounded-full border px-2.5 text-[11px] whitespace-nowrap", value === o.value ? "border-accent bg-accent-soft text-ink" : "border-line text-ink-2")}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

/** Hit rate at the line and his typical figure, split the ways that matter in darts. Tap a row to chart it. */
function Splits({ w, all, val, line, side, nextOpp, nextOppAvg, rkOf, like, onPick }: {
  w: DartsWorld; all: PlayerMatch[]; val: (x: PlayerMatch) => number; line: number; side: "over" | "under";
  nextOpp?: number; nextOppAvg: number | null; rkOf: (id: number) => number; like: (x: PlayerMatch) => boolean;
  onPick: (o: OppF, e: EventF, r: ResF, f: Fmt) => void;
}) {
  const rows: { k: string; xs: PlayerMatch[]; pick?: [OppF, EventF, ResF, Fmt] }[] = [
    { k: "All matches", xs: all, pick: ["all", "all", "all", "all"] },
    { k: "v top 32", xs: all.filter((x) => rkOf(x.opp) <= 32), pick: ["top", "all", "all", "all"] },
    { k: "v outside top 32", xs: all.filter((x) => rkOf(x.opp) > 32), pick: ["rest", "all", "all", "all"] },
    ...(nextOppAvg != null ? [{ k: `v players like ${shortOf(w, nextOpp!)}`, xs: all.filter(like), pick: ["like", "all", "all", "all"] as [OppF, EventF, ResF, Fmt] }] : []),
    ...(nextOpp != null ? [{ k: `v ${shortOf(w, nextOpp)}`, xs: all.filter((x) => x.opp === nextOpp) }] : []),
    { k: "TV events", xs: all.filter((x) => EVENT.tv.cats.includes(x.cat)), pick: ["all", "tv", "all", "all"] },
    { k: "Players Champs", xs: all.filter((x) => EVENT.floor.cats.includes(x.cat)), pick: ["all", "floor", "all", "all"] },
    { k: "Euro Tour", xs: all.filter((x) => EVENT.euro.cats.includes(x.cat)), pick: ["all", "euro", "all", "all"] },
    { k: "Sets matches", xs: all.filter((x) => x.sets), pick: ["all", "all", "all", "sets"] },
    { k: "Legs matches", xs: all.filter((x) => !x.sets), pick: ["all", "all", "all", "legs"] },
    { k: "In wins", xs: all.filter((x) => x.won), pick: ["all", "all", "won", "all"] },
    { k: "In losses", xs: all.filter((x) => !x.won), pick: ["all", "all", "lost", "all"] },
  ];
  const base = all.length ? all.filter((x) => (side === "over" ? val(x) > line : val(x) < line)).length / all.length : 0;
  return (
    <section className={cn(PANEL, "mx-3 mt-3")}>
      <header className="flex items-baseline justify-between border-b border-line px-3.5 py-2">
        <h3 className="text-sm text-ink">Splits</h3>
        <span className="text-[11px] text-ink-3">{side} {line} · tap to chart</span>
      </header>
      <div className="grid grid-cols-[1fr_40px_52px_64px] gap-2 px-3.5 pt-2 text-[10px] text-ink-3">
        <span>Split</span><span className="text-right">Games</span><span className="text-right">Typical</span><span className="text-right">Hit rate</span>
      </div>
      <ul className="px-3.5 pb-1.5">
        {rows.filter((r) => r.xs.length).map((r) => {
          const v = r.xs.map(val), h = v.filter((x) => (side === "over" ? x > line : x < line)).length / v.length;
          const typ = [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
          const diff = h - base;
          return (
            <li key={r.k}>
              <button disabled={!r.pick} onClick={() => r.pick && onPick(...r.pick)}
                className="grid w-full grid-cols-[1fr_40px_52px_64px] items-center gap-2 border-t border-line py-2 text-left text-xs first:border-t-0 enabled:hover:bg-card-2">
                <span className="truncate text-ink-2">{r.k}</span>
                <Num className="text-right text-ink-3">{String(v.length)}</Num>
                <Num className="text-right text-ink">{Number.isInteger(typ) ? String(typ) : typ.toFixed(1)}</Num>
                <span className="flex items-center justify-end gap-1">
                  {v.length >= 4 && Math.abs(diff) >= 0.1 && <span className={cn("text-[9px]", diff > 0 ? "text-pos" : "text-neg")}>{diff > 0 ? "▲" : "▼"}</span>}
                  <Num className={cn(h >= 0.6 ? "text-pos" : h <= 0.4 ? "text-neg" : "text-ink")}>{`${Math.round(h * 100)}%`}</Num>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-line px-3.5 py-2 text-[10px] text-ink-3">Typical is his middle figure. Arrows mark a split 10+ points off his overall hit rate. Top 32 is the Order of Merit.</p>
    </section>
  );
}
