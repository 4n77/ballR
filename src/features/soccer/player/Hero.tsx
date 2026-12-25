import { BookmarkButton } from "@/features/common/BookmarkButton";
import { useMemo, useState } from "react";
import { CardCell, NextCard, type DefRow } from "@/features/common/NextCard";
import { dvpTable } from "@/data/soccer/analysis";
import { Face, modelFor, propsFor } from "../common";
import { PlayerSwitch, type SwitchPlayer } from "@/features/common/PlayerSwitch";
import { Link } from "react-router-dom";
import { ChevronDown, BarChart3, BedDouble, Layers, MapPin, Shirt, Swords, Timer, Trophy, LineChart, Minus, Plus, RotateCcw, Shield, SlidersHorizontal, Sigma, X } from "lucide-react";
import { Num, PANEL, Segmented } from "@/components/ui";
import { ModelCells, chanceTone, defAxisFrom, type ModelCell } from "@/features/common/ModelCells";
import { TeamLogo } from "@/components/media";
import { cn } from "@/lib/cn";
import { formatLine, shortDate, signed, tipOff } from "@/lib/format";
import { useSettings, useTimeZone } from "@/store/settings";
import { useChartPrefs, type ChartType } from "@/store/player";
import { formatOdds } from "@/lib/format";
import { BarChart, SideToggle } from "@/features/player/BarChart";
import { soccerNote } from "@/data/soccer/notes";
import { ChoiceButton, MinutesButton, OpponentButton, type OppTeam } from "@/features/player/FilterBar";
import { EUROPE, NIGHT_FROM, POSITIONS, RANGES, REST, applyFilter, rankWords, summarise, tierOf, type Game } from "@/data/soccer/analysis";
import { useSv, lc } from "./view";
import { SoccerBoxSheet } from "../BoxSheet";

const PLOT_H = 280;
const DASH = ["4 3", "1.5 2.5", "7 3 1.5 3", "2 5"];
const TEXT = { over: "text-pos", under: "text-neg", push: "text-ink-3" } as const;
const OVERLAYS = [
  { key: "min", label: "Minutes" },
  { key: "xg", label: "xG" },
  { key: "xa", label: "xA" },
  { key: "shots", label: "Shots" },
] as const;
type OverlayKey = (typeof OVERLAYS)[number]["key"];

