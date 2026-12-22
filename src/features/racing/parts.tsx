import { useEffect, useState } from "react";
import { Activity, Award, Flag, SlidersHorizontal, GraduationCap, Lightbulb, MapPin, Ruler, Shirt, Sparkles, Timer, TrendingUp, Trophy, UserRound, Weight } from "lucide-react";
import { cn } from "@/lib/cn";
import { Num } from "@/components/ui";
import { RUN_MARKETS, RUN_WINDOWS, cloth, figClass, flag, goingClass, goingIdx, hit, isDebut, runsIn, wpn, type RawRacing, type RunMarket, type RunWindow, money, parseMoney, pct, running, type CourseStats, type Factor, type FactorKind, type FormView, type PastRun, type Person, type Rated, type Runner } from "@/data/racing/data";

/** The jockey's colours, or the saddle-cloth number when there's no image. */
export function Silk({ r, size = 28 }: { r: Pick<Runner, "silk" | "no">; size?: number }) {
  const [bad, setBad] = useState(false);
  if (r.silk && !bad) return <img src={r.silk} alt="" loading="lazy" onError={() => setBad(true)} className="shrink-0 object-contain" style={{ width: size, height: size }} />;
  return <span className="inline-flex shrink-0 items-center justify-center rounded-md bg-card-3 text-ink-3" style={{ width: size, height: size }}><Shirt size={size * 0.6} strokeWidth={1.6} /></span>;
}

/** Last six runs as coloured boxes, newest on the left: 1st lime, 2nd green, 3rd yellow, unplaced grey, falls red. */
export function FormBoxes({ form, size = 18, debut }: { form: FormView; size?: number; debut?: boolean }) {
  if (!form.figs.length) return debut ? <DebutTag /> : <span className="text-[10px] text-ink-3">No runs in feed</span>;
  return (
    <span className="inline-flex gap-0.5">
      {form.figs.map((x, i) => (
        <span key={i} title={`${x.run[0]} ${x.run[1]}: ${x.pos != null ? `${x.pos}${x.run[6] ? ` of ${x.run[6]}` : ""}` : x.run[9] ?? "did not finish"}`}
          className={cn("inline-flex items-center justify-center rounded-[4px] font-medium", figClass(x.f))} style={{ width: size, height: size, fontSize: size * 0.55 }}>
          {x.f}
        </span>
      ))}
    </span>
  );
}

/** Wins from rides in the last 30 days, coloured by strike rate. */
export function PersonChip({ p, label }: { p: Person | undefined | null; label: string }) {
  if (!p) return null;
  const [rides, wins] = p.d30;
  const rate = rides ? wins / rides : 0;
  return (
    <span className={cn("shrink-0 rounded-[4px] px-1 text-[9px]", !rides ? "bg-card-2 text-ink-3" : rate >= 0.2 ? "bg-pos-soft text-pos" : rate >= 0.1 ? "bg-card-3 text-ink-2" : "bg-neg-soft text-neg")}
      title={`${label}: ${wins} wins from ${rides} rides in 30 days`}>
      {rides ? `${wins}/${rides}` : "-"}
    </span>
  );
}

/** Saddle cloth: the runner's number on its racecourse colour. */
export function Cloth({ n, size = 22 }: { n: number | null | undefined; size?: number }) {
  const [bg, fg] = cloth(n);
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-[5px] font-semibold tabular-nums shadow-[inset_0_0_0_1px_rgba(128,128,128,0.35)]"
      style={{ width: size, height: size, background: bg, color: fg, fontSize: size * 0.5 }}>
      {n ?? "?"}
    </span>
  );
}

/** A country flag from a two-letter code, with its name on hover. */
export function CountryFlag({ cc, label }: { cc?: string | null; label?: string }) {
  if (!cc) return null;
  return <span title={label ? `${label}: ${cc.toUpperCase()}` : cc.toUpperCase()} className="text-[0.95em] leading-none">{flag(cc)}</span>;
}

