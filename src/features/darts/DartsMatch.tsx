import { useMemo } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, BarChart3, BookOpen, History, ListChecks, TrendingDown, TrendingUp, Users } from "lucide-react";
import { Empty, GradeBadge, IconButton, Num, PANEL, Skeleton } from "@/components/ui";
import { StreakFlame } from "@/components/StreakFlame";
import { useTimeZone } from "@/store/settings";
import { relTime, shortDate, tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import { D_GROUPS, D_STATS, type DGroup, type DMarket, type DModel, type DOutcome } from "@/data/darts/model";
import { tourOf, type DartsWorld, type RawFixture } from "@/data/darts/world";
import { EdgeTag, useOdds } from "@/features/soccer/common";
import { ChanceBar, pctS } from "@/features/soccer/match/parts";
import { PriceButton } from "@/features/common/PriceButton";
import { LiveDot } from "@/features/soccer/match/Live";
import { P1_C, P2_C, PlayerBadge, betOf, fill, modelFor, nameOf, propsFor, shortOf, sideColor, useDarts } from "./common";
import { ScoringBoard } from "./Dartboard";

type Tab = "overview" | "markets" | "props" | "h2h" | "books";
const TABS: { key: Tab; label: string; icon: typeof BarChart3 }[] = [
  { key: "overview", label: "Overview", icon: BarChart3 },
  { key: "markets", label: "Markets", icon: ListChecks },
  { key: "props", label: "Props", icon: Users },
  { key: "h2h", label: "H2H", icon: History },
  { key: "books", label: "Books", icon: BookOpen },
];

export function DartsMatch() {
  const { id } = useParams();
  const { data: w, loading, error } = useDarts();
  const [q, setQ] = useSearchParams();
  const nav = useNavigate();
  const tz = useTimeZone();
  const f = w?.fixture.get(Number(id));
  const tab = (q.get("tab") as Tab) ?? "overview";
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(q);
    for (const [k, v] of Object.entries(patch)) { if (v == null) next.delete(k); else next.set(k, v); }
    setQ(next, { replace: true });
  };
  if (error) return <Empty title="Couldn't load darts" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-32" /><Skeleton className="h-96" /></div>;
  if (!f) return <Empty title="Match not found" body="It may have finished. Matches cover the last two days and the next week." />;
  const m = modelFor(w, f);
  const done = f.st === "finished" || f.st === "walkover";

  return (
    <div className="mx-auto max-w-5xl pb-6">
      <div className="flex items-center gap-2 px-2 pt-2">
        <IconButton label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}><ArrowLeft size={18} /></IconButton>
        <span className="truncate text-xs text-ink-3">{tourOf(w, f)}{f.rd ? ` · ${f.rd}` : ""}</span>
      </div>
      <header className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 px-4 pt-2 pb-3">
        <PlayerHead w={w} id={f.p[0]} i={0} />
        <div className="flex flex-col items-center gap-1 pt-3 text-center">
          {f.sc && (done || f.st === "live") ? (
            <>
              <span className="text-3xl text-ink"><Num>{`${f.sc[0]}-${f.sc[1]}`}</Num></span>
              {f.st === "live" ? <span className="inline-flex items-center gap-1 text-xs text-warn"><LiveDot /> Live{f.lg ? ` · legs ${f.lg[0]}-${f.lg[1]}` : ""}</span> : <span className="text-xs text-ink-3">Final</span>}
            </>
          ) : <span className="text-xs text-ink-2">{tipOff(new Date(f.t * 1000).toISOString(), tz)}</span>}
          <span className="max-w-[120px] text-[10px] leading-tight text-ink-3">{m.fm.label}</span>
          <span className="text-[10px] text-ink-3">~<Num className="text-ink-2">{String(Math.round(m.expLegs))}</Num> legs</span>
        </div>
        <PlayerHead w={w} id={f.p[1]} i={1} />
      </header>
      <WinBar w={w} f={f} m={m} />
      <div className="no-scrollbar mx-3 mb-3 flex gap-1.5 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => set({ tab: t.key })} aria-pressed={tab === t.key}
            className={cn("inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs whitespace-nowrap sm:min-w-0 sm:flex-1 sm:text-sm transition-colors",
              tab === t.key ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>
            <t.icon size={14} className="shrink-0" />{t.label}
          </button>
        ))}
      </div>
      {tab === "overview" && <Overview w={w} f={f} m={m} />}
      {tab === "markets" && <Markets w={w} f={f} m={m} group={(q.get("m") as DGroup) || null} onGroup={(g) => set({ m: g })} />}
      {tab === "props" && <Props w={w} f={f} />}
      {tab === "h2h" && <H2H w={w} f={f} />}
      {tab === "books" && <Books w={w} f={f} />}
    </div>
  );
}

