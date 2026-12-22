import { BookmarkButton } from "@/features/common/BookmarkButton";
import { nhlNote } from "@/data/nhl/notes";
import { useMemo, useState } from "react";
import { CardCell, NextCard, type DefRow } from "@/features/common/NextCard";
import { dvpTable } from "@/data/nhl/analysis";
import { modelFor } from "../common";
import { Link } from "react-router-dom";
import { BarChart3, BedDouble, Layers, MapPin, Swords, Timer, Trophy, LineChart, Minus, Plus, RotateCcw, Shield, SlidersHorizontal, Sigma, X } from "lucide-react";
import { Num, PANEL, Segmented } from "@/components/ui";
import { ModelCells, chanceTone, defAxisFrom, type ModelCell } from "@/features/common/ModelCells";
import { TeamLogo } from "@/components/media";
import { cn } from "@/lib/cn";
import { formatLine, shortDate, signed, tipOff } from "@/lib/format";
import { useSettings, useTimeZone } from "@/store/settings";
import { useChartPrefs, type ChartType } from "@/store/player";
import { formatOdds } from "@/lib/format";
import { BarChart, SideToggle } from "@/features/player/BarChart";
import { ChoiceButton, MinutesButton, OpponentButton, type OppTeam } from "@/features/player/FilterBar";
import { POSITIONS, RANGES, REST, applyFilter, rankWords, summarise, tierOf, type Game } from "@/data/nhl/analysis";
import { useNv as useSv } from "./view";
import { NhlBoxSheet } from "../BoxSheet";

const PLOT_H = 280;
const DASH = ["4 3", "1.5 2.5", "7 3 1.5 3", "2 5"];
const TEXT = { over: "text-pos", under: "text-neg", push: "text-ink-3" } as const;
const OVERLAYS = [
  { key: "toi", label: "Ice time" },
  { key: "sog", label: "Shots" },
  { key: "pm", label: "+/-" },
  { key: "hits", label: "Hits" },
] as const;
type OverlayKey = (typeof OVERLAYS)[number]["key"];