/** A ring filled to the chance, number in the middle. */
export function ChanceRing({ p, size = 46, color = "var(--accent)" }: { p: number | null; size?: number; color?: string }) {
  const r = size / 2 - 4, c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--card-3)" strokeWidth={4} />
        {p != null && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" strokeDasharray={`${c * Math.min(1, p)} ${c}`} />}
      </svg>
      <Num className="absolute text-[11px] text-ink">{p != null ? pct(p) : "-"}</Num>
    </span>
  );
}

/** Recent finishing places as small bars: taller is better, coloured like the form boxes. */
export function PlaceSpark({ places, height = 18 }: { places: (number | null)[]; height?: number }) {
  if (!places.length) return null;
  return (
    <span className="inline-flex items-end gap-[2px]" style={{ height }} title="Recent rides, newest on the right">
      {places.map((p, i) => {
        const h = p == null ? 0.15 : p === 1 ? 1 : p === 2 ? 0.75 : p === 3 ? 0.6 : p <= 6 ? 0.35 : 0.2;
        const c = p === 1 ? "bg-accent" : p === 2 ? "bg-pos" : p === 3 ? "bg-yellow" : p == null ? "bg-neg" : "bg-ink-3/50";
        return <span key={i} className={cn("w-[3px] rounded-[1px]", c)} style={{ height: `${h * 100}%` }} />;
      })}
    </span>
  );
}

