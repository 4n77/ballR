import { useEffect, useState } from "react";
import { Activity, Award, Flag, GraduationCap, Lightbulb, MapPin, Ruler, Shirt, Sparkles, Timer, TrendingUp, Trophy, UserRound, Weight } from "lucide-react";
import { cn } from "@/lib/cn";
import { Num } from "@/components/ui";
import { cloth, figClass, flag, isDebut, money, parseMoney, pct, running, type CourseStats, type Factor, type FactorKind, type FormView, type PastRun, type Person, type Rated, type Runner } from "@/data/racing/data";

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