/** The page's main picture, the same as the NBA one: each game against a line you can drag, with filters. */
export function Hero({ onOpenFilters }: { onOpenFilters: () => void }) {
  const v = useSv();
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

  const oppTeams: OppTeam[] = useMemo(() => [...v.w.teams.keys()].filter((id) => id !== v.team && v.ctx.tableRank(id)).map((id) => {
    const t = v.asTeam(id);
    return { id: String(id), abbr: t.abbr, name: t.name, logo: <TeamLogo team={t} size={16} />, dvp: v.ctx.oppRank(id)?.rank, table: v.ctx.tableRank(id)?.rank };
  }), [v]);
  const usualToi = useMemo(() => { const xs = v.all.map((g) => g.toi).filter((x) => x > 0).sort((a, b) => a - b); return xs.length ? xs[Math.floor(xs.length / 2)] : 0; }, [v.all]);
  const avgToi = useMemo(() => { const xs = v.all.filter((g) => g.toi > 0); return xs.length ? xs.reduce((a, g) => a + g.toi, 0) / xs.length : 0; }, [v.all]);
  const quick: { on: boolean }[] = [filter.opps.length > 0, !!filter.band, !!filter.toi, filter.started != null, !!filter.location, filter.rest.length > 0, !!filter.result].map((on) => ({ on }));
  const chips: { key: string; label: string; clear: () => void }[] = [
    ...(filter.opp != null ? [{ key: "opp", label: `v ${v.asTeam(filter.opp).abbr}`, clear: () => v.patch({ opp: null }) }] : []),
    ...(filter.tiers.length ? [{ key: "tier", label: `${filter.tiers.map((t) => t[0].toUpperCase() + t.slice(1)).join(", ")} defences`, clear: () => v.patch({ tiers: [] }) }] : []),
    ...(filter.toiMin != null ? [{ key: "min", label: `${filter.toiMin}+ min`, clear: () => v.patch({ toiMin: null }) }] : []),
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
  const nextDef = v.next && v.nextOpp != null ? v.def(v.nextOpp) : null;
  const yes = !!stat.yes;
  const label = (s: "over" | "under") => (s === "over" ? (yes ? "Yes" : "Over") : yes ? "No" : "Under");
  const good = (x: number) => (side === "over" ? x > 0 : x < 0);
  const mins = games.reduce((a, g) => a + g.toi, 0);
  const per60 = mins ? (values.reduce((a, b) => a + b, 0) / mins) * 60 : 0;

  return (
    <div className="space-y-3">
      {/* Pick: side, line, price */}
      <section className={PANEL + " p-3.5"}>
        <div className="flex items-center justify-between gap-2">
          <SideSwitch />
          <PriceTag />
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-3">
          <div className="shrink-0">
            <div className="text-xs text-ink-3">{yes ? `${stat.label}: ${label(side).toLowerCase()}` : <>{label(side)} <Num>{formatLine(line)}</Num> {stat.short}</>}</div>
            <div className="flex items-baseline gap-2">
              <span className={cn("text-3xl", !sum.n || yes ? "text-ink" : rate >= 0.6 ? "text-pos" : rate <= 0.4 ? "text-neg" : "text-ink")}>
                <Num>{sum.n ? `${Math.round(rate * 100)}%` : "-"}</Num>
              </span>
              <span className="text-sm text-ink-2"><Num>{`${sideHits}/${sum.n}`}</Num></span>
            </div>
          </div>
          <ModelStrip />
          {!yes && <div className="ml-auto"><LineStepper /></div>}
        </div>
        <MatchupStrip />
      </section>

      {/* Chart */}
      <section className={PANEL}>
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
                <span className={cn("text-sm", !t.n ? "text-ink-3" : yes ? "text-ink" : t.rate >= 0.6 ? "text-pos" : t.rate <= 0.4 ? "text-neg" : "text-ink")}>
                  <Num>{t.n ? `${Math.round(t.rate * 100)}%` : "-"}</Num>
                </span>
                <span className="text-[9px] text-ink-3"><Num>{`${t.h}/${t.n}`}</Num></span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5 px-3.5 pt-2.5">
          <SideToggle side={side} onSide={v.setSide} yesNo={yes} />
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
            n={oppTeams.length}
            onChange={({ ids, band }) => v.patch({ opps: ids.map(Number), band, opp: null })}
          />
          {v.goalie ? (
            <ChoiceButton icon={<Shield size={15} />} label="Role" empty="Any" onClear={() => v.patch({ started: null })} groups={[{ options: [
              { key: "s", label: "Started", on: filter.started === true, toggle: () => v.patch({ started: filter.started === true ? null : true }) },
              { key: "r", label: "In relief", on: filter.started === false, toggle: () => v.patch({ started: filter.started === false ? null : false }) },
            ] }]} />
          ) : (
            <MinutesButton label="TOI" icon={<Timer size={15} />} value={filter.toi} onChange={(toi) => v.patch({ toi, toiMin: null })}
              maxMin={Math.max(26, ...v.all.map((g) => g.toi))} avg={avgToi} games={pool.map((g) => g.toi)} fmtMin={(m) => `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, "0")}`} />
          )}
          <ChoiceButton icon={<MapPin size={15} />} label="Venue" empty="Home or away" onClear={() => v.patch({ location: null })} groups={[{ options: [
            { key: "h", label: "Home", on: filter.location === "home", toggle: () => v.patch({ location: filter.location === "home" ? null : "home" }) },
            { key: "a", label: "Away", on: filter.location === "away", toggle: () => v.patch({ location: filter.location === "away" ? null : "away" }) },
          ] }]} />
          <ChoiceButton icon={<BedDouble size={15} />} label="Rest" empty="Any" onClear={() => v.patch({ rest: [] })} groups={[{ title: "Days off before", options: REST.map((r) => ({
            key: r.value, label: r.label, on: filter.rest.includes(r.value), toggle: () => v.patch({ rest: filter.rest.includes(r.value) ? filter.rest.filter((x) => x !== r.value) : [...filter.rest, r.value] }),
          })) }]} />
          <ChoiceButton icon={<Trophy size={15} />} label="Result" empty="Any" onClear={() => v.patch({ result: null })} groups={[{ options: [
            { key: "W", label: "Wins", on: filter.result === "W", toggle: () => v.patch({ result: filter.result === "W" ? null : "W" }) },
            { key: "L", label: "Losses", on: filter.result === "L", toggle: () => v.patch({ result: filter.result === "L" ? null : "L" }) },
          ] }]} />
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
                  key: String(g.game), value: val, date: new Date(g.t * 1000).toISOString(), opp: t, home: g.home, outline: g.opp === v.nextOpp,
                  flag: nhlNote(v.w, v.pid, g, v.all, usualToi, v.goalie),
                  title: `${shortDate(new Date(g.t * 1000).toISOString(), tz)} ${g.home ? "v" : "@"} ${t.name}: ${val} ${stat.short} in ${g.toi.toFixed(1)} min`,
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
              next={v.next && v.nextOpp != null ? { opp: v.asTeam(v.nextOpp), home: v.next.h === v.team, date: new Date(v.next.t * 1000).toISOString(), card: <NextGameCard />, defY: defOn ? v.def(v.nextOpp)?.y : undefined, defFrom: defOn && chronological.length ? v.def(chronological[chronological.length - 1].opp)?.y ?? 0.5 : undefined } : undefined}
              defAxis={defOn ? defAxisFrom(chronological.map((g) => v.def(g.opp))) : undefined}
              layers={overlayOn || defOn ? () => [
                ...(defOn ? [
                  <polyline
                    key="def"
                    fill="none"
                    style={{ stroke: "var(--def)" }}
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    points={chronological.map((g, i) => `${i + 0.5},${97 - (v.def(g.opp)?.y ?? 0.5) * 94}`).join(" ")}
                  />,
                ] : []),
                ...(overlayOn ? overlays.map((o) => {
                  const ov = chronological.map((g) => g.stats[o]);
                  const lo = Math.min(0, ...ov);
                  const top = Math.max(0.5, ...ov) * 1.1 - lo;
                  return (
                    <polyline
                      key={o}
                      fill="none"
                      style={{ stroke: "var(--text)" }}
                      strokeOpacity="0.75"
                      strokeWidth="1.5"
                      strokeDasharray={DASH[OVERLAYS.findIndex((x) => x.key === o)]}
                      vectorEffect="non-scaling-stroke"
                      points={ov.map((x, i) => `${i + 0.5},${100 - ((x - lo) / top) * 100}`).join(" ")}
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
                Def: what each opponent allows {posName} in {stat.label.toLowerCase()} this season. Bottom is the toughest defence, top the softest.
                {nextDef && v.nextOpp != null ? <> {v.asTeam(v.nextOpp).abbr} allows <Num className="text-ink-2">{nextDef.allowed.toFixed(2)}</Num> a game, <span className="text-ink-2">{rankWords(nextDef.rank, nextDef.n)}</span>.</> : null}
              </span>
            </p>
          )}
          {selected && <GameDetail g={selected} onClose={() => setSel(null)} />}
        </div>
        <div className="px-3.5 pb-3.5">
          <dl className="grid grid-cols-4 gap-px overflow-hidden rounded-md border border-line bg-line text-center">
            {yes ? (
              <>
                <Stat k="Rate" v={sum.n ? `${Math.round(sum.avg * 100)}%` : "-"} />
                <Stat k={stat.label + "s"} v={String(sum.hits)} />
                <Stat k="Started" v={String(games.filter((g) => g.stats.started).length)} />
                <Stat k="Streak" v={sum.streak ? (sum.streak.side === "over" ? `${sum.streak.count} in a row` : `${sum.streak.count} without`) : "-"} tone={!sum.streak ? "" : sum.streak.side === side ? "text-pos" : "text-neg"} />
              </>
            ) : (
              <>
                <Stat k="Average" v={sum.n ? sum.avg.toFixed(stat.key === "toi" || stat.key === "saves" ? 1 : 2) : "-"} />
                <Stat k={stat.key === "toi" ? "Shifts" : "Per 60"} v={!sum.n ? "-" : stat.key === "toi" ? (games.reduce((a, g) => a + g.shifts, 0) / games.length).toFixed(1) : per60.toFixed(2)} />
                <Stat k="Avg v line" v={sum.n ? signed(sum.avg - line, 2) : "-"} tone={!sum.n ? "" : good(sum.avg - line) ? "text-pos" : "text-neg"} />
                <Stat k="Streak" v={sum.streak ? `${sum.streak.count} ${sum.streak.side === "over" ? "over" : "under"}${sum.streak.count === 1 ? "" : "s"}` : "-"} tone={!sum.streak ? "" : sum.streak.side === side ? "text-pos" : "text-neg"} />
              </>
            )}
          </dl>
        </div>
      </section>
    </div>
  );
}

/** Over/under switch, shared with the rest of the app. */
function SideSwitch() {
  const v = useSv();
  return (
    <div role="radiogroup" aria-label="Side" className="inline-flex rounded-full border border-line-2 bg-card p-0.5">
      {(["over", "under"] as const).map((s) => (
        <button
          key={s}
          role="radio"
          aria-checked={v.side === s}
          onClick={() => v.setSide(s)}
          className={cn("h-8 rounded-full px-3.5 text-xs transition-colors duration-150", v.side === s ? (s === "over" ? "bg-pos text-bg" : "bg-neg text-bg") : "text-ink-3 hover:text-ink")}
        >
          {s === "over" ? (v.stat.yes ? "Yes" : "Over") : v.stat.yes ? "No" : "Under"}
        </button>
      ))}
    </div>
  );
}

/** The model's fair price for the side on screen, in his next match. */
function PriceTag() {
  const v = useSv();
  const fmt = useSettings((s) => s.oddsFormat);
  if (v.pOver == null) return <span className="text-right text-[11px] leading-tight text-ink-3">No price:<br />not expected to play</span>;
  const p = v.side === "over" ? v.pOver : 1 - v.pOver;
  const f = v.next;
  return (
    <div className="flex items-center gap-2">
    {f && p > 0.001 && (
      <BookmarkButton bet={{
        sport: "nhl", game: f.id, t: f.t, h: f.h, a: f.a, market: `prop:${v.pid}:${v.stat.key}`, marketTitle: `${v.stat.label} (player)`,
        outcome: `${v.side}@${v.line}`, label: `${v.player?.name ?? "Player"} ${v.side === "over" ? "over" : "under"} ${v.line} ${v.stat.short}`,
        price: Math.round((1 / p) * 100) / 100, book: "Fair", p, href: `/nhl/player/${v.pid}?stat=${v.stat.key}&line=${v.line}`,
      }} />
    )}
    <div className="text-right leading-tight">
      <div className={cn("text-base", v.side === "over" ? "text-pos" : "text-neg")}><Num>{p > 0.001 ? formatOdds(1 / p, fmt) : "-"}</Num></div>
      <div className="text-[10px] text-ink-3"><Num>{`fair · ${Math.round(p * 100)}%`}</Num></div>
    </div>
    </div>
  );
}

function LineStepper() {
  const v = useSv();
  const changed = v.line !== v.defaultLine;
  return (
    <div className="flex items-center gap-1" aria-label="Line">
      <button onClick={() => v.setLine(v.line - 1)} disabled={v.line <= 0.5} aria-label="Lower line" className="flex h-9 w-9 items-center justify-center rounded-[6px] border border-line-2 text-ink hover:border-accent disabled:opacity-30">
        <Minus size={14} />
      </button>
      <span className={cn("w-12 text-center text-lg", changed ? "text-accent" : "text-ink")}><Num>{formatLine(v.line)}</Num></span>
      <button onClick={() => v.setLine(v.line + 1)} disabled={v.line >= v.stat.max} aria-label="Raise line" className="flex h-9 w-9 items-center justify-center rounded-[6px] border border-line-2 text-ink hover:border-accent disabled:opacity-30">
        <Plus size={14} />
      </button>
      <button onClick={() => v.setLine(v.defaultLine)} disabled={!changed} aria-label="Back to the usual line" title="Back to the usual line" className="ml-0.5 flex h-9 w-8 items-center justify-center rounded-[6px] text-ink-3 hover:text-ink disabled:opacity-30">
        <RotateCcw size={14} />
      </button>
    </div>
  );
}

/** Next match, and how the opponent defends this stat against his position in that competition. */
function MatchupStrip() {
  const v = useSv();
  const tz = useTimeZone();
  const f = v.next;
  if (!f || v.nextOpp == null) return <p className="mt-3 rounded-lg bg-card-2 px-3 py-2.5 text-xs text-ink-3">No game for his team in the next week.</p>;
  const opp = v.asTeam(v.nextOpp);
  const d = v.def(v.nextOpp);
  const posName = POSITIONS.find((p) => p.key === v.pos)?.plural ?? "players";
  const tier = d ? tierOf(d.rank, d.n) : "middle";
  const helps = v.side === "over" ? tier === "soft" : tier === "tough";
  const hurts = v.side === "over" ? tier === "tough" : tier === "soft";
  const pick = v.stat.yes ? (v.side === "over" ? `a ${v.stat.label.toLowerCase()}` : `no ${v.stat.label.toLowerCase()}`) : `the ${v.side}`;
  const verdict = helps ? `Good spot for ${pick}` : hurts ? `Works against ${pick}` : "Neutral matchup";
  const vs = d ? Math.round(d.vsLeague * 100) : null;
  const home = f.h === v.team;
  return (
    <div className="mt-3 rounded-lg bg-card-2 px-3 py-2.5">
      <Link to={`/nhl/match/${f.id}?tab=players&stat=${v.stat.key}&line=${v.line}`} className="flex items-center gap-2 hover:text-accent">
        <TeamLogo team={opp} size={18} />
        <span className="min-w-0 flex-1 truncate text-sm text-ink">{home ? "v" : "@"} {opp.name}</span>
        <span className="shrink-0 text-[11px] text-ink-3">{tipOff(new Date(f.t * 1000).toISOString(), tz)}</span>
        {d && (
          <span className={cn("inline-flex h-6 shrink-0 items-center rounded-[5px] px-2 text-[10px] tracking-[0.08em]", tier === "tough" ? "bg-neg-soft text-neg" : tier === "soft" ? "bg-pos-soft text-pos" : "bg-card-3 text-ink-2")}>
            {tier.toUpperCase()}
          </span>
        )}
      </Link>
      <p className="mt-1.5 text-xs text-ink-2">
        {d ? <>{v.stat.yes ? <>Opposing goalies get a {v.stat.label.toLowerCase()} in <Num>{`${Math.round(d.allowed * 100)}%`}</Num> of their games</> : <>Allows <Num>{d.allowed.toFixed(2)}</Num> {v.stat.label.toLowerCase()} to {posName} a game</>}{vs ? <>, <span className={vs > 0 ? "text-pos" : "text-neg"}><Num>{`${Math.abs(vs)}%`}</Num> {vs > 0 ? "more" : "less"}</span> than average</> : null}. <span className="text-ink-3">{rankWords(d.rank, d.n)}.</span>{" "}</> : <span className="text-ink-3">No defensive split for this stat. </span>}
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
  const d = v.def(g.opp);
  const [box, setBox] = useState(false);
  return (
    <div className="anim-fade mt-3 rounded-md bg-card-2 px-3 py-2.5">
      {box && <NhlBoxSheet w={v.w} gameId={g.game} team={g.team} highlight={v.pid} onClose={() => setBox(false)} />}
      <div className="flex items-center gap-2">
        <TeamLogo team={v.asTeam(g.opp)} size={20} />
        <span className="min-w-0 truncate text-sm text-ink">{g.home ? "v" : "@"} {v.asTeam(g.opp).name} · {shortDate(new Date(g.t * 1000).toISOString(), tz)}</span>
        <span className={cn("shrink-0 rounded-[4px] px-1.5 text-[10px] leading-5", g.result === "W" ? "bg-pos-soft text-pos" : g.result === "L" ? "bg-neg-soft text-neg" : "bg-yellow-soft text-yellow")}>{g.result} <Num>{`${g.gf}-${g.ga}`}</Num>{g.ot ? (g.ot === 2 ? " SO" : " OT") : ""}</span>
        <button onClick={() => setBox(true)} className="ml-auto h-7 shrink-0 rounded-[6px] border border-line-2 px-2 text-[11px] text-ink hover:border-accent">Box score</button>
        <button onClick={onClose} aria-label="Close" className="text-ink-3 hover:text-ink"><X size={14} /></button>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-y-1.5 text-xs sm:grid-cols-8">
        <Cell k={v.stat.short} val={v.stat.yes ? (value ? "Yes" : "No") : formatLine(value)} tone={TEXT[sd]} />
        <Cell k="TOI" val={g.toi.toFixed(1)} />
        {v.goalie ? (
          <>
            <Cell k="Shots" val={String(g.stats.sa)} />
            <Cell k="Saves" val={String(g.stats.saves)} />
            <Cell k="GA" val={String(g.stats.ga)} />
            <Cell k="Started" val={g.stats.started ? "Yes" : "No"} />
          </>
        ) : (
          <>
            <Cell k="G-A" val={`${g.goals}-${g.assists}`} />
            <Cell k="SOG" val={String(g.sog)} />
            <Cell k="+/-" val={signed(g.pm, 0)} />
            <Cell k={v.pos === "C" ? "FO" : "Hits"} val={v.pos === "C" ? `${g.fow}-${g.fol}` : String(g.hits)} />
          </>
        )}
        <Cell k="Opp rank" val={d ? `${d.rank}/${d.n}` : "-"} />
        <Cell k="Rest" val={g.rest == null ? "-" : g.rest === 0 ? "B2B" : `${g.rest}d`} />
      </div>
    </div>
  );
}

function Stat({ k, v, tone }: { k: string; v: string; tone?: string }) {
  return (
    <div className="bg-card px-1 py-2">
      <dt className="text-[10px] text-ink-3">{k}</dt>
      <dd className={cn("mt-0.5 text-sm", tone || "text-ink")}><Num>{v}</Num></dd>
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
  const hi = Math.ceil(Math.max(v.line, ...values));
  const buckets = Array.from({ length: hi + 1 }, (_, k) => ({ k, n: values.filter((x) => Math.floor(x) === k).length }));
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

/** The coming game: the pick, the model's goals and how the opponent defends every stat against his position. */
function NextGameCard() {
  const v = useSv();
  const tz = useTimeZone();
  const f = v.next!;
  const opp = v.nextOpp!;
  const home = f.h === v.team;
  const rows = useMemo(() => { try { return dvpTable(v.w, v.pos); } catch { return []; } }, [v.w, v.pos]);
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
        <CardCell k="TOI" v={v.pool.length ? (v.pool.slice(0, 5).reduce((a, g) => a + g.toi, 0) / Math.min(5, v.pool.length)).toFixed(1) : "-"} sub="last 5" />
      </>}
      game={m ? <>
        <CardCell k="Model goals" v={`${gf!.toFixed(1)} - ${ga!.toFixed(1)}`} sub="for-against" />
        <CardCell k="Model total" v={(m.lh + m.la).toFixed(1)} sub="regulation" />
      </> : undefined}
      defTitle={`${v.asTeam(opp).abbr} v ${posName}`} rows={def} n={rows.length}
      note={`A game to ${posName} this season. The highlighted row is the stat on screen.`} />
  );
}

/** The model's numbers for the pick on screen, inside the pick card. */
function ModelStrip() {
  const v = useSv();
  if (!v.prop || v.pOver == null) return null;
  const yes = !!v.stat.yes;
  const pSide = v.side === "over" ? v.pOver : 1 - v.pOver;
  const mean = v.prop.mean;
  const diff = mean - v.line;
  const cells: ModelCell[] = [
    { k: "Projection", v: yes ? `${Math.round(mean * 100)}%` : mean.toFixed(mean >= 10 ? 1 : 2) },
    ...(yes ? [] : [{ k: "Proj v line", v: signed(Math.round(diff * 100) / 100), tone: Math.abs(diff) < 0.005 ? "" : (diff > 0) === (v.side === "over") ? "text-pos" : "text-neg" }]),
    { k: "Chance", v: `${Math.round(pSide * 100)}%`, tone: chanceTone(pSide) },
    ...[v.goalie ? null : { k: "Ice time", v: `${v.prop.expToi.toFixed(1)} min` }].filter((c): c is ModelCell => !!c),
  ];
  return <ModelCells cells={cells} className="order-last w-full sm:order-none sm:w-auto sm:max-w-md sm:flex-1" />;
}