/** Market chance across, form rating up: runners top-left have better form than their price says. */
export function PriceFormChart({ rows }: { rows: Rated[] }) {
  const pts = rows.filter((x) => running(x.r) && x.p != null && x.rating != null);
  if (pts.length < 3) return <p className="px-4 py-6 text-center text-xs text-ink-3">Not enough form in the data to plot.</p>;
  const W = 320, H = 200, pad = 30;
  const maxP = Math.max(0.1, ...pts.map((x) => x.p!)) * 1.08;
  const X = (p: number) => pad + (p / maxP) * (W - pad - 10), Y = (r: number) => H - pad - (r / 100) * (H - pad - 10);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block max-h-72 w-full">
      <rect x={pad} y={10} width={(X(maxP / 3) - pad)} height={Y(60) - 10} fill="var(--yellow)" opacity={0.08} rx={4} />
      <text x={pad + 4} y={22} fontSize={8} fill="var(--yellow)">Form beats price</text>
      <text x={4} y={H / 2} fontSize={8} fill="var(--ink-3)" transform={`rotate(-90 8 ${H / 2})`} textAnchor="middle">Form</text>
      {[0, 50, 100].map((v) => <g key={v}><line x1={pad} x2={W - 10} y1={Y(v)} y2={Y(v)} stroke="var(--line)" /><text x={pad - 4} y={Y(v) + 3} fontSize={8} textAnchor="end" fill="var(--ink-3)">{v}</text></g>)}
      {[0, 0.5, 1].map((f) => <text key={f} x={X(maxP * f * 0.92)} y={H - pad + 12} fontSize={8} textAnchor="middle" fill="var(--ink-3)">{pct(maxP * f * 0.92)}</text>)}
      <text x={W - 10} y={H - 4} fontSize={8} textAnchor="end" fill="var(--ink-3)">Chance from prices →</text>
      
      {pts.map((x) => {
        const [bg, fg] = cloth(x.r.no);
        return (
          <g key={x.r.id}>
            <title>{`${x.r.name}: ${pct(x.p!)} chance, form ${x.rating}`}</title>
            <circle cx={X(x.p!)} cy={Y(x.rating!)} r={8} fill={bg} stroke="rgba(0,0,0,0.35)" />
            <text x={X(x.p!)} y={Y(x.rating!) + 3} fontSize={8.5} fontWeight={600} textAnchor="middle" fill={fg}>{x.r.no ?? ""}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Prize money by finishing place as bars. */
export function PrizeLadder({ prizes }: { prizes: string[] }) {
  const vals = prizes.map((p) => parseMoney(p)?.[0] ?? 0);
  const max = Math.max(1, ...vals);
  const tone = ["bg-accent", "bg-pos", "bg-yellow", "bg-ink-3", "bg-ink-3", "bg-ink-3"];
  return (
    <ul className="space-y-1.5">
      {prizes.slice(0, 6).map((p, i) => (
        <li key={i} className="grid grid-cols-[28px_minmax(0,1fr)_64px] items-center gap-2 text-xs">
          <span className="text-ink-3">{ordinal(i + 1)}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-card-3"><span className={cn("block h-full rounded-full", tone[i])} style={{ width: `${(vals[i] / max) * 100}%` }} /></span>
          <Num className="text-right text-ink">{money(p)}</Num>
        </li>
      ))}
    </ul>
  );
}
const ordinal = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;

/** Finishing places over past runs, oldest left, 1st at the top. */
export function FormLine({ runs }: { runs: PastRun[] }) {
  const xs = runs.slice(0, 10).reverse();
  if (xs.length < 2) return null;
  const W = 300, H = 110, pad = 20;
  const X = (i: number) => pad + (i / (xs.length - 1)) * (W - pad * 2), Y = (p: number | null) => 12 + ((Math.min(p ?? 10, 10) - 1) / 9) * (H - 30);
  const fill = (p: number | null | undefined) => (p === 1 ? "var(--accent)" : p === 2 ? "var(--pos)" : p === 3 ? "var(--yellow)" : p == null ? "var(--neg)" : "var(--ink-3)");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full">
      {[1, 3, 10].map((v) => <g key={v}><line x1={pad} x2={W - pad} y1={Y(v)} y2={Y(v)} stroke="var(--line)" strokeDasharray={v === 3 ? "3 3" : undefined} /><text x={pad - 5} y={Y(v) + 3} fontSize={8} textAnchor="end" fill="var(--ink-3)">{v === 10 ? "10+" : v}</text></g>)}
      <polyline points={xs.map((x, i) => `${X(i)},${Y(x[5])}`).join(" ")} fill="none" stroke="var(--ink-3)" strokeWidth={1.5} opacity={0.6} />
      {xs.map((x, i) => (
        <g key={i}>
          <title>{`${x[0]} ${x[1]}: ${x[5] != null ? `${x[5]}${x[6] ? ` of ${x[6]}` : ""}` : x[9] ?? "did not finish"}`}</title>
          <circle cx={X(i)} cy={Y(x[5])} r={5} fill={fill(x[5])} />
          <text x={X(i)} y={H - 4} fontSize={7.5} textAnchor="middle" fill="var(--ink-3)">{x[0].slice(5).split("-").reverse().join("/")}</text>
        </g>
      ))}
    </svg>
  );
}

/** Win rate from low, middle and high draws at a course. */
export function DrawBias({ s }: { s: CourseStats }) {
  const rates = s.byDraw.map((d) => (d.runs ? d.wins / d.runs : 0));
  const max = Math.max(0.05, ...rates);
  const best = rates.indexOf(Math.max(...rates));
  return (
    <div className="flex h-28 items-end gap-3">
      {s.byDraw.map((d, i) => (
        <div key={d.label} className="flex flex-1 flex-col items-center gap-1">
          <Num className="text-xs text-ink">{d.runs ? pct(rates[i]) : "-"}</Num>
          <span className={cn("w-full rounded-t-md", i === best && d.runs >= 10 ? "bg-accent" : "bg-card-3")} style={{ height: `${Math.max(4, (rates[i] / max) * 64)}px` }} />
          <span className="text-[10px] text-ink-3">{d.label} <Num>{`(${d.runs})`}</Num></span>
        </div>
      ))}
    </div>
  );
}

/** A red countdown to the off that ticks every second, then "Off" once the race has started. */
export function OffTimer({ t, className, big }: { t: number; className?: string; big?: boolean }) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => { const id = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(id); }, []);
  const s = Math.round(t - now);
  if (s <= 0) return <span className={cn("inline-flex items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 text-warn", big ? "text-sm" : "text-[10px]", className)}><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-warn" />Off</span>;
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  const txt = d ? `${d}d ${h}h` : h ? `${h}h ${pad(m)}m ${pad(sec)}s` : `${pad(m)}:${pad(sec)}`;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full bg-neg-soft px-2 py-0.5 font-medium tabular-nums text-neg", big ? "text-sm" : "text-[10px]", className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full bg-neg", s < 900 && "animate-pulse")} />{txt}
    </span>
  );
}