/** The page's main picture, the same as the NBA one: each game against a line you can drag, with filters. */
export function Hero({ onOpenFilters }: { onOpenFilters: () => void }) {
  const v = useSv();
  const myApps = v.w.apps.get(v.pid) ?? [];
  const tz = useTimeZone();
  const prefs = useChartPrefs();
  const { stat, line, games, pool, filter, side } = v;
  const values = games.map((g) => g.stats[stat.key]);
  const sum = summarise(values, line);
  const sideHits = side === "over" ? sum.hits : sum.n - sum.hits;
  const rate = sum.n ? sideHits / sum.n : 0;
  const [sel, setSel] = useState<number | null>(null);
  const [options, setOptions] = useState(false);
  const [overlays, setOverlays] = useState<OverlayKey[]>([]);
  const chartType = prefs.type;

  const ground = v.next?.h ?? null;
  const oppTeams: OppTeam[] = useMemo(() => {
    const lg = v.next?.l ?? v.all[0]?.league;
    const ids = lg != null ? [...new Set(v.all.filter((g) => g.league === lg).map((g) => g.opp))] : [];
    if (v.nextOpp != null && !ids.includes(v.nextOpp)) ids.push(v.nextOpp);
    return ids.map((id) => {
      const t = v.asTeam(id);
      return { id: String(id), abbr: t.abbr, name: t.name, logo: <TeamLogo team={t} size={16} />, dvp: lg != null ? v.ctx.oppRank(id, lg)?.rank : undefined, table: lg != null ? v.ctx.tableRank(id, lg)?.rank : undefined };
    });
  }, [v]);
  const avgMin = useMemo(() => { const xs = v.all.filter((g) => g.min > 0); return xs.length ? xs.reduce((a, g) => a + g.min, 0) / xs.length : 0; }, [v.all]);
  const quick: { on: boolean }[] = [filter.opps.length > 0, !!filter.band, !!filter.mins, !!filter.role, !!filter.location || filter.ground != null || !!filter.comp, filter.rest.length > 0 || !!filter.ko, !!filter.result].map((on) => ({ on }));
  // Active filters the quick row does not show.
  const chips: { key: string; label: string; clear: () => void }[] = [
    ...(filter.opp != null ? [{ key: "opp", label: `v ${v.asTeam(filter.opp).abbr}`, clear: () => v.patch({ opp: null }) }] : []),
    ...(filter.tiers.length ? [{ key: "tier", label: `${filter.tiers.map((t) => t[0].toUpperCase() + t.slice(1)).join(", ")} defences`, clear: () => v.patch({ tiers: [] }) }] : []),
    ...(filter.minMin != null ? [{ key: "min", label: `${filter.minMin}+ min`, clear: () => v.patch({ minMin: null }) }] : []),
    ...filter.with.map((id) => ({ key: `w${id}`, label: `With ${v.name(id)}`, clear: () => v.patch({ with: filter.with.filter((x) => x !== id) }) })),
    ...filter.without.map((id) => ({ key: `o${id}`, label: `Without ${v.name(id)}`, clear: () => v.patch({ without: filter.without.filter((x) => x !== id) }) })),
  ];
  const activeN = chips.length + quick.filter((q) => q.on).length;

  // Hit rate for each range under the other filters, at this line and side. Tap to switch.
  const tiles = useMemo(() => RANGES.map((r) => {
    const vals = applyFilter(v.all, filter, v.ctx, r.value).games.map((g) => g.stats[stat.key]);
    const s = summarise(vals, line);
    const h = side === "over" ? s.hits : s.n - s.hits;
    return { ...r, n: s.n, h, rate: s.n ? h / s.n : 0 };
  }), [v.all, v.ctx, filter, stat.key, line, side]);

  const chronological = useMemo(() => games.slice().reverse(), [games]);
  const selected = sel !== null && sel < chronological.length ? chronological[sel] : null;
  const overlayOn = chartType !== "dist" && overlays.length > 0;
  const defOn = prefs.def && chartType !== "dist";
  const posName = POSITIONS.find((p) => p.key === v.pos)?.plural ?? "players";
  const nextDef = v.next && v.nextOpp != null ? v.def(v.nextOpp, v.next.l) : null;
  const label = (s: "over" | "under") => (s === "over" ? "Over" : "Under");

  return (
    <div className="space-y-3">
      {/* Pick: the model's numbers, a bookmark and the matchup. Side, hit rate and line sit on the chart. */}
      <section className={PANEL + " p-3"}>
        <div className="flex items-stretch gap-2">
          <ModelStrip />
          <SaveTag />
        </div>
        <MatchupStrip />
      </section>

      {/* Chart */}
      <section className={PANEL}>
        {/* Hit rate for the games on the chart, at this line and side, and the line itself. */}
        <div className="flex h-11 items-center gap-2 overflow-hidden px-3.5 pt-3">
          <span className={cn("shrink-0 text-2xl leading-none", !sum.n ? "text-ink" : rate >= 0.6 ? "text-pos" : rate <= 0.4 ? "text-neg" : "text-ink")}>
            <Num>{sum.n ? `${Math.round(rate * 100)}%` : "-"}</Num>
          </span>
          <span className="shrink-0 whitespace-nowrap text-sm text-ink-2"><Num>{`${sideHits}/${sum.n}`}</Num></span>
          <span className="min-w-0 truncate text-xs text-ink-3">{label(side).toLowerCase()} <span className="hidden min-[420px]:inline"><Num>{formatLine(line)}</Num> </span>{stat.short}</span>
          <div className="ml-auto shrink-0"><LineStepper /></div>
        </div>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3.5 pt-3" role="tablist" aria-label="Range">
          {tiles.map((t) => {
            const on = filter.range === t.value;
            return (
              <button
                key={t.value}
                role="tab"
                aria-selected={on}
                onClick={() => v.patch({ range: t.value })}
                className={cn("flex min-w-[54px] shrink-0 flex-col items-start rounded-[6px] border px-2 py-1 text-left transition-colors", on ? "border-accent bg-accent-soft" : "border-line-2 hover:border-ink-3")}
              >
                <span className={cn("text-[10px]", on ? "text-accent" : "text-ink-3")}>{t.label}</span>
                <span className={cn("text-sm", !t.n ? "text-ink-3" : t.rate >= 0.6 ? "text-pos" : t.rate <= 0.4 ? "text-neg" : "text-ink")}>
                  <Num>{t.n ? `${Math.round(t.rate * 100)}%` : "-"}</Num>
                </span>
                <span className="text-[9px] text-ink-3"><Num>{`${t.h}/${t.n}`}</Num></span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5 px-3.5 pt-2.5">
          <SideToggle side={side} onSide={v.setSide} />
          <button onClick={onOpenFilters} className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-line-2 px-2.5 text-xs text-ink hover:border-accent">
            <SlidersHorizontal size={14} /> Filters{activeN ? <span className="text-accent">{activeN}</span> : null}
          </button>
          <span className="hidden text-xs whitespace-nowrap text-ink-3 sm:inline"><Num>{`${games.length}/${pool.length}`}</Num></span>
          <div className="ml-auto flex items-center gap-1.5">
            {chartType !== "dist" && (
              <button
                onClick={() => prefs.set({ def: !prefs.def })}
                aria-pressed={prefs.def}
                aria-label="Show opponents' defence on the chart"
                className={cn("inline-flex h-8 items-center gap-1 rounded-[6px] border px-2 text-xs transition-colors", prefs.def ? "border-def bg-def-soft text-def" : "border-line-2 text-ink-2 hover:text-ink")}
              >
                <Shield size={13} /> <span className="hidden min-[400px]:inline">Def</span>
              </button>
            )}
            <button
              onClick={() => setOptions(!options)}
              aria-expanded={options}
              aria-label="Chart overlays"
              className={cn("inline-flex h-8 w-8 items-center justify-center rounded-[6px] border transition-colors", options || overlayOn ? "border-accent text-accent" : "border-line-2 text-ink-2 hover:text-ink")}
            >
              <Layers size={14} />
            </button>
            <Segmented
              size="sm"
              value={chartType}
              onChange={(t: ChartType) => prefs.set({ type: t })}
              options={[
                { value: "bar", label: <span aria-label="Bar chart"><BarChart3 size={13} /></span> },
                { value: "line", label: <span aria-label="Line chart"><LineChart size={13} /></span> },
                { value: "dist", label: <span aria-label="Distribution"><Sigma size={13} /></span> },
              ]}
            />
          </div>
        </div>

        <div className="no-scrollbar mt-2.5 flex gap-1.5 overflow-x-auto px-3.5 pb-0.5" role="group" aria-label="Filters">
          <OpponentButton
            icon={<Swords size={15} />}
            teams={oppTeams}
            ids={filter.opps.map(String)}
            band={filter.band}
            next={v.nextOpp != null ? String(v.nextOpp) : null}
            hasTable
            n={(v.next?.l ?? v.all[0]?.league) != null ? v.ctx.tableRank(oppTeams[0] ? Number(oppTeams[0].id) : -1, (v.next?.l ?? v.all[0]?.league)!)?.n ?? 20 : 20}
            onChange={({ ids, band }) => v.patch({ opps: ids.map(Number), band, opp: null })}
          />
          <MinutesButton label="Mins" icon={<Timer size={15} />} value={filter.mins} onChange={(mins) => v.patch({ mins, minMin: null })}
            maxMin={Math.max(90, ...v.all.map((g) => g.min))} avg={avgMin} games={pool.map((g) => g.min)} />
          <ChoiceButton icon={<Shirt size={15} />} label="Role" empty="Any" onClear={() => v.patch({ role: null })} groups={[{ options: [
            { key: "s", label: "Started", on: filter.role === "start", toggle: () => v.patch({ role: filter.role === "start" ? null : "start" }) },
            { key: "b", label: "Off the bench", on: filter.role === "sub", toggle: () => v.patch({ role: filter.role === "sub" ? null : "sub" }) },
          ] }]} />
          <ChoiceButton icon={<MapPin size={15} />} label="Venue" empty="Anywhere" onClear={() => v.patch({ location: null, ground: null, comp: null })} groups={[
            { title: "Where", options: [
              { key: "h", label: "Home", on: filter.location === "home", toggle: () => v.patch({ location: filter.location === "home" ? null : "home" }) },
              { key: "a", label: "Away", on: filter.location === "away", toggle: () => v.patch({ location: filter.location === "away" ? null : "away" }) },
              ...(ground != null ? [{ key: "g", label: `At ${v.asTeam(ground).abbr}`, on: filter.ground === ground, toggle: () => v.patch({ ground: filter.ground === ground ? null : ground }) }] : []),
            ] },
            { title: "Competition", options: [
              { key: "lg", label: "League", on: filter.comp === "league", toggle: () => v.patch({ comp: filter.comp === "league" ? null : "league" }) },
              { key: "eu", label: "Europe", on: filter.comp === "europe", toggle: () => v.patch({ comp: filter.comp === "europe" ? null : "europe" }) },
            ] },
          ]} />
          <ChoiceButton icon={<BedDouble size={15} />} label="Schedule" empty="Any" onClear={() => v.patch({ rest: [], ko: null })} groups={[
            { title: "Days since last game", options: REST.map((r) => ({ key: r.value, label: r.label, on: filter.rest.includes(r.value), toggle: () => v.patch({ rest: filter.rest.includes(r.value) ? filter.rest.filter((x) => x !== r.value) : [...filter.rest, r.value] }) })) },
            { title: "Kick-off", options: [
              { key: "d", label: "Day", on: filter.ko === "day", toggle: () => v.patch({ ko: filter.ko === "day" ? null : "day" }) },
              { key: "n", label: "Night", on: filter.ko === "night", toggle: () => v.patch({ ko: filter.ko === "night" ? null : "night" }) },
            ] },
          ]} />
          <ChoiceButton icon={<Trophy size={15} />} label="Result" empty="Any" onClear={() => v.patch({ result: null })} groups={[{ options: (["W", "D", "L"] as const).map((k) => (
            { key: k, label: { W: "Wins", D: "Draws", L: "Losses" }[k], on: filter.result === k, toggle: () => v.patch({ result: filter.result === k ? null : k }) }
          )) }]} />
        </div>

        {chips.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5 px-3.5">
            {chips.map((c) => (
              <button key={c.key} onClick={c.clear} className="inline-flex h-7 items-center gap-1 rounded-[6px] bg-accent-soft px-2 text-xs text-accent">
                {c.label} <X size={12} />
              </button>
            ))}
            <button onClick={v.reset} className="h-7 px-1.5 text-xs text-ink-3 underline-offset-2 hover:text-ink hover:underline">Reset all</button>
          </div>
        )}

        {options && chartType !== "dist" && (
          <div className="anim-fade mx-3.5 mt-2.5 rounded-lg bg-card-2 p-2.5">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              <span className="w-14 shrink-0 text-[11px] text-ink-3">Overlay</span>
              {OVERLAYS.map((o, i) => {
                const on = overlays.includes(o.key);
                return (
                  <button
                    key={o.key}
                    onClick={() => setOverlays(on ? overlays.filter((x) => x !== o.key) : [...overlays, o.key])}
                    aria-pressed={on}
                    className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[6px] border px-2 text-[11px] transition-colors", on ? "border-line-2 bg-card-3 text-ink" : "border-line text-ink-3 hover:text-ink-2")}
                  >
                    <svg width="14" height="4" aria-hidden><line x1="0" y1="2" x2="14" y2="2" stroke="currentColor" strokeWidth="1.5" strokeDasharray={DASH[i]} /></svg>
                    {o.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="px-3.5 pt-3 pb-3.5">
          {games.length === 0 ? (
            <div className="flex h-[220px] flex-col items-center justify-center rounded-md border border-dashed border-line-2 text-center">
              <p className="text-sm text-ink">No games match these filters</p>
              <button onClick={v.reset} className="mt-3 h-8 rounded-[6px] border border-line-2 px-3 text-xs text-ink hover:border-accent">Reset filters</button>
            </div>
          ) : chartType === "dist" ? (
            <Distribution values={values} />
          ) : (
            <BarChart
              pick={side}
              bars={chronological.map((g) => {
                const val = g.stats[stat.key];
                const t = v.asTeam(g.opp);
                return {
                  key: String(g.match), value: val, date: new Date(g.t * 1000).toISOString(), opp: t, home: g.home, outline: g.opp === v.nextOpp,
                  flag: soccerNote(v.w, v.pid, g, myApps),
                  title: `${shortDate(new Date(g.t * 1000).toISOString(), tz)} ${g.home ? "v" : "@"} ${t.name}: ${val} ${stat.short} in ${g.min} min`,
                };
              })}
              line={line}
              onLine={v.setLine}
              maxLine={stat.max}
              type={chartType}
              height={PLOT_H}
              avg={sum.avg}
              selected={sel}
              onSelect={setSel}
              next={v.next && v.nextOpp != null ? { opp: v.asTeam(v.nextOpp), home: v.next.h === v.team, date: new Date(v.next.t * 1000).toISOString(), card: <NextGameCard />, defY: defOn ? v.def(v.nextOpp, v.next.l)?.y : undefined, defFrom: defOn && chronological.length ? v.def(chronological[chronological.length - 1].opp, chronological[chronological.length - 1].league)?.y ?? 0.5 : undefined } : undefined}
              defAxis={defOn ? defAxisFrom(chronological.map((g) => v.def(g.opp, g.league))) : undefined}
              layers={overlayOn || defOn ? () => [
                ...(defOn ? [
                  <polyline
                    key="def"
                    fill="none"
                    style={{ stroke: "var(--def)" }}
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    points={chronological.map((g, i) => `${i + 0.5},${97 - (v.def(g.opp, g.league)?.y ?? 0.5) * 94}`).join(" ")}
                  />,
                ] : []),
                ...(overlayOn ? overlays.map((o) => {
                  const ov = chronological.map((g) => (o === "min" ? g.min : g.stats[o]));
                  const top = o === "min" ? 100 : Math.max(0.5, ...ov) * 1.1;
                  return (
                    <polyline
                      key={o}
                      fill="none"
                      style={{ stroke: "var(--text)" }}
                      strokeOpacity="0.75"
                      strokeWidth="1.5"
                      strokeDasharray={DASH[OVERLAYS.findIndex((x) => x.key === o)]}
                      vectorEffect="non-scaling-stroke"
                      points={ov.map((x, i) => `${i + 0.5},${100 - (x / top) * 100}`).join(" ")}
                    />
                  );
                }) : []),
              ] : undefined}
            />
          )}
          {defOn && games.length > 0 && (
            <p className="mt-2 flex items-start gap-2 text-[11px] leading-snug text-ink-3">
              <span aria-hidden className="mt-1.5 h-0.5 w-4 shrink-0 rounded-full bg-def" />
              <span>
                Def: what each opponent allows {posName} in {lc(stat.label)} in that competition. Bottom is the toughest defence, top the softest.
                {nextDef && v.nextOpp != null ? <> {v.asTeam(v.nextOpp).abbr} allows <Num className="text-ink-2">{nextDef.allowed.toFixed(2)}</Num> a game, <span className="text-ink-2">{rankWords(nextDef.rank, nextDef.n)}</span>.</> : null}
              </span>
            </p>
          )}
          {selected && <GameDetail g={selected} onClose={() => setSel(null)} />}
        </div>
        <div className="px-3.5 pb-3.5">
          <SoccerSwitch />
        </div>
      </section>
    </div>
  );
}

/** Bookmark the pick at its fair price, in his next match. */
function SaveTag() {
  const v = useSv();
  if (v.pOver == null) return null;
  const p = v.side === "over" ? v.pOver : 1 - v.pOver;
  const f = v.next;
  if (!f || p <= 0.001) return null;
  return (
    <BookmarkButton className="h-auto w-11 self-stretch" bet={{
      sport: "soccer", game: f.id, t: f.t, h: f.h, a: f.a, market: `prop:${v.pid}:${v.stat.key}`, marketTitle: `${v.stat.label} (player)`,
      outcome: `${v.side}@${v.line}`, label: `${v.player?.name ?? "Player"} ${v.side === "over" ? "over" : "under"} ${v.line} ${v.stat.short}`,
      price: Math.round((1 / p) * 100) / 100, book: "Fair", p, href: `/soccer/player/${v.pid}?stat=${v.stat.key}&line=${v.line}`,
    }} />
  );
}

function LineStepper() {
  const v = useSv();
  const changed = v.line !== v.defaultLine;
  return (
    <div className="flex items-center gap-1" aria-label="Line">
      <button onClick={() => v.setLine(v.line - 1)} disabled={v.line <= 0.5} aria-label="Lower line" className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-line-2 text-ink hover:border-accent disabled:opacity-30">
        <Minus size={14} />
      </button>
      <span className={cn("w-11 text-center text-base", changed ? "text-accent" : "text-ink")}><Num>{formatLine(v.line)}</Num></span>
      <button onClick={() => v.setLine(v.line + 1)} disabled={v.line >= v.stat.max} aria-label="Raise line" className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-line-2 text-ink hover:border-accent disabled:opacity-30">
        <Plus size={14} />
      </button>
      <button onClick={() => v.setLine(v.defaultLine)} disabled={!changed} aria-label="Back to the usual line" title="Back to the usual line" className="flex h-8 w-6 items-center justify-center rounded-[6px] text-ink-3 hover:text-ink disabled:opacity-30">
        <RotateCcw size={14} />
      </button>
    </div>
  );
}

/** Next match, and how the opponent defends this stat against his position in that competition. */
function MatchupStrip() {
  const v = useSv();
  const [open, setOpen] = useState(false);
  const tz = useTimeZone();
  const f = v.next;
  if (!f || v.nextOpp == null) return <p className="mt-2 rounded-lg bg-card-2 px-3 py-2 text-xs text-ink-3">No match for his club in the next week.</p>;
  const opp = v.asTeam(v.nextOpp);
  const d = v.def(v.nextOpp, f.l);
  const posName = POSITIONS.find((p) => p.key === v.pos)?.plural ?? "players";
  const tier = d ? tierOf(d.rank, d.n) : "middle";
  const helps = v.side === "over" ? tier === "soft" : tier === "tough";
  const hurts = v.side === "over" ? tier === "tough" : tier === "soft";
  const verdict = helps ? `Good spot for the ${v.side}` : hurts ? `Works against the ${v.side}` : "Neutral matchup";
  const vs = d ? Math.round(d.vsLeague * 100) : null;
  const home = f.h === v.team;
  return (
    <div className="mt-2 rounded-lg bg-card-2 px-3 py-2">
      <div className="flex items-center gap-1">
      <Link to={`/soccer/match/${f.id}?tab=players&stat=${v.stat.key}&line=${v.line}`} className="flex min-w-0 flex-1 items-center gap-2 hover:text-accent">
        <TeamLogo team={opp} size={18} />
        <span className="min-w-0 flex-1 truncate text-sm text-ink">{home ? "v" : "@"} {opp.name}</span>
        <span className="shrink-0 text-[11px] text-ink-3">{tipOff(new Date(f.t * 1000).toISOString(), tz)}</span>
        {d && (
          <span className={cn("inline-flex h-6 shrink-0 items-center rounded-[5px] px-2 text-[10px] tracking-[0.08em]", tier === "tough" ? "bg-neg-soft text-neg" : tier === "soft" ? "bg-pos-soft text-pos" : "bg-card-3 text-ink-2")}>
            {tier.toUpperCase()}
          </span>
        )}
      </Link>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Matchup details" className="flex h-6 w-6 shrink-0 items-center justify-center text-ink-3 sm:hidden">
        <ChevronDown size={14} className={cn("transition-transform", open && "rotate-180")} />
      </button>
      </div>
      <p className={cn("mt-1.5 text-xs text-ink-2", open ? "block" : "hidden sm:block")}>
        {d ? <>Allows <Num>{d.allowed.toFixed(2)}</Num> {lc(v.stat.label)} to {posName} a game{vs ? <>, <span className={vs > 0 ? "text-pos" : "text-neg"}><Num>{`${Math.abs(vs)}%`}</Num> {vs > 0 ? "more" : "less"}</span> than average</> : null}. <span className="text-ink-3">{rankWords(d.rank, d.n)}.</span>{" "}</> : <span className="text-ink-3">Not enough games in this competition to rank them. </span>}
        <span className={helps ? "text-pos" : hurts ? "text-neg" : "text-ink-2"}>{verdict}.</span>
      </p>
    </div>
  );
}

function GameDetail({ g, onClose }: { g: Game; onClose: () => void }) {
  const v = useSv();
  const tz = useTimeZone();
  const value = g.stats[v.stat.key];
  const sd = value > v.line ? "over" : "under";
  const d = v.def(g.opp, g.league);
  const lg = v.w.league.get(g.league);
  const [box, setBox] = useState(false);
  return (
    <div className="anim-fade mt-3 rounded-md bg-card-2 px-3 py-2.5">
      {box && <SoccerBoxSheet w={v.w} matchId={g.match} team={g.team} highlight={v.pid} onClose={() => setBox(false)} />}
      <div className="flex items-center gap-2">
        <TeamLogo team={v.asTeam(g.opp)} size={20} />
        <span className="min-w-0 truncate text-sm text-ink">{g.home ? "v" : "@"} {v.asTeam(g.opp).name} · {shortDate(new Date(g.t * 1000).toISOString(), tz)}</span>
        <span className={cn("shrink-0 rounded-[4px] px-1.5 text-[10px] leading-5", g.result === "W" ? "bg-pos-soft text-pos" : g.result === "L" ? "bg-neg-soft text-neg" : "bg-card-3 text-ink-2")}>{g.result} <Num>{`${g.gf}-${g.gaa}`}</Num></span>
        <button onClick={() => setBox(true)} className="ml-auto h-7 shrink-0 rounded-[6px] border border-line-2 px-2 text-[11px] text-ink hover:border-accent">Box score</button>
        <button onClick={onClose} aria-label="Close" className="text-ink-3 hover:text-ink"><X size={14} /></button>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-y-1.5 text-xs sm:grid-cols-8">
        <Cell k={v.stat.short} val={formatLine(value)} tone={TEXT[sd]} />
        <Cell k="Min" val={`${g.min}'`} />
        <Cell k="Role" val={g.started ? "Start" : "Bench"} />
        <Cell k="Shots" val={`${g.stats.shots} (${g.stats.sot})`} />
        <Cell k="xG" val={g.stats.xg.toFixed(2)} />
        <Cell k="Opp rank" val={d ? `${d.rank}/${d.n}` : "-"} />
        <Cell k="Rest" val={g.rest == null ? "-" : `${g.rest}d`} />
        <Cell k="Kick-off" val={g.hour >= NIGHT_FROM ? "Night" : "Day"} />
      </div>
      <p className="mt-1.5 text-[10px] text-ink-3">{lg?.name}{EUROPE.has(g.league) ? "" : ""}</p>
    </div>
  );
}


function Cell({ k, val, tone }: { k: string; val: string; tone?: string }) {
  return (
    <div>
      <div className="text-[10px] text-ink-3">{k}</div>
      <div className={tone ?? "text-ink"}><Num>{val}</Num></div>
    </div>
  );
}

/** How often each count happened, with the line between. */
function Distribution({ values }: { values: number[] }) {
  const v = useSv();
  const hi = Math.max(Math.ceil(v.line), ...values);
  const buckets = Array.from({ length: hi + 1 }, (_, k) => ({ k, n: values.filter((x) => x === k).length }));
  const top = Math.max(1, ...buckets.map((b) => b.n));
  const linePos = ((v.line + 0.5) / buckets.length) * 100;
  return (
    <div>
      <div className="relative flex items-end gap-[3px]" style={{ height: PLOT_H }}>
        {buckets.map((b) => {
          const s = (b.k > v.line) === (v.side === "over") ? "over" : "under";
          return (
            <div key={b.k} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              {b.n > 0 && <span className={cn("mb-0.5 text-[10px] leading-3", TEXT[s])}><Num>{String(b.n)}</Num></span>}
              <span className={cn("w-full rounded-[2px]", b.n ? (s === "over" ? "bg-pos" : "bg-neg") : "bg-card-2")} style={{ height: `${Math.max(1.5, (b.n / top) * 88)}%` }} />
            </div>
          );
        })}
        <div className="pointer-events-none absolute inset-y-0 z-10 border-l border-dashed border-accent" style={{ left: `${linePos}%` }}>
          <span className="absolute -top-1 left-1 bg-card px-1 text-[10px] leading-4 text-accent"><Num>{formatLine(v.line)}</Num></span>
        </div>
      </div>
      <div className="mt-1.5 flex gap-[3px]">
        {buckets.map((b) => <div key={b.k} className="min-w-0 flex-1 text-center text-[9px] text-ink-3"><Num>{String(b.k)}</Num></div>)}
      </div>
    </div>
  );
}

/** The coming match: the pick, the model's goals and how the opponent defends every stat against his position. */
function NextGameCard() {
  const v = useSv();
  const tz = useTimeZone();
  const f = v.next!;
  const opp = v.nextOpp!;
  const home = f.h === v.team;
  const rows = useMemo(() => { try { return dvpTable(v.w, f.l, v.pos); } catch { return []; } }, [v.w, f.l, v.pos]);
  const mine = rows.find((r) => r.team === opp);
  const m = useMemo(() => { try { return modelFor(v.w, f); } catch { return null; } }, [v.w, f]);
  const label = (k: string) => v.stats.find((s) => s.key === k)?.label ?? ({ xg: "xG", xa: "xA", sot: "Shots on target", ppp: "Power-play points", pim: "Penalty minutes" } as Record<string, string>)[k] ?? k;
  const def: DefRow[] = mine ? Object.entries(mine.stats).map(([k, c]) => ({ key: k, label: label(k), allowed: c.allowed, rank: c.rank, focus: k === v.stat.key }))
    .sort((a, b) => Number(b.focus) - Number(a.focus)) : [];
  const vals = v.pool.slice(0, 10).map((g) => g.stats[v.stat.key]);
  const l10 = summarise(vals, v.line);
  const vsOpp = v.all.filter((g) => g.opp === opp).map((g) => g.stats[v.stat.key]);
  const p = v.pOver == null ? null : v.side === "over" ? v.pOver : 1 - v.pOver;
  const posName = POSITIONS.find((x) => x.key === v.pos)?.plural ?? "players";
  const [gf, ga] = m ? (home ? [m.lh, m.la] : [m.la, m.lh]) : [null, null];
  return (
    <NextCard opp={v.asTeam(opp)} home={home} when={shortDate(new Date(f.t * 1000).toISOString(), tz)}
      title={`${v.player?.short ?? "Player"} · ${v.stat.label}`}
      pick={<>
        <CardCell k={`${v.side === "over" ? "Over" : "Under"} ${formatLine(v.line)}`} v={p == null ? "-" : `${Math.round(p * 100)}%`} tone={p == null ? undefined : p >= 0.55 ? "text-pos" : p <= 0.45 ? "text-neg" : "text-ink"} />
        <CardCell k="Fair odds" v={p ? (1 / p).toFixed(2) : "-"} />
        <CardCell k="Last 10" v={`${v.side === "over" ? l10.hits : l10.n - l10.hits}/${l10.n}`} />
        <CardCell k="Avg" v={v.pool.length ? (v.pool.reduce((a, g) => a + g.stats[v.stat.key], 0) / v.pool.length).toFixed(2) : "-"} />
        <CardCell k={`v ${v.asTeam(opp).abbr}`} v={vsOpp.length ? (vsOpp.reduce((a, b) => a + b, 0) / vsOpp.length).toFixed(2) : "-"} sub={vsOpp.length ? `${vsOpp.length} gm` : "none"} />
        <CardCell k="Minutes" v={v.pool.length ? String(Math.round(v.pool.slice(0, 5).reduce((a, g) => a + g.min, 0) / Math.min(5, v.pool.length))) : "-"} sub="last 5" />
      </>}
      game={m ? <>
        <CardCell k="Model goals" v={`${gf!.toFixed(1)} - ${ga!.toFixed(1)}`} sub="for-against" />
        <CardCell k="Model corners" v={(m.ch + m.ca).toFixed(1)} sub="total" />
      </> : undefined}
      defTitle={`${v.asTeam(opp).abbr} v ${posName}`} rows={def} n={rows.length}
      note={`A game to ${posName} in this competition. The highlighted row is the stat on screen.`} />
  );
}

/** The model's numbers for the pick on screen, inside the pick card. */
function ModelStrip() {
  const v = useSv();
  const fmt = useSettings((st) => st.oddsFormat);
  if (!v.prop || v.pOver == null) return <p className="min-w-0 flex-1 self-center text-xs text-ink-3">No price: not expected to play.</p>;
  const pSide = v.side === "over" ? v.pOver : 1 - v.pOver;
  const mean = v.prop.mean;
  const diff = mean - v.line;
  const cells: ModelCell[] = [
    { k: "Projection", v: mean.toFixed(2) },
    { k: "Proj v line", v: signed(Math.round(diff * 100) / 100), tone: Math.abs(diff) < 0.005 ? "" : (diff > 0) === (v.side === "over") ? "text-pos" : "text-neg" },
    { k: `Fair · ${Math.round(pSide * 100)}%`, v: pSide > 0.001 ? formatOdds(1 / pSide, fmt) : "-", tone: chanceTone(pSide) },
    { k: "Minutes", v: `${Math.round(v.prop.expMin)}'` },
  ];
  return <ModelCells cells={cells} className="flex-1" />;
}

/** Everyone in his next match with a line on this stat (the model only prices players who get it: keepers for saves only). */
function SoccerSwitch() {
  const v = useSv();
  const fmt = useSettings((x) => x.oddsFormat);
  const f = v.next;
  const players = useMemo<SwitchPlayer[]>(() => {
    if (!f) return [];
    return propsFor(v.w, f).filter((p) => p.stat === v.stat.key && p.lines.length).map((p) => {
      // His main line: the one nearest even money.
      const main = p.lines.reduce((b, l) => (Math.abs(l.p - 0.5) < Math.abs(b.p - 0.5) ? l : b));
      const ch = v.side === "over" ? main.p : 1 - main.p;
      return {
        id: String(p.player), name: v.w.players.get(p.player)?.name ?? v.name(p.player), team: String(p.team), line: main.line, rank: p.mean,
        price: ch > 0.01 ? formatOdds(1 / ch, fmt) : undefined,
        href: `/soccer/player/${p.player}?stat=${v.stat.key}&line=${main.line}&f=${f.id}`,
        face: <Face w={v.w} id={p.player} size={40} team={p.team} />,
      };
    });
  }, [v.w, f, v.stat.key, v.side, fmt, v]);
  if (!f) return null;
  const teams = [f.h, f.a].map((id) => { const t = v.asTeam(id); return { key: String(id), label: t.abbr, logo: <><TeamLogo team={t} size={16} /><span>{t.abbr}</span></> }; });
  return <PlayerSwitch players={players} teams={teams} current={String(v.pid)} stat={v.stat.label} />;
}