function PlayerHead({ w, id, i }: { w: DartsWorld; id: number; i: 0 | 1 }) {
  const p = w.players.get(id);
  return (
    <Link to={`/darts/player/${id}`} className="flex flex-col items-center gap-1.5 text-center">
      <PlayerBadge w={w} id={id} size={56} color={sideColor(i)} />
      <span className="text-base leading-tight text-ink">{p?.n}</span>
      <span className="text-[11px] text-ink-3">{p?.c}</span>
      <span className="flex flex-wrap justify-center gap-1 text-[10px]">
        {p?.rk && <span className="rounded-[3px] bg-card-3 px-1.5 text-ink-2">#{p.rk} OoM</span>}
        {p?.elo && <span className="rounded-[3px] bg-card-3 px-1.5 text-ink-2">ELO {Math.round(p.elo)}</span>}
      </span>
    </Link>
  );
}

/** Win chance as a bar, with where it comes from. */
function WinBar({ w, f, m }: { w: DartsWorld; f: RawFixture; m: DModel }) {
  const src = m.sources;
  return (
    <section className="mx-3 mb-3 rounded-xl border border-line bg-card p-3">
      <div className="mb-1.5 flex justify-between text-[11px] text-ink-3"><span>Win chance</span><span>leg chance <Num className="text-ink-2">{pctS(m.q)}</Num> v <Num className="text-ink-2">{pctS(1 - m.q)}</Num></span></div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        <span style={{ width: `${m.p1 * 100}%`, background: P1_C }} />
        <span style={{ width: `${(1 - m.p1) * 100}%`, background: P2_C }} />
      </div>
      <div className="mt-1.5 flex justify-between">
        <span className="text-lg" style={{ color: P1_C }}><Num>{pctS(m.p1)}</Num></span>
        <span className="text-lg" style={{ color: P2_C }}><Num>{pctS(1 - m.p1)}</Num></span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 border-t border-line pt-2 text-center text-[11px]">
        {[["Bookmakers", src.market], ["ELO rating", src.elo], ["Averages", src.stats]].map(([k, v]) => (
          <div key={k as string}>
            <div className="text-[10px] text-ink-3">{k}</div>
            <Num className="text-ink">{v == null ? "-" : `${Math.round((v as number) * 100)}-${Math.round((1 - (v as number)) * 100)}`}</Num>
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-[10px] text-ink-3">{shortOf(w, f.p[0])} first. Books count 70% when priced, ELO and averages 15% each.</p>
    </section>
  );
}

/* ---------------------------------------------------------------- overview */

function Overview({ w, f, m }: { w: DartsWorld; f: RawFixture; m: DModel }) {
  const [a, b] = m.forms;
  const pa = w.players.get(f.p[0]), pb = w.players.get(f.p[1]);
  const med = (xs: number[]) => { const s = [...xs].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const rows: [string, number, number, (x: number) => string, boolean?][] = [
    ["3-dart average", a.avg, b.avg, (x) => x.toFixed(1)],
    ["Checkout %", a.co, b.co, (x) => `${x.toFixed(1)}%`],
    ["180s a leg", a.r180, b.r180, (x) => x.toFixed(2)],
    ["140+ a leg", a.r140, b.r140, (x) => x.toFixed(2)],
    ["Typical high checkout", med(a.hc), med(b.hc), (x) => String(Math.round(x))],
    ["Legs won", a.legsShare * 100, b.legsShare * 100, (x) => `${Math.round(x)}%`],
    ["Order of Merit", pa?.rk ?? 999, pb?.rk ?? 999, (x) => (x >= 999 ? "-" : `#${x}`), true],
  ];
  return (
    <div className="space-y-3 px-3">
      <section className={cn(PANEL, "p-3.5")}>
        <h3 className="text-sm text-ink">Scoring board</h3>
        <p className="mb-2 text-[11px] text-ink-3">Last 30 matches. Each ring is one part of the game, brighter when he does it more than the field.</p>
        <ScoringBoard w={w} forms={m.forms} names={[shortOf(w, f.p[0]), shortOf(w, f.p[1])]} />
      </section>
      <section className={cn(PANEL, "p-3.5")}>
        <h3 className="mb-2 text-sm text-ink">Head to head on form</h3>
        <ul className="space-y-2">
          {rows.map(([k, x, y, fmt, low]) => {
            const better = low ? x < y : x > y;
            return (
              <li key={k} className="grid grid-cols-[64px_1fr_64px] items-center gap-2 text-xs">
                <Num className={cn("text-left", better ? "text-ink" : "text-ink-3")}>{fmt(x)}</Num>
                <span className="text-center text-[11px] text-ink-3">{k}</span>
                <Num className={cn("text-right", !better && x !== y ? "text-ink" : "text-ink-3")}>{fmt(y)}</Num>
              </li>
            );
          })}
        </ul>
      </section>
      <section className={cn(PANEL, "p-3.5")}>
        <h3 className="text-sm text-ink">Averages, last 15</h3>
        <p className="mb-2 text-[11px] text-ink-3">Each dot is a match, oldest on the left.</p>
        <AvgChart w={w} f={f} />
      </section>
      <FormList w={w} f={f} />
    </div>
  );
}

/** Two lines of match averages, one per player, on one scale. */
function AvgChart({ w, f }: { w: DartsWorld; f: RawFixture }) {
  const before = f.st === "finished" ? f.t : Infinity;
  const series = f.p.map((id) => (w.byPlayer.get(id) ?? []).filter((x) => x.stats && x.t < before).slice(0, 15).reverse().map((x) => x.stats![0]));
  const all = series.flat();
  if (all.length < 4) return <p className="text-sm text-ink-3">Not enough matches with stats yet.</p>;
  const lo = Math.floor(Math.min(...all) / 5) * 5, hi = Math.ceil(Math.max(...all) / 5) * 5;
  const W = 300, H = 120;
  const y = (v: number) => H - ((v - lo) / Math.max(1, hi - lo)) * (H - 10) - 5;
  const ticks = [lo, (lo + hi) / 2, hi];
  return (
    <svg viewBox={`0 0 ${W + 28} ${H}`} className="w-full" role="img" aria-label="Match averages">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={28} x2={W + 28} y1={y(t)} y2={y(t)} stroke="var(--line)" />
          <text x={22} y={y(t)} textAnchor="end" dominantBaseline="central" className="fill-ink-3" style={{ fontSize: 9 }}>{Math.round(t)}</text>
        </g>
      ))}
      {series.map((s, i) => {
        const x = (k: number) => 28 + (s.length > 1 ? (k / (s.length - 1)) * (W - 8) + 4 : W / 2);
        const c = i === 0 ? P1_C : P2_C;
        return (
          <g key={i}>
            <polyline fill="none" stroke={c} strokeWidth={2} strokeLinejoin="round" points={s.map((v, k) => `${x(k)},${y(v)}`).join(" ")} />
            {s.map((v, k) => <circle key={k} cx={x(k)} cy={y(v)} r={2.6} fill={c} />)}
          </g>
        );
      })}
    </svg>
  );
}

function FormList({ w, f }: { w: DartsWorld; f: RawFixture }) {
  const tz = useTimeZone();
  const before = f.st === "finished" ? f.t : Infinity;
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {f.p.map((id, i) => (
        <section key={id} className={PANEL}>
          <header className="flex items-center gap-2 border-b border-line px-3.5 py-2">
            <PlayerBadge w={w} id={id} size={20} color={sideColor(i as 0 | 1)} />
            <span className="text-sm text-ink">{shortOf(w, id)}: last 8</span>
            <Link to={`/darts/player/${id}`} className="ml-auto text-xs text-ink-3 hover:text-ink">Player</Link>
          </header>
          <ul className="divide-y divide-line px-3.5">
            {(w.byPlayer.get(id) ?? []).filter((x) => x.t < before).slice(0, 8).map((x) => (
              <li key={x.id} className="flex items-center gap-2 py-1.5 text-xs">
                <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] text-[10px]", x.won ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg")}>{x.won ? "W" : "L"}</span>
                <span className="min-w-0 flex-1 truncate text-ink-2">{w.players.get(x.opp)?.flag} {nameOf(w, x.opp)}</span>
                <Num className="w-9 shrink-0 text-right text-ink">{`${x.for}-${x.against}`}</Num>
                <Num className="w-10 shrink-0 text-right text-ink-3">{x.stats ? x.stats[0].toFixed(1) : "-"}</Num>
                <span className="w-11 shrink-0 text-right text-[10px] text-ink-3">{shortDate(new Date(x.t * 1000).toISOString(), tz)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- markets */

function Markets({ w, f, m, group, onGroup }: { w: DartsWorld; f: RawFixture; m: DModel; group: DGroup | null; onGroup: (g: DGroup | null) => void }) {
  const groups = D_GROUPS.filter((g) => m.markets.some((x) => x.group === g));
  const shown = m.markets.filter((x) => !group || x.group === group);
  return (
    <div className="space-y-3 px-3">
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {[null, ...groups].map((g) => (
          <button key={g ?? "all"} onClick={() => onGroup(g)}
            className={cn("inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-xs", group === g ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2 hover:text-ink")}>{g ?? "All"}</button>
        ))}
      </div>
      <div className="gap-3 md:columns-2 [&>*]:mb-3 [&>*]:break-inside-avoid">
        {shown.map((x) => <MarketCard key={x.id} w={w} f={f} m={x} />)}
      </div>
      <p className="text-[11px] leading-snug text-ink-3">
        Chance is the model's, with its fair price under it. The books price the match winner only, so every other market is the model's fair price. A nine-dart finish isn't offered: the stats don't record one, so there's nothing honest to price it from.
      </p>
    </div>
  );
}

const COLS = "grid-cols-[minmax(0,1fr)_54px_76px]";
function MarketCard({ w, f, m }: { w: DartsWorld; f: RawFixture; m: DMarket }) {
  const odds = useOdds();
  const priced = m.outcomes.some((o) => o.book);
  const best = Math.max(...m.outcomes.map((o) => o.p));
  let last: number | undefined;
  return (
    <section className={PANEL}>
      <header className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2">
        <span className="min-w-0">
          <span className="block text-sm text-ink">{fill(w, f, m.title)}</span>
          {m.note && <span className="block text-[10px] text-ink-3">{m.note}</span>}
        </span>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px]", priced ? "bg-accent-soft text-accent" : "bg-card-3 text-ink-3")}>{priced ? "Real odds" : "Model only"}</span>
      </header>
      <ul className="px-3.5 py-1">
        {m.outcomes.map((o: DOutcome) => {
          const split = m.lined && last !== undefined && Math.abs(o.line ?? 0) !== Math.abs(last);
          last = o.line;
          return (
            <li key={o.key} className={cn("grid min-h-11 items-center gap-x-2 py-1", COLS, split && "border-t border-line")}>
              <span className="min-w-0">
                <span className={cn("line-clamp-2 text-sm leading-tight", o.p === best && !m.lined ? "text-ink" : "text-ink-2")}>{fill(w, f, o.label)}</span>
                <ChanceBar p={o.p} className="mt-1 w-full max-w-[120px]" />
              </span>
              <span className="text-right leading-tight">
                <Num className="block text-sm text-ink">{pctS(o.p)}</Num>
                <Num className="block text-[10px] text-ink-3">{odds(o.fair)}</Num>
              </span>
              <span className="flex justify-end">
                {o.book ? (
                  <span className="flex flex-col items-end gap-0.5">
                    <PriceButton bet={betOf(w, f, m, o)} ev={o.ev} className="h-10 w-[72px]" />
                    {o.ev !== undefined && <EdgeTag ev={o.ev} className="h-4 text-[10px]" />}
                  </span>
                ) : <span className="text-[10px] text-ink-3">fair only</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ---------------------------------------------------------------- props */

function Props({ w, f }: { w: DartsWorld; f: RawFixture }) {
  const props = propsFor(w, f);
  return (
    <div className="grid grid-cols-1 gap-3 px-3 md:grid-cols-2">
      {f.p.map((id, i) => (
        <section key={id} className={PANEL}>
          <header className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
            <PlayerBadge w={w} id={id} size={24} color={sideColor(i as 0 | 1)} />
            <span className="text-sm text-ink">{nameOf(w, id)}</span>
          </header>
          <ul className="divide-y divide-line">
            {props.filter((p) => p.player === id).map((p) => {
              const s = D_STATS.find((x) => x.id === p.stat)!;
              const side = p.pOver >= 0.5 ? "over" : "under";
              const l10 = p.vals.slice(0, 10), hits = l10.filter((v) => v > p.line).length;
              return (
                <li key={p.stat}>
                  <Link to={`/darts/player/${id}?stat=${p.stat}&match=${f.id}`} className="flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-card-2">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-ink">{s.label} <Num className="text-ink-2">{`O/U ${p.line}`}</Num></span>
                      <span className="mt-0.5 block text-[11px] text-ink-3">
                        proj <Num className="text-ink-2">{p.projection.toFixed(s.count ? 1 : 1)}</Num> · over <Num className="text-ink-2">{pctS(p.pOver)}</Num> · L10 over <Num className="text-ink-2">{`${hits}/${l10.length}`}</Num>
                      </span>
                    </span>
                    <StreakFlame n={side === "over" ? Math.max(0, p.streak) : Math.max(0, -p.streak)} side={side} />
                    <span className={cn("w-12 text-right text-[11px]", side === "over" ? "text-pos" : "text-neg")}>{side === "over" ? "Over" : "Under"}</span>
                    <GradeBadge grade={p.grades[side].grade} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="text-[11px] leading-snug text-ink-3 md:col-span-2">
        Lines are set like a bookmaker would: the half-point closest to even on the model. Counts (180s, 140+, 100+) scale his rate per leg to the legs this match should run. Tap a prop for the chart.
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------- head to head */

function H2H({ w, f }: { w: DartsWorld; f: RawFixture }) {
  const tz = useTimeZone();
  const h = f.h2h;
  const ours = useMemo(() => (w.byPlayer.get(f.p[0]) ?? []).filter((x) => x.opp === f.p[1] && x.id !== f.id), [w, f]);
  if (!h || !h.n) return <div className="px-3"><Empty title="First meeting" body={`${nameOf(w, f.p[0])} and ${nameOf(w, f.p[1])} haven't met in the matches on record.`} /></div>;
  const tot = h.w[0] + h.w[1] || 1;
  return (
    <div className="space-y-3 px-3">
      <section className={cn(PANEL, "p-3.5")}>
        <div className="flex items-baseline justify-between">
          <span className="text-3xl" style={{ color: P1_C }}><Num>{String(h.w[0])}</Num></span>
          <span className="text-xs text-ink-3"><Num>{String(h.n)}</Num> meetings</span>
          <span className="text-3xl" style={{ color: P2_C }}><Num>{String(h.w[1])}</Num></span>
        </div>
        <div className="mt-2 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
          <span style={{ width: `${(h.w[0] / tot) * 100}%`, background: P1_C }} />
          <span style={{ width: `${(h.w[1] / tot) * 100}%`, background: P2_C }} />
        </div>
        {h.avg[0] != null && h.avg[1] != null && (
          <div className="mt-2 flex justify-between text-xs text-ink-3">
            <span>avg <Num className="text-ink">{h.avg[0].toFixed(1)}</Num></span>
            <span>Average in their meetings</span>
            <span>avg <Num className="text-ink">{h.avg[1].toFixed(1)}</Num></span>
          </div>
        )}
      </section>
      <section className={PANEL}>
        <h3 className="border-b border-line px-3.5 py-2 text-sm text-ink">Meetings</h3>
        <ul className="divide-y divide-line px-3.5">
          {(ours.length ? ours.map((x) => ({ id: x.id, t: x.t, tour: x.tour, round: x.round, won: x.won, a: x.for, b: x.against, s1: x.stats, s2: x.oppStats }))
            : h.r.map((x) => ({ id: x[0], t: x[1], tour: x[2], round: x[3], won: x[4] === 1, a: x[5], b: x[6], s1: null, s2: null }))).map((x) => (
            <li key={x.id} className="py-2 text-xs">
              <div className="flex items-center gap-2">
                <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] text-[10px]", x.won ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg")}>{x.won ? "W" : "L"}</span>
                <span className="min-w-0 flex-1 truncate text-ink-2">{x.tour}{x.round ? ` · ${x.round}` : ""}</span>
                <Num className="text-ink">{`${x.a}-${x.b}`}</Num>
                <span className="w-12 text-right text-[10px] text-ink-3">{shortDate(new Date(x.t * 1000).toISOString(), tz)}</span>
              </div>
              {x.s1 && x.s2 && (
                <div className="mt-1 grid grid-cols-3 gap-1 pl-7 text-[10px] text-ink-3">
                  <span>avg <Num className="text-ink-2">{`${x.s1[0].toFixed(1)}-${x.s2[0].toFixed(1)}`}</Num></span>
                  <span>180s <Num className="text-ink-2">{`${x.s1[2]}-${x.s2[2]}`}</Num></span>
                  <span>high <Num className="text-ink-2">{`${x.s1[5]}-${x.s2[5]}`}</Num></span>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      <p className="text-[11px] text-ink-3">Scores from {shortOf(w, f.p[0])}'s side. Sets in a sets match, legs otherwise.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- books */

function Books({ w, f }: { w: DartsWorld; f: RawFixture }) {
  const odds = useOdds();
  const generated = w.generatedAt;
  const rows = f.books.filter((b) => !/consensus|oddssafari/i.test(b[0])).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return <div className="px-3"><Empty title="No prices yet" body="Books usually price a match a day or two out." /></div>;
  const best = [Math.max(...rows.map((r) => r[1])), Math.max(...rows.map((r) => r[2]))];
  const Mv = ({ m }: { m: string | null }) => (m === "SHORTENING" ? <TrendingDown size={11} className="text-pos" aria-label="Shortening" /> : m === "DRIFTING" ? <TrendingUp size={11} className="text-neg" aria-label="Drifting" /> : null);
  return (
    <div className="space-y-2 px-3">
      <section className={PANEL}>
        <div className="grid grid-cols-[1fr_80px_80px] gap-2 border-b border-line px-3.5 py-2 text-[11px] text-ink-3">
          <span>Book</span><span className="truncate text-right">{shortOf(w, f.p[0])}</span><span className="truncate text-right">{shortOf(w, f.p[1])}</span>
        </div>
        <ul className="divide-y divide-line px-3.5">
          {rows.map((r) => (
            <li key={r[0]} className="grid grid-cols-[1fr_80px_80px] items-center gap-2 py-2 text-sm">
              <span className="truncate text-ink-2">{r[0]}</span>
              <span className="flex items-center justify-end gap-1"><Mv m={r[3]} /><Num className={r[1] === best[0] ? "text-pos" : "text-ink"}>{odds(r[1])}</Num></span>
              <span className="flex items-center justify-end gap-1"><Mv m={r[4]} /><Num className={r[2] === best[1] ? "text-pos" : "text-ink"}>{odds(r[2])}</Num></span>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-[11px] text-ink-3">Match winner, {rows.length} books, checked {relTime(generated)}. Green is the best price. Arrows show the last move: down is shortening, up is drifting.</p>
    </div>
  );
}