/** Racing's form guide as a grid: each runner's last six runs in colour, newest first. */
export function FormHeatmap({ rows }: { rows: Rated[] }) {
  const field = rows.filter((x) => running(x.r)).sort((a, b) => (a.r.no ?? 99) - (b.r.no ?? 99));
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-[22px_minmax(0,1fr)_repeat(6,22px)] gap-1 text-[9px] text-ink-3"><span /><span />{["1", "2", "3", "4", "5", "6"].map((n, i) => <span key={n} className="text-center">{i === 0 ? "Last" : `-${i}`}</span>)}</div>
      {field.map((x) => (
        <div key={x.r.id} className="grid grid-cols-[22px_minmax(0,1fr)_repeat(6,22px)] items-center gap-1">
          <Cloth n={x.r.no} size={20} />
          <span className="truncate text-xs text-ink">{x.r.name}</span>
          {Array.from({ length: 6 }, (_, i) => {
            const f = x.form.figs[i];
            const deb = i === 0 && isDebut(x.r, x.form);
            if (!f) return <span key={i} className={cn("h-[22px] rounded-[4px]", deb ? "bg-[#38bdf8]/15" : "bg-card-2")} title={deb ? "Debut" : ""} />;
            return <span key={i} title={`${f.run[0]} ${f.run[1]}`} className={cn("flex h-[22px] items-center justify-center rounded-[4px] text-[10px] font-medium", figClass(f.f))}>{f.f}</span>;
          })}
        </div>
      ))}
      <p className="pt-1 text-[10px] text-ink-3">Lime 1st, green 2nd, yellow 3rd, red fell or pulled up, blue debut.</p>
    </div>
  );
}

/** "Debut" tag for a horse with no past runs. */
export const DebutTag = () => <span className="rounded-[4px] bg-[#38bdf8]/15 px-1.5 py-px text-[10px] text-[#38bdf8]">Debut</span>;

const FACTOR_ICON: Record<FactorKind, typeof Shirt> = {
  market: TrendingUp, tip: Lightbulb, form: Activity, course: MapPin, trip: Ruler, class: Award, fresh: Timer,
  rider: UserRound, trainer: GraduationCap, draw: Flag, history: Trophy, weight: Weight, debut: Sparkles,
};
const TONE = { good: "bg-pos-soft text-pos", bad: "bg-neg-soft text-neg", info: "bg-card-3 text-ink-2" };

/** Factors as rows with an icon, green for the case for, red against, grey for context. */
export function FactorList({ items, empty }: { items: Factor[]; empty?: string }) {
  if (!items.length) return <p className="text-xs text-ink-3">{empty ?? "Nothing stands out."}</p>;
  return (
    <ul className="space-y-1.5">
      {items.map((f, i) => {
        const Icon = FACTOR_ICON[f.kind];
        return (
          <li key={i} className="flex items-start gap-2 text-xs">
            <span className={cn("mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-md", TONE[f.tone])}><Icon size={11} /></span>
            <span className={cn("leading-snug", f.tone === "info" ? "text-ink-2" : "text-ink")}>{f.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Count of points for and against, as a split bar. */
export function CaseMeter({ items, compact }: { items: Factor[]; compact?: boolean }) {
  const g = items.filter((f) => f.tone === "good").length, b = items.filter((f) => f.tone === "bad").length;
  if (compact) return <span className="inline-flex items-center gap-1 text-[10px] tabular-nums"><span className="text-pos">+{g}</span><span className="text-neg">−{b}</span></span>;
  const total = Math.max(1, g + b);
  return (
    <div>
      <div className="flex h-2 overflow-hidden rounded-full bg-card-3">
        <span className="bg-pos" style={{ width: `${(g / total) * 100}%` }} />
        <span className="bg-neg" style={{ width: `${(b / total) * 100}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[10px]"><span className="text-pos">{g} for</span><span className="text-neg">{b} against</span></div>
    </div>
  );
}

export interface RunCtx { track?: string; cc?: string; f?: number | null; going?: string; surface?: string; cls?: string }
type Filt = { going: "all" | "same" | "faster" | "softer"; surface: "all" | "turf" | "aw"; course: "all" | "here"; trip: "all" | "same" | "shorter" | "longer"; cls: "all" | "same" | "lower" | "higher"; field: "all" | "small" | "big"; price: "all" | "fav" | "mid" | "big"; country: "all" | "here" };
const NO_FILT: Filt = { going: "all", surface: "all", course: "all", trip: "all", cls: "all", field: "all", price: "all", country: "all" };
const isTurf = (s: string) => /turf/i.test(s);
function passes(x: PastRun, f: Filt, c: RunCtx) {
  const gi = goingIdx(x[3]), gc = c.going ? goingIdx(c.going) : -1;
  if (f.going !== "all") { if (gi < 0 || gc < 0) return false; if (f.going === "same" && Math.abs(gi - gc) > 1) return false; if (f.going === "faster" && gi >= gc) return false; if (f.going === "softer" && gi <= gc) return false; }
  if (f.surface === "turf" && !isTurf(x[4])) return false;
  if (f.surface === "aw" && (isTurf(x[4]) || !x[4])) return false;
  if (f.course === "here" && x[1] !== c.track) return false;
  if (f.country === "here" && (x[10] ?? "") !== c.cc) return false;
  if (f.trip !== "all") { if (!x[2] || !c.f) return false; const d = x[2] - c.f; if (f.trip === "same" && Math.abs(d) > 1) return false; if (f.trip === "shorter" && d >= -1) return false; if (f.trip === "longer" && d <= 1) return false; }
  if (f.cls !== "all") { const a = Number(x[8]), b = Number(c.cls); if (!a || !b) return false; if (f.cls === "same" && a !== b) return false; if (f.cls === "lower" && a <= b) return false; if (f.cls === "higher" && a >= b) return false; }
  if (f.field === "small" && !(x[6] && x[6] <= 8)) return false;
  if (f.field === "big" && !(x[6] && x[6] >= 12)) return false;
  if (f.price !== "all") { const p = x[7]; if (!p) return false; if (f.price === "fav" && p > 4) return false; if (f.price === "mid" && (p <= 4 || p > 10)) return false; if (f.price === "big" && p <= 10) return false; }
  return true;
}
const FILTERS: { key: keyof Filt; label: string; opts: [string, string][] }[] = [
  { key: "going", label: "Going", opts: [["all", "Any"], ["same", "Like today"], ["faster", "Faster"], ["softer", "Softer"]] },
  { key: "trip", label: "Trip", opts: [["all", "Any"], ["same", "±1f"], ["shorter", "Shorter"], ["longer", "Longer"]] },
  { key: "surface", label: "Surface", opts: [["all", "Any"], ["turf", "Turf"], ["aw", "All-weather"]] },
  { key: "course", label: "Course", opts: [["all", "Any"], ["here", "This course"]] },
  { key: "cls", label: "Class", opts: [["all", "Any"], ["same", "Same"], ["lower", "Lower grade"], ["higher", "Higher grade"]] },
  { key: "price", label: "Price", opts: [["all", "Any"], ["fav", "4.0 or less"], ["mid", "4-10"], ["big", "Over 10"]] },
  { key: "field", label: "Field", opts: [["all", "Any"], ["small", "8 or fewer"], ["big", "12 or more"]] },
  { key: "country", label: "Country", opts: [["all", "Any"], ["here", "This country"]] },
];

/**
 * A horse's runs as bars, newest on the right: taller for a better finish, green when it landed the chosen
 * market and red when it didn't, with W, P or N (or Y and N for top 4 and top 8) under each. Filters narrow
 * the runs to today's going, trip, surface, course, class, price band, field size or country.
 */
export function RunHitChart({ runs, ctx }: { runs: PastRun[]; ctx: RunCtx }) {
  const [win, setWin] = useState<RunWindow>("l10");
  const [mk, setMk] = useState<RunMarket>("place");
  const [f, setF] = useState<Filt>(NO_FILT);
  const [open, setOpen] = useState(false);
  const active = (Object.keys(f) as (keyof Filt)[]).filter((k) => f[k] !== "all");
  const matching = runs.filter((x) => passes(x, f, ctx));
  const xs = runsIn(matching, win).slice().reverse();
  const rates = RUN_MARKETS.map((m) => ({ m, n: xs.filter((x) => hit(x, m.key)).length }));
  const sel = rates.find((r) => r.m.key === mk)!;
  const label = (x: PastRun) => (mk === "win" || mk === "place" ? wpn(x) : hit(x, mk) ? "Y" : "N");
  const hgt = (x: PastRun) => (x[5] == null ? 0.08 : Math.max(0.12, 1 - (Math.min(x[5], 12) - 1) / 12));
  const fin = xs.filter((x) => x[5] != null).map((x) => x[5]!);
  const avgPos = fin.length ? fin.reduce((a, b) => a + b, 0) / fin.length : null;
  const pr = xs.map((x) => x[7]).filter((v): v is number => !!v);
  const avgPrice = pr.length ? pr.reduce((a, b) => a + b, 0) / pr.length : null;
  // Level-stake return on a 1-unit win bet at the run's price.
  const roi = pr.length ? xs.reduce((a, x) => a + (x[7] ? (x[5] === 1 ? x[7] - 1 : -1) : 0), 0) : null;
  const avgLineY = avgPos != null ? Math.max(0.12, 1 - (Math.min(avgPos, 12) - 1) / 12) : null;
  const quick = (k: keyof Filt, v: string, text: string) => (
    <button key={k + v} onClick={() => setF({ ...f, [k]: f[k] === v ? "all" : v } as Filt)} className={cn("h-7 shrink-0 rounded-full border px-2.5 text-[11px]", f[k] === v ? "border-[#9d7bff] bg-[#8b5cf6]/15 text-[#9d7bff]" : "border-line bg-card text-ink-2 hover:border-line-2")}>{text}</button>
  );
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="no-scrollbar -mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1">
          {RUN_WINDOWS.map((w) => (
            <button key={w.key} onClick={() => setWin(w.key)} className={cn("h-7 shrink-0 rounded-md border px-2 text-[11px]", w.key === win ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>{w.label}</button>
          ))}
        </div>
        <button onClick={() => setOpen(!open)} className={cn("inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[11px]", active.length ? "border-[#9d7bff] bg-[#8b5cf6]/15 text-[#9d7bff]" : "border-line bg-card text-ink-2")}>
          <SlidersHorizontal size={12} /> Filters{active.length ? ` (${active.length})` : ""}
        </button>
      </div>
      <div className="no-scrollbar mt-1.5 flex gap-1 overflow-x-auto">
        {ctx.going && quick("going", "same", `${ctx.going} going`)}
        {ctx.f && quick("trip", "same", "This trip")}
        {ctx.track && quick("course", "here", ctx.track)}
        {ctx.cls && quick("cls", "same", `Class ${ctx.cls}`)}
        {ctx.surface && quick("surface", isTurf(ctx.surface) ? "turf" : "aw", isTurf(ctx.surface) ? "Turf" : "All-weather")}
        {active.length > 0 && <button onClick={() => setF(NO_FILT)} className="h-7 shrink-0 px-2 text-[11px] text-ink-3 hover:text-ink">Clear</button>}
      </div>
      {open && (
        <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-line bg-card-2/40 p-2.5 sm:grid-cols-2">
          {FILTERS.map((g) => (
            <div key={g.key} className="flex items-center gap-2">
              <span className="w-14 shrink-0 text-[10px] text-ink-3 uppercase">{g.label}</span>
              <div className="no-scrollbar flex gap-1 overflow-x-auto">
                {g.opts.map(([v, t]) => (
                  <button key={v} onClick={() => setF({ ...f, [g.key]: v } as Filt)} className={cn("h-6 shrink-0 rounded-md border px-2 text-[10px]", f[g.key] === v ? "border-[#9d7bff] bg-[#8b5cf6]/15 text-[#9d7bff]" : "border-line bg-card text-ink-2")}>{t}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="mt-2 grid grid-cols-4 gap-1.5">
        {rates.map(({ m, n }) => {
          const r = xs.length ? n / xs.length : 0;
          return (
            <button key={m.key} onClick={() => setMk(m.key)} className={cn("rounded-lg border px-2 py-1.5 text-left", m.key === mk ? "border-accent bg-accent-soft" : "border-line bg-card hover:border-line-2")}>
              <span className="block truncate text-[9px] text-ink-3 uppercase">{m.label}</span>
              <span className="flex items-baseline justify-between gap-1">
                <Num className={cn("text-sm", r >= 0.5 ? "text-pos" : r >= 0.25 ? "text-ink" : "text-neg")}>{`${n}/${xs.length}`}</Num>
                <Num className="text-[10px] text-ink-3">{xs.length ? pct(r) : "-"}</Num>
              </span>
              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-card-3"><span className={cn("block h-full rounded-full", r >= 0.5 ? "bg-pos" : r >= 0.25 ? "bg-ink-3" : "bg-neg")} style={{ width: `${r * 100}%` }} /></span>
            </button>
          );
        })}
      </div>
      {xs.length === 0 ? <p className="py-10 text-center text-xs text-ink-3">No runs match{active.length ? " these filters" : " this window"}.</p> : (
        <>
          <div className="relative mt-4 flex h-52 items-end gap-1 border-b border-line pb-px sm:h-72">
            {avgLineY != null && (
              <span className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-yellow/70" style={{ bottom: `${avgLineY * 100}%` }}>
                <span className="absolute -top-4 right-0 rounded bg-yellow-soft px-1 text-[9px] text-yellow">avg {avgPos!.toFixed(1)}</span>
              </span>
            )}
            {xs.map((x, i) => {
              const ok = hit(x, mk);
              return (
                <div key={i} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${x[0]} ${x[1]}: ${x[5] != null ? `${x[5]} of ${x[6] ?? "?"}` : x[9] ?? "did not finish"} · ${x[2] ?? "?"}f · ${x[3] || "?"} · ${x[4] || ""}${x[7] ? ` · ${x[7]}` : ""}`}>
                  <Num className={cn("mb-0.5 text-[9px]", ok ? "text-ink" : "text-ink-3")}>{x[5] != null ? String(x[5]) : (x[9] ?? "U")[0]}</Num>
                  <span className={cn("w-full max-w-12 rounded-t-[4px] transition-opacity group-hover:opacity-80", ok ? (x[5] === 1 ? "bg-accent" : "bg-pos") : "bg-neg/70")} style={{ height: `${hgt(x) * 100}%` }} />
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex gap-1">
            {xs.map((x, i) => {
              const l = label(x);
              return (
                <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
                  <span className={cn("w-full max-w-12 rounded-[3px] text-center text-[11px] font-semibold", l === "W" ? "bg-accent text-accent-ink" : l === "P" || l === "Y" ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg")}>{l}</span>
                  <span className={cn("h-1 w-full max-w-12 rounded-full", goingClass(x[3]).split(" ")[0])} title={x[3]} />
                  {xs.length <= 15 && <Num className={cn("truncate text-[8px]", x[1] === ctx.track ? "text-pos" : "text-ink-3")}>{x[0].slice(5).split("-").reverse().join("/")}</Num>}
                  {xs.length <= 12 && <Num className="truncate text-[8px] text-ink-3">{x[7] ? x[7].toFixed(1) : ""}</Num>}
                </div>
              );
            })}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded-lg bg-card-2 px-2 py-1.5"><div className="text-[9px] text-ink-3 uppercase">Avg finish</div><Num className="text-sm text-yellow">{avgPos?.toFixed(1) ?? "-"}</Num></div>
            <div className="rounded-lg bg-card-2 px-2 py-1.5"><div className="text-[9px] text-ink-3 uppercase">Avg price</div><Num className="text-sm text-ink">{avgPrice?.toFixed(1) ?? "-"}</Num></div>
            <div className="rounded-lg bg-card-2 px-2 py-1.5" title="Profit or loss backing it to win with 1 unit each run, at the price shown"><div className="text-[9px] text-ink-3 uppercase">1u win bets</div><Num className={cn("text-sm", roi == null ? "text-ink-3" : roi >= 0 ? "text-pos" : "text-neg")}>{roi == null ? "-" : `${roi >= 0 ? "+" : ""}${roi.toFixed(1)}u`}</Num></div>
          </div>
          <p className="mt-2 text-[10px] leading-snug text-ink-3">
            {sel.m.label}: <span className="text-ink-2">{sel.n} of {xs.length}</span>{active.length ? ` matching runs (${matching.length} in all)` : " runs"}. Bars are finishing places, newest on the right; red missed. Thin strip under each is the going. {mk === "win" || mk === "place" ? "W won, P placed 2nd or 3rd, N neither." : "Y yes, N no."}
          </p>
        </>
      )}
    </div>
  );
}

/** Every runner's strike rates for win, place, top 4 and top 8 over the same window, plus its last five as W, P, N. */
export function HitRateTable({ rows, w }: { rows: Rated[]; w: RawRacing }) {
  const [win, setWin] = useState<RunWindow>("l10");
  const field = rows.filter((x) => running(x.r)).sort((a, b) => (a.r.no ?? 99) - (b.r.no ?? 99));
  const cell = (n: number, of: number) => {
    const r = of ? n / of : 0;
    return <span className={cn("inline-block w-12 rounded-md py-1 text-center tabular-nums", !of ? "text-ink-3" : r >= 0.5 ? "bg-pos-soft text-pos" : r >= 0.25 ? "bg-card-3 text-ink" : "bg-neg-soft text-neg")}>{of ? `${n}/${of}` : "-"}</span>;
  };
  return (
    <div>
      <div className="no-scrollbar flex gap-1 overflow-x-auto px-4 pt-3">
        {RUN_WINDOWS.map((x) => (
          <button key={x.key} onClick={() => setWin(x.key)} className={cn("h-7 shrink-0 rounded-md border px-2 text-[11px]", x.key === win ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>{x.label}</button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="mt-2 w-full min-w-[480px] text-xs">
          <thead><tr className="border-b border-line text-[10px] text-ink-3 uppercase">
            <th className="py-2 pl-4 text-left font-normal">Runner</th><th className="text-left font-normal">Last 5</th>
            {RUN_MARKETS.map((m) => <th key={m.key} className="px-1 text-center font-normal">{m.key === "place" ? "Place" : m.label}</th>)}
          </tr></thead>
          <tbody>
            {field.map((x) => {
              const runs = x.r.horse != null ? w.horses[x.r.horse]?.runs ?? [] : [];
              const xs = runsIn(runs, win);
              const last5 = runsIn(runs, "l5");
              return (
                <tr key={x.r.id} className="border-b border-line last:border-b-0">
                  <td className="py-1.5 pl-4"><span className="flex items-center gap-2"><Cloth n={x.r.no} size={20} /><span className="max-w-32 truncate text-ink">{x.r.name}</span></span></td>
                  <td><span className="flex gap-0.5">{last5.length ? last5.map((y, i) => { const l = wpn(y); return <span key={i} className={cn("inline-flex h-5 w-5 items-center justify-center rounded-[3px] text-[10px] font-semibold", l === "W" ? "bg-accent text-accent-ink" : l === "P" ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg")}>{l}</span>; }) : <span className="text-[10px] text-ink-3">No runs in feed</span>}</span></td>
                  {RUN_MARKETS.map((m) => <td key={m.key} className="px-1 py-1 text-center">{cell(xs.filter((y) => hit(y, m.key)).length, xs.length)}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-4 pt-2 pb-3 text-[10px] text-ink-3">W won, P placed 2nd or 3rd, N neither. Non-runners left out; falls and pull-ups count as misses.</p>
    </div>
  );
}
