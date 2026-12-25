import { leagueTeams, r30 } from "@/components/ui";
import type { ReactNode } from "react";
import { useMemo, useRef, useState } from "react";
import { ChevronDown, BarChart3, BedDouble, CloudSun, MapPin, Swords, Timer, Trophy, Bookmark, BookmarkCheck, Layers, LineChart, Minus, Plus, RotateCcw, Shield, SlidersHorizontal, Sigma, X } from "lucide-react";
import { GradeBadge, Num, PANEL, Segmented } from "@/components/ui";
import { useAdapter, useAsync } from "@/data/hooks";
import { ordinal } from "@/lib/format";
import { TeamLogo } from "@/components/media";
import { Sheet } from "@/components/Sheet";
import { cn } from "@/lib/cn";
import { SKY_FILTERS, skyKinds } from "@/lib/weather";
import { formatLine, shortDate, signed } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import { useChartPrefs, type ChartType, type Overlay } from "@/store/player";
import { foulText, foulTrouble, sportUi } from "@/data/sportUi";
import { getInjuryWeeks, nflVenues } from "@/data/adapters/nfl/snapshot";
import { getReportHistory, type ReportHistory } from "@/data/adapters/nba/injuries";
import { useFavourites, pickKey } from "@/store/favourites";
import { useUi } from "@/store/ui";
import { RANGES, activeChips, applyFilter, summarise, type GameRecord, type RestKey } from "@/stats/engine";
import type { MarketDef } from "@/data/types";
import { BarChart, SideToggle, STEP_PX } from "./BarChart";
import { gradeProp } from "@/stats/grade";
import { GradeWhy } from "@/components/GradeWhy";
import { useView } from "./view";
import { PlayerGameSheet } from "./GameSheet";
import { NextGameCard } from "./NextGameCard";
import { ChoiceButton, MinutesButton, OpponentButton, type OppTeam } from "./FilterBar";

const PLOT_H = 280;
const DASH = ["", "4 3", "1.5 2.5", "7 3 1.5 3", "2 5"];
const TEXT = { over: "text-pos", under: "text-neg", push: "text-ink-3" } as const;
const FILL = { over: "bg-pos", under: "bg-neg", push: "bg-ink-3" } as const;

/**
 * The page's main picture: each game in the filtered set against a line you can drag.
 * Hit rates, fair odds and every chip are recomputed from the filtered games as the line moves.
 */
export function HeroChart({ onOpenFilters, aside }: { onOpenFilters: () => void; aside?: ReactNode }) {
  const v = useView();
  const tz = useTimeZone();
  const prefs = useChartPrefs();
  const ui = sportUi(v.sport);
  const OVERLAYS = ui.overlays;
  const { market, line, games, pool, filter, side } = v;
  const yes = market.kind === "yesno";
  const values = games.map((g) => market.value(g.stats));
  const sum = summarise(values, line);
  const sideHits = side === "over" ? sum.hits : sum.n - sum.hits - sum.pushes;
  const rate = sum.n ? sideHits / sum.n : 0;
  const chips = activeChips(filter, {
    team: (id) => v.teams[id]?.abbr ?? id,
    venue: (id) => nflVenues[id] ?? `${v.teams[id]?.abbr ?? id} ${ui.venue}`,
    minUnit: ui.min.unit,
    player: (id) => v.players[id]?.name.split(" ").slice(-1)[0] ?? id,
    stat: (k) => v.statLabel(k),
  });
  // One-tap filters for where, when and how rested; the sheet has the rest.
  const tonight = v.data.game.homeId;
  // Active filters the buttons don't already show.
  const listed = chips.filter((c) => !["loc", "tip", "opps", "band", "mins", "rest", "result", "margin", "role", "sky"].includes(c.key) && !(c.key === "venue" && filter.venue === tonight));
  const tonightOpp = v.data.game.homeId === v.data.player.teamId ? v.data.game.awayId : v.data.game.homeId;
  const oppTeams: OppTeam[] = Object.values(v.teams).filter((t) => t.id !== v.data.player.teamId).map((t) => ({ id: t.id, abbr: t.abbr, name: t.name, logo: <TeamLogo team={t} size={16} />, dvp: v.oppRank(t.id) }));
  // NFL: snaps played as well as snap share.
  const snapCount = (() => {
    const xs = v.data.games.map((g) => g.stats.snaps ?? 0).filter((x) => x > 0);
    const cur = v.data.games.filter((g) => g.season === "current").map((g) => g.stats.snaps ?? 0).filter((x) => x > 0);
    const ys = cur.length ? cur : xs;
    return { label: "Snaps", games: pool.map((g) => g.stats.snaps ?? 0), avg: ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0, max: Math.max(1, ...xs) };
  })();
  const avgMin = (() => { const xs = v.data.games.filter((g) => g.season === "current" && g.minutes > 0); const ys = xs.length ? xs : v.data.games; return ys.length ? ys.reduce((a, g) => a + g.minutes, 0) / ys.length : 0; })();
  const [savingPreset, setSavingPreset] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [options, setOptions] = useState(false);
  const label = (s: "over" | "under") => (s === "over" ? (yes ? "Yes" : "Over") : yes ? "No" : "Under");
  const good = (x: number) => (side === "over" ? x > 0 : x < 0);
  const streak = sum.streak && sum.streak.count > 0
    ? `${sum.streak.count} ${sum.streak.side === "push" ? (sum.streak.count === 1 ? "push" : "pushes") : label(sum.streak.side).toLowerCase() + (sum.streak.count === 1 ? "" : "s")}`
    : "-";

  // Hit rate for every range under the other filters, at this line and side. Tap to switch.
  const tiles = useMemo(() => RANGES.map((r) => {
    const vals = applyFilter(v.data.games, { ...filter, range: r.value }, v).games.map((g) => market.value(g.stats));
    const s = summarise(vals, line);
    const h = side === "over" ? s.hits : s.n - s.hits - s.pushes;
    return { ...r, n: s.n, h, rate: s.n ? h / s.n : 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [v.data.games, filter, market, line, side, v.oppRank]);

  const chronological = useMemo(() => games.slice().reverse(), [games]);
  // The league's injury reports through the season (NBA only), to name what cut a night short.
  const hist = useAsync(() => (v.sport === "nba" ? getReportHistory() : Promise.resolve(null)), [v.sport]);
  // NFL: his weekly injury report entries this season, to say whether a snap drop was an injury.
  const nflInj = useAsync(() => (v.sport === "nfl" ? getInjuryWeeks(v.data.player.id) : Promise.resolve(null)), [v.sport, v.data.player.id]);
  // His usual minutes over the timeframe, to spot a night cut short.
  const usualMin = useMemo(() => {
    const m = v.pool.map((g) => g.minutes).filter((x) => x > 0).sort((a, b) => a - b);
    return m.length ? m[Math.floor(m.length / 2)] : 0;
  }, [v.pool]);
  // Games just after a long absence: the first back, and the next two while his minutes stay down.
  const returns = useMemo(() => backFrom(v.data.games, v.sport, v.data.player.id, hist.data), [v.data.games, v.sport, v.data.player.id, hist.data]);
  const selected = sel !== null && sel < chronological.length ? chronological[sel] : null;

  const overlays = prefs.overlays.filter((o) => OVERLAYS.some((x) => x.key === o));
  const overlayOn = prefs.type !== "dist" && overlays.length > 0;

  // Defence line: what each opponent allows this stat to his position group, scaled to his own
  // season average so it sits on the bars' scale. Above his average = a softer defence than usual.
  const adapter = useAdapter();
  const pos0 = v.data.player.position;
  const group = v.sport === "nfl" ? pos0 : ["G", "F", "C"].includes(pos0[0]) ? pos0[0] : "G";
  // The market's own "allowed" numbers when the sport has them (rebounds allowed, 3PA allowed...), else the DvP table.
  const table = useAsync(() => (prefs.def && !yes && adapter.getMatchupTable ? adapter.getMatchupTable(pos0, market.id, v.data.player.id) : Promise.resolve(null)), [prefs.def, yes, pos0, market.id, v.data.player.id, adapter.sport]);
  const [defPick, setDefPick] = useState<string | null>(null);
  const metric = table.data?.find((m) => m.key === defPick) ?? table.data?.[0] ?? null;
  const dvp = useAsync(() => (prefs.def && !yes && !adapter.getMatchupTable ? adapter.getDvpTable("pos", group, "szn") : Promise.resolve(null)), [prefs.def, yes, group, adapter.sport]);
  const def = useMemo(() => {
    let rows: { id: string; allowed: number }[];
    let up = true;
    if (metric) {
      rows = Object.entries(metric.values).map(([id, x]) => ({ id, allowed: x }));
      up = metric.up;
    } else {
      if (!dvp.data?.length) return null;
      rows = dvp.data.map((r) => {
        const x = market.value(Object.fromEntries(Object.entries(r.stats).map(([k, s]) => [k, s.allowed])));
        return { id: r.teamId, allowed: Number.isFinite(x) ? x : 0 };
      });
    }
    if (!rows.length) return null;
    // Height on the chart: the toughest spot for the over sits at the bottom, the softest at the top,
    // everyone else in between by the actual number. Rank 1 is the toughest.
    const lo = Math.min(...rows.map((r) => r.allowed));
    const hi = Math.max(...rows.map((r) => r.allowed));
    const soft = (x: number) => (hi > lo ? (up ? (x - lo) / (hi - lo) : (hi - x) / (hi - lo)) : 0.5);
    const asc = rows.slice().sort((a, b) => soft(a.allowed) - soft(b.allowed)).map((r) => r.id);
    const byTeam = new Map(rows.map((r) => [r.id, { allowed: r.allowed, rank: asc.indexOf(r.id) + 1, y: soft(r.allowed) }]));
    // The blue scale on the right: toughest at the bottom, softest at the top.
    const f = (x: number) => (metric?.fmt === "pct" ? `${x.toFixed(0)}%` : Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(1));
    const [bot, top] = up ? [lo, hi] : [hi, lo];
    const axis: [string, string, string] = [f(bot), f((lo + hi) / 2), f(top)];
    return { byTeam, axis };
  }, [dvp.data, market, metric]);
  const defOn = prefs.def && !yes && prefs.type !== "dist" && !!def;
  const groupName = adapter.positionNames[group] ?? ({ G: "guards", F: "forwards", C: "centres" } as Record<string, string>)[group] ?? `${group}s`;
  const tonightDef = def?.byTeam.get(v.data.opponent.id);

  return (
    <div className="space-y-3">
      {/* Pick: line, price, the model's numbers and the matchup. Side and hit rate live on the chart. */}
      <section className={PANEL + " p-3"}>
        <div className="flex items-stretch gap-2">
          <div className="min-w-0 flex-1">{aside}</div>
          <SaveButton />
        </div>
        <MatchupStrip />
      </section>

      {/* Chart */}
      <section className={PANEL}>
        {/* Hit rate for the games on the chart, at this line and side. */}
        <div className="flex h-11 items-center gap-2 overflow-hidden px-3.5 pt-3">
          <span className={cn("shrink-0 text-2xl leading-none", !sum.n ? "text-ink" : rate >= 0.6 ? "text-pos" : rate <= 0.4 ? "text-neg" : "text-ink")}>
            <Num>{sum.n ? `${Math.round(rate * 100)}%` : "-"}</Num>
          </span>
          <span className="shrink-0 whitespace-nowrap text-sm text-ink-2"><Num>{`${sideHits}/${sum.n}`}</Num>{sum.pushes ? <span className="text-ink-3"> · {sum.pushes} push</span> : null}</span>
          <span className="min-w-0 truncate text-xs text-ink-3">
            {yes ? `${market.short}: ${label(side).toLowerCase()}` : <>{label(side).toLowerCase()} <span className="hidden min-[420px]:inline"><Num>{formatLine(line)}</Num> </span>{market.short}</>}
          </span>
          {!yes && <div className="ml-auto shrink-0"><LineStepper /></div>}
        </div>
        {/* Hit rate by range, at this line and side. Tap a range to chart it. */}
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3.5 pt-3" role="tablist" aria-label="Range">
          {tiles.map((t) => {
            const on = filter.range === t.value;
            return (
              <button
                key={t.value}
                role="tab"
                aria-selected={on}
                onClick={() => v.patch({ range: t.value, from: undefined, to: undefined })}
                className={cn(
                  "flex min-w-[54px] shrink-0 flex-col items-start rounded-[6px] border px-2 py-1 text-left transition-colors",
                  on ? "border-accent bg-accent-soft" : "border-line-2 hover:border-ink-3",
                )}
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
          <SideToggle side={side} onSide={v.setSide} yesNo={yes} />
          <button
            onClick={onOpenFilters}
            className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-line-2 px-2.5 text-xs text-ink hover:border-accent"
          >
            <SlidersHorizontal size={14} /> Filters{chips.length ? <span className="text-accent">{chips.length}</span> : null}
          </button>
          <span className="hidden text-xs whitespace-nowrap text-ink-3 sm:inline"><Num>{`${games.length}/${pool.length}`}</Num></span>
          <div className="ml-auto flex items-center gap-1.5">
            {!yes && prefs.type !== "dist" && (
              <button
                onClick={() => prefs.set({ def: !prefs.def })}
                aria-pressed={prefs.def}
                aria-label="Show opponents' defence on the chart"
                className={cn("inline-flex h-8 items-center gap-1 rounded-[6px] border px-2 text-xs transition-colors", prefs.def ? "border-def bg-def-soft text-def" : "border-line-2 text-ink-2 hover:text-ink")}
              >
                <Shield size={13} /> {!(prefs.def && (table.data?.length ?? 0) > 1) && <span className="hidden max-w-40 truncate min-[400px]:inline">{prefs.def && metric ? metric.label : `${market.short.replace(/^(Q1|1H) /, "")} allowed`}</span>}
              </button>
            )}
            {!yes && prefs.type !== "dist" && prefs.def && (table.data?.length ?? 0) > 1 && (
              <label className="relative inline-flex h-8 items-center rounded-[6px] border border-def/60 text-xs text-def">
                <span className="sr-only">Defence line stat</span>
                <select value={metric?.key ?? ""} onChange={(e) => setDefPick(e.target.value)} className="h-full w-7 cursor-pointer appearance-none bg-transparent pl-1 text-transparent outline-none sm:w-auto sm:max-w-44 sm:pr-6 sm:pl-2 sm:text-def">
                  {table.data!.map((m) => <option key={m.key} value={m.key} className="bg-card text-ink">{m.label}{m.scope === "team" ? " (team)" : m.scope === "pos" ? ` (${groupName})` : ""}</option>)}
                </select>
                <ChevronDown size={13} className="pointer-events-none absolute right-1.5" />
              </label>
            )}
            <button
              onClick={() => setOptions(!options)}
              aria-expanded={options}
              aria-label="Chart options"
              className={cn("inline-flex h-8 w-8 items-center justify-center rounded-[6px] border transition-colors", options || overlayOn ? "border-accent text-accent" : "border-line-2 text-ink-2 hover:text-ink")}
            >
              <Layers size={14} />
            </button>
            <Segmented
              size="sm"
              value={prefs.type}
              onChange={(t: ChartType) => prefs.set({ type: t })}
              options={[
                { value: "bar", label: <span aria-label="Bar chart"><BarChart3 size={13} /></span> },
                { value: "line", label: <span aria-label="Line chart"><LineChart size={13} /></span> },
                { value: "dist", label: <span aria-label="Distribution"><Sigma size={13} /></span> },
              ]}
            />
          </div>
        </div>

        {/* Filters: each button shows what it's set to and opens its own panel. */}
        <div className="no-scrollbar mt-2.5 flex gap-1.5 overflow-x-auto px-3.5 pb-0.5" role="group" aria-label="Filters">
          <OpponentButton
            icon={<Swords size={15} />}
            teams={oppTeams}
            ids={filter.opps}
            band={filter.band}
            next={tonightOpp}
            hasTable={false}
            onChange={({ ids, band }) => v.patch({ opps: ids, band, opp: null, tiers: [] })}
          />
          <MinutesButton label={ui.min.short === "Min" ? "Mins" : ui.min.short} icon={<Timer size={15} />} value={filter.mins} onChange={(mins) => v.patch({ mins, minutes: null })}
            maxMin={ui.min.max} avg={avgMin} games={pool.map((g) => g.minutes)}
            {...(v.sport === "nfl" ? { minLabel: "Snap %", count: snapCount } : {})} />
          <ChoiceButton icon={<MapPin size={15} />} label="Venue" empty="Anywhere" onClear={() => v.patch({ location: null, venue: null, tip: null })} groups={[
            { title: "Where", options: [
              { key: "h", label: "Home", on: filter.location === "home", toggle: () => v.patch({ location: filter.location === "home" ? null : "home" }) },
              { key: "a", label: "Away", on: filter.location === "away", toggle: () => v.patch({ location: filter.location === "away" ? null : "away" }) },
              { key: "arena", label: `At ${v.teams[tonight]?.abbr ?? ""}`, on: filter.venue === tonight, toggle: () => v.patch({ venue: filter.venue === tonight ? null : tonight }) },
            ] },
            { title: ui.start, options: [
              { key: "d", label: "Day", on: filter.tip === "day", toggle: () => v.patch({ tip: filter.tip === "day" ? null : "day" }) },
              { key: "n", label: ui.night, on: filter.tip === "night", toggle: () => v.patch({ tip: filter.tip === "night" ? null : "night" }) },
            ] },
          ]} />
          {v.sport === "nfl" && (
            <ChoiceButton icon={<CloudSun size={15} />} label="Weather" empty="Any" onClear={() => v.patch({ sky: [] })} groups={[{ title: "On the day", options: SKY_FILTERS.map((o) => {
              const sky = filter.sky ?? [];
              const n = v.data.games.filter((g) => skyKinds(g.weather).includes(o.key)).length;
              return { key: o.key, label: `${o.label} · ${n}`, on: sky.includes(o.key), toggle: () => v.patch({ sky: sky.includes(o.key) ? sky.filter((x) => x !== o.key) : [...sky, o.key] }) };
            }) }]} />
          )}
          <ChoiceButton icon={<BedDouble size={15} />} label="Rest" empty="Any" onClear={() => v.patch({ rest: [] })} groups={[{ title: v.sport === "nfl" ? "Week" : "Days off before", options: (ui.rest.map((r) => [r.key, r.label]) as [RestKey, string][]).map(([k, l]) => ({
            key: k, label: l, on: filter.rest.includes(k), toggle: () => v.patch({ rest: filter.rest.includes(k) ? filter.rest.filter((x) => x !== k) : [...filter.rest, k] }),
          })) }]} />
          <ChoiceButton icon={<Trophy size={15} />} label="Game" empty="Any" onClear={() => v.patch({ result: null, margin: null, role: null })} groups={[
            { title: "Result", options: (["W", "L"] as const).map((k) => ({ key: k, label: k === "W" ? "Wins" : "Losses", on: filter.result === k, toggle: () => v.patch({ result: filter.result === k ? null : k }) })) },
            { title: "Margin", options: (["close", "blowout"] as const).map((k) => ({ key: k, label: k === "close" ? "Within 10" : "Blowouts 15+", on: filter.margin === k, toggle: () => v.patch({ margin: filter.margin === k ? null : k }) })) },
            { title: "Role", options: (["starter", "bench"] as const).map((k) => ({ key: k, label: k === "starter" ? "Started" : "Bench", on: filter.role === k, toggle: () => v.patch({ role: filter.role === k ? null : k }) })) },
          ]} />
        </div>

        {listed.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5 px-3.5">
            {listed.map((c) => (
              <button key={c.key} onClick={() => v.patch(c.clear)} className="inline-flex h-7 items-center gap-1 rounded-[6px] bg-accent-soft px-2 text-xs text-accent">
                {c.label} <X size={12} />
              </button>
            ))}
            <button onClick={v.reset} className="h-7 px-1.5 text-xs text-ink-3 underline-offset-2 hover:text-ink hover:underline">Reset all</button>
          </div>
        )}

        {options && (
          <div className="anim-fade mx-3.5 mt-2.5 space-y-2 rounded-lg bg-card-2 p-2.5">
            {prefs.type !== "dist" && (
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                <span className="w-14 shrink-0 text-[11px] text-ink-3">Overlay</span>
                {OVERLAYS.map((o, i) => {
                  const on = overlays.includes(o.key);
                  return (
                    <button
                      key={o.key}
                      onClick={() => prefs.toggleOverlay(o.key)}
                      aria-pressed={on}
                      className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[6px] border px-2 text-[11px] transition-colors", on ? "border-line-2 bg-card-3 text-ink" : "border-line text-ink-3 hover:text-ink-2")}
                    >
                      <svg width="14" height="4" aria-hidden><line x1="0" y1="2" x2="14" y2="2" stroke="currentColor" strokeWidth="1.5" strokeDasharray={DASH[i]} /></svg>
                      {o.label}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              <span className="w-14 shrink-0 text-[11px] text-ink-3">Views</span>
              <button onClick={() => setSavingPreset(true)} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[6px] border border-dashed border-line-2 px-2 text-[11px] text-ink-2 hover:text-ink">
                <Bookmark size={12} /> Save
              </button>
              {prefs.presets.map((p) => (
                <span key={p.name} className="inline-flex h-7 shrink-0 items-center rounded-[6px] border border-line">
                  <button onClick={() => { v.patch({ range: p.range }); prefs.set({ type: p.type, overlays: p.overlays }); }} className="h-full px-2 text-[11px] text-ink-2 hover:text-ink">
                    {p.name}
                  </button>
                  <button onClick={() => prefs.deletePreset(p.name)} aria-label={`Delete preset ${p.name}`} className="flex h-full w-6 items-center justify-center border-l border-line text-ink-3 hover:text-ink">
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="px-3.5 pt-3 pb-3.5">
          {games.length === 0 ? (
            <div className="flex h-[220px] flex-col items-center justify-center rounded-md border border-dashed border-line-2 text-center">
              <p className="text-sm text-ink">No games match these filters</p>
              <button onClick={v.reset} className="mt-3 h-8 rounded-[6px] border border-line-2 px-3 text-xs text-ink hover:border-accent">Reset filters</button>
            </div>
          ) : prefs.type === "dist" ? (
            <Distribution values={values} />
          ) : (
            <BarChart
              pick={side}
              bars={chronological.map((g) => {
                const val = market.value(g.stats);
                return {
                  key: g.id, value: val, date: g.date, opp: v.teams[g.opp], home: g.home, outline: g.opp === v.data.opponent.id, ...ghostFor(market, g, adapter.markets), flag: v.sport !== "nfl" ? gameNote(g, usualMin, v.sport, injuryAround(hist.data, v.data.player.id, g.date), returns.get(g.id)) : snapNote(g, usualMin, nflInj.data, v.data.games[0]?.id === g.id),
                  title: `${shortDate(g.date, tz)} ${g.home ? "v" : "@"} ${v.teams[g.opp]?.abbr ?? ""}: ${val} ${market.short} in ${g.minutes}${ui.min.unit}${ui.min.unit === "%" ? " of snaps" : ""}${market.id === "rec" ? ` on ${g.stats.tgt ?? 0} targets` : market.id === "cmp" ? ` on ${g.stats.att ?? 0} attempts` : market.id === "dsk" ? `: ${g.stats.dsk ?? 0} sacks, ${g.stats.qbh ?? 0} QB hits` : ""}${v.sport !== "nfl" && g.stats.pf != null ? `. Fouls: ${foulText(g.stats)}${(g.stats.pf ?? 0) >= 5 ? ", foul trouble" : ""}` : ""}`,
                };
              })}
              line={line}
              onLine={yes ? undefined : v.setLine}
              maxLine={market.max}
              type={prefs.type}
              height={PLOT_H}
              avg={yes ? undefined : sum.avg}
              selected={sel}
              onSelect={setSel}
              next={Date.parse(v.data.game.startsAt) > Date.now() - 4 * 3600e3 ? { opp: v.data.opponent, home: v.data.game.homeId === v.data.team.id, date: v.data.game.startsAt, card: <NextGameCard />, defY: defOn ? tonightDef?.y : undefined, defFrom: defOn && chronological.length ? def?.byTeam.get(chronological[chronological.length - 1].opp)?.y ?? 0.5 : undefined } : undefined}
              defAxis={defOn ? def?.axis : undefined}
              layers={overlayOn || defOn ? () => [...(defOn && def ? [
                <polyline
                  key="def"
                  fill="none"
                  style={{ stroke: "var(--def)" }}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  points={chronological.map((g, i) => `${i + 0.5},${97 - (def.byTeam.get(g.opp)?.y ?? 0.5) * 94}`).join(" ")}
                />,
              ] : []), ...(overlayOn ? overlays.map((o) => {
                const ov = chronological.map((g) => overlayValue(o, g, v.oppRank));
                const top = o === "dvp" ? 30 : Math.max(1, ...ov) * 1.1;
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
              }) : [])] : undefined}
            />
          )}
          {defOn && def && games.length > 0 && (
            <p className="mt-2 flex items-start gap-2 text-[11px] leading-snug text-ink-3">
              <span aria-hidden className="mt-1.5 h-0.5 w-4 shrink-0 rounded-full bg-def" />
              <span>
                {metric ? <>Def: each opponent's <span className="text-ink-2">{metric.label.toLowerCase()}</span>{metric.scope === "pos" ? ` (${groupName})` : metric.scope === "team" ? " (whole team)" : ""}, this season. Bottom is the toughest spot for the over, top the softest.</>
                  : <>Def: what each opponent allows {groupName} in {market.short}. Bottom is the toughest defence, top the softest.</>}
                {tonightDef ? <> {v.data.opponent.abbr}: <Num className="text-ink-2">{metric?.fmt === "pct" ? `${tonightDef.allowed.toFixed(1)}%` : tonightDef.allowed.toFixed(1)}</Num>, <span className="text-ink-2">{rankWords(tonightDef.rank, def.byTeam.size)}</span>.</> : null}
              </span>
            </p>
          )}
          {selected && <PlayerGameSheet g={selected} onClose={() => setSel(null)} />}
        </div>
        <div className="px-3.5 pb-3.5">
  <dl className="mt-2 grid grid-cols-4 gap-px overflow-hidden rounded-md border border-line bg-line text-center">
          <Stat k="Average" v={sum.n ? sum.avg.toFixed(1) : "-"} />
          <Stat k="Median" v={sum.n ? formatLine(sum.median) : "-"} />
          <Stat k="Avg v line" v={sum.n && !yes ? signed(sum.diff) : "-"} tone={!sum.n || yes || !sum.diff ? "" : good(sum.diff) ? "text-pos" : "text-neg"} />
          <Stat k="Streak" v={streak} tone={sum.streak?.side === "push" || !sum.streak ? "" : sum.streak.side === side ? "text-pos" : "text-neg"} />
        </dl>
        </div>
        <PresetSheet open={savingPreset} onClose={() => setSavingPreset(false)} />
      </section>

    </div>
  );
}

/** Rank 1 allows the least: "3rd toughest of 30", or from the other end "2nd softest of 30". */
const rankWords = (rank: number, n: number) => (rank <= n / 2 ? `${ordinal(rank)} toughest of ${n}` : `${ordinal(n + 1 - rank)} softest of ${n}`);

/**
 * How the opponent defends this stat against his position: amount allowed, league rank and
 * whether that helps the side on screen. Rank 1 allows the least (toughest), 30 the most (softest).
 */
/** How he plays, in a line or two: his role and the parts of his game this market depends on. */
function playStyle(v: ReturnType<typeof useView>, season: GameRecord[]): string[] {
  if (!season.length) return [];
  const m = (k: string) => season.reduce((a, g) => a + (g.stats[k] ?? 0), 0) / season.length;
  const has = (k: string) => season.some((g) => g.stats[k] != null);
  const f1 = (x: number) => x.toFixed(1);
  const out: string[] = [];
  const stat = v.market.primaryStat;
  if (v.sport === "nfl") {
    out.push(`Plays ${Math.round(m("min"))}% of snaps.`);
    if (has("tgt") && ["rec", "recyd", "rectd", "td", "yds"].includes(stat)) out.push(`${f1(m("tgt"))} targets a game${has("tshare") ? `, ${Math.round(m("tshare"))}% of the team's` : ""}.`);
    if (has("car") && ["ryd", "car", "rtd", "td", "yds"].includes(stat)) out.push(`${f1(m("car"))} carries a game.`);
    if (has("att") && ["pyd", "cmp", "att", "ptd", "int"].includes(stat)) out.push(`${f1(m("att"))} pass attempts a game, ${Math.round((m("cmp") / Math.max(1, m("att"))) * 100)}% completed.`);
    return out;
  }
  const mins = season.reduce((a, g) => a + g.minutes, 0) / season.length;
  const starts = season.filter((g) => g.starter).length;
  out.push(`${starts >= season.length * 0.6 ? "Starter" : starts > 0 ? "Splits starting and bench" : "Comes off the bench"}, ${f1(mins)} min a game${has("usg") && m("usg") > 0 ? `, ${Math.round(m("usg"))}% usage` : ""}.`);
  const per36 = (k: string) => (mins > 0 ? (m(k) / mins) * 36 : 0);
  if (stat === "pts" && has("fga")) {
    const three = m("pts") > 0 ? Math.round(((3 * m("fg3m")) / m("pts")) * 100) : 0;
    out.push(`${f1(m("fga"))} shots and ${f1(m("fta"))} free throws a game; ${three}% of his points come from threes.`);
  } else if (stat === "reb" && has("oreb")) {
    out.push(`${f1(per36("reb"))} rebounds per 36 min, ${f1(m("oreb"))} of them offensive.`);
  } else if (stat === "ast") {
    out.push(`${f1(per36("ast"))} assists per 36 min${has("tov") ? ` against ${f1(m("tov"))} turnovers a game` : ""}.`);
  } else if (stat === "fg3m" && has("fg3a")) {
    const pctv = m("fg3a") > 0 ? Math.round((m("fg3m") / m("fg3a")) * 100) : 0;
    out.push(`${f1(m("fg3a"))} three-point attempts a game at ${pctv}%.`);
  } else if (v.statLabel(stat)) {
    out.push(`${f1(per36(stat))} ${v.statLabel(stat).toLowerCase()} per 36 min.`);
  }
  return out;
}

function MatchupStrip() {
  const v = useView();
  const [open, setOpen] = useState(false);
  const adapter = useAdapter();
  const opp = v.data.opponent;
  const pos = v.data.player.position;
  const stat = v.market.primaryStat;
  const rows = useAsync(() => adapter.getDefenseVsPosition(opp.id, pos), [opp.id, pos]);
  const row = rows.data?.find((r) => r.stat === stat);
  const rank = row?.rank.szn ?? v.prop?.oppRank ?? v.oppRank(opp.id);
  const posName = adapter.positionNames[pos] ?? `${pos}s`;
  const statName = adapter.stats.find((s) => s.key === stat)?.label ?? v.market.short;
  // Soft helps overs, tough helps unders.
  const soft = r30(rank) >= 21, tough = r30(rank) <= 10;
  const helps = v.side === "over" ? soft : tough;
  const hurts = v.side === "over" ? tough : soft;
  const verdict = helps ? `Good spot for the ${v.side}` : hurts ? `Works against the ${v.side}` : "Neutral matchup";
  const vs = row ? Math.round(row.vsLeague * 100) : null;
  // The grade at the line and side on screen, from the same scoring as the props board.
  const season = useMemo(() => v.data.games.filter((g) => g.season === "current"), [v.data.games]);
  const result = useMemo(() => {
    const vals = season.map((g) => v.market.value(g.stats));
    const yes = v.market.kind === "yesno";
    return gradeProp({
      side: v.side, line: v.line, vals, mins: season.map((g) => g.minutes), minsUnit: v.sport === "nfl" ? "snaps" : "min", yes,
      pSide: v.probs[v.side], projection: v.prop?.projection ?? (vals.length ? vals.reduce((a, x) => a + x, 0) / vals.length : undefined),
      oppRank: rank, nTeams: leagueTeams, oppRankL10: row?.rank.l10,
      h2h: v.data.games.filter((g) => g.opp === opp.id).map((g) => v.market.value(g.stats)),
      oppAbbr: opp.abbr, posName: posName.toLowerCase(), statName, allowed: row?.allowed, vsLeague: row?.vsLeague,
    });
  }, [season, v.market, v.side, v.line, v.probs, v.prop, v.sport, v.data.games, rank, row, opp, posName, statName]);
  const style = useMemo(() => playStyle(v, season), [v, season]);
  return (
    <div className="mt-2 rounded-lg bg-card-2 px-3 py-2">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        <TeamLogo team={opp} size={18} />
        <span className="min-w-0 flex-1 truncate text-sm text-ink"><span className="hidden min-[420px]:inline">{opp.abbr} </span>v {posName}</span>
        <span className={cn("inline-flex items-baseline gap-0.5 rounded-[4px] px-1.5 py-0.5 text-[11px] leading-none", soft ? "bg-pos-soft text-pos" : tough ? "bg-neg-soft text-neg" : "bg-card-3 text-ink")}
          title={`Rank ${rank} of ${leagueTeams}: 1 allows the least`}>
          <Num className="text-sm">{String(rank <= leagueTeams / 2 ? rank : leagueTeams + 1 - rank)}</Num><Num className="opacity-70">{`/${leagueTeams}`}</Num>
          <span className="ml-1">{rank <= leagueTeams / 2 ? "toughest" : "softest"}</span>
        </span>
        <GradeBadge grade={result.grade} className="h-[22px]" />
        <ChevronDown size={14} className={cn("shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />
      </button>
      <p className={cn("mt-1.5 text-xs text-ink-2", open ? "block" : "hidden sm:block")}>
        {row ? <>{adapter.sport === "nfl" && (stat === "int" || stat === "sk") ? "Makes" : "Allows"} <Num>{row.allowed.toFixed(1)}</Num> {statName} a game{vs !== null && vs !== 0 ? <>, <span className={vs > 0 ? "text-pos" : "text-neg"}><Num>{`${Math.abs(vs)}%`}</Num> {vs > 0 ? "more" : "less"}</span> than average</> : null}. </> : null}
        <span className={cn("font-medium", soft ? "text-pos" : tough ? "text-neg" : "text-ink")}><Num>{rankWords(rank, leagueTeams)}</Num>.</span>{" "}
        <span className={helps ? "text-pos" : hurts ? "text-neg" : "text-ink-2"}>{verdict}.</span>
      </p>
      {open && (
        <GradeWhy result={result} side={v.side} className="anim-fade mt-2 bg-card-3/60"
          extra={style.length > 0 && (
            <li className="flex gap-2 text-xs leading-snug">
              <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
              <span className="w-[74px] shrink-0 text-accent">How he plays</span>
              <span className="min-w-0 text-ink-2">{style.join(" ")}</span>
            </li>
          )} />
      )}
    </div>
  );
}

/** Over/under switch. Shared with the feed, so every screen shows the same side. */
export function SideSwitch() {
  const v = useView();
  const yes = v.market.kind === "yesno";
  return (
    <div role="radiogroup" aria-label="Side" className="inline-flex rounded-full border border-line-2 bg-card p-0.5">
      {(["over", "under"] as const).map((s) => (
        <button
          key={s}
          role="radio"
          aria-checked={v.side === s}
          onClick={() => v.setSide(s)}
          className={cn(
            "h-8 rounded-full px-3.5 text-xs transition-colors duration-150",
            v.side === s ? (s === "over" ? "bg-pos text-bg" : "bg-neg text-bg") : "text-ink-3 hover:text-ink",
          )}
        >
          {s === "over" ? (yes ? "Yes" : "Over") : yes ? "No" : "Under"}
        </button>
      ))}
    </div>
  );
}

/** Bookmark the pick at the current line and side, with its fair price. */
function SaveButton() {
  const v = useView();
  const toast = useUi((s) => s.showToast);
  const togglePick = useFavourites((s) => s.togglePick);
  const pick = { playerId: v.data.player.id, marketId: v.market.id, line: v.line, side: v.side, gameId: v.data.game.id };
  const saved = useFavourites((s) => s.picks.some((p) => p.key === pickKey(pick)));
  return (
    <button
      onClick={() => {
        const now = togglePick({ ...pick, sport: v.sport, odds: v.price[v.side] });
        toast(now ? "Pick saved" : "Pick removed");
      }}
      aria-pressed={saved}
      aria-label={saved ? "Remove pick" : "Save pick"}
      className={cn(
        "inline-flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-md border px-2.5 text-[10px] transition-colors",
        saved ? "border-accent bg-accent text-accent-ink" : "border-line-2 text-ink-2 hover:border-accent hover:text-ink",
      )}
    >
      {saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />} {saved ? "Saved" : "Save"}
    </button>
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

function LineStepper() {
  const v = useView();
  const changed = v.line !== v.defaultLine;
  return (
    <div className="flex items-center gap-1" aria-label="Line">
            <button onClick={() => v.setLine(v.line - 0.5)} disabled={v.line <= 0.5} aria-label="Lower line" className="disabled:opacity-30 flex h-8 w-8 items-center justify-center rounded-[6px] border border-line-2 text-ink hover:border-accent">
        <Minus size={14} />
      </button>
      <span className={cn("w-11 text-center text-base", changed ? "text-accent" : "text-ink")}><Num>{formatLine(v.line)}</Num></span>
      <button onClick={() => v.setLine(v.line + 0.5)} disabled={v.line >= v.market.max} aria-label="Raise line" className="disabled:opacity-30 flex h-8 w-8 items-center justify-center rounded-[6px] border border-line-2 text-ink hover:border-accent">
        <Plus size={14} />
      </button>
      <button
        onClick={() => v.setLine(v.defaultLine)}
        disabled={!changed}
        aria-label="Back to the model line"
        title="Back to the model line"
        className="flex h-8 w-6 items-center justify-center rounded-[6px] text-ink-3 hover:text-ink disabled:opacity-30"
      >
        <RotateCcw size={14} />
      </button>
    </div>
  );
}

/** NFL: the chances behind the count, drawn as a grey bar: targets behind receptions, attempts behind completions. */
/**
 * NFL: a game where his snap share fell well below his usual. A margin of 17+ is a blowout (starters sit).
 * Otherwise the next week's official report decides: Out is an injury, Questionable or Doubtful likely hurt.
 * With no report entry, no game since (and a week gone) points to an injury; else game script or rotation.
 */
function snapNote(g: GameRecord, usual: number, inj: { season: number; weeks: Map<number, [string, string]> } | null | undefined, latest: boolean): { title: string; body: string } | undefined {
  const blowout = Math.abs(g.teamScore - g.oppScore) >= 17;
  if (usual < 40 || g.minutes <= 0 || g.minutes >= usual * (blowout ? 0.75 : 0.6)) return undefined;
  const [, wk] = g.id.split("_");
  const week = Number(wk);
  const head = `Played ${g.minutes}% of snaps, against his usual ${usual}%.`;
  const rep = g.season === "current" && inj ? (inj.weeks.get(week + 1) ?? inj.weeks.get(week + 2)) : undefined;
  const what = rep?.[1] ? ` (${rep[1].toLowerCase()})` : "";
  if (blowout && g.minutes >= usual * 0.6) return { title: "Blowout", body: `${result(g)} ${head} Starters often come out once a game is decided.` };
  if (rep?.[0] === "Out") {
    return { title: rep[1] ? `Injured: ${rep[1]}` : "Injured", body: `${head} Ruled out on the next week's report${what}, so he got hurt in this game.` };
  }
  if (rep) return { title: rep[1] ? `Likely hurt: ${rep[1]}` : "Likely hurt", body: `${head} Listed ${rep[0].toLowerCase()} on the next week's report${what}.` };
  if (blowout) {
    return { title: "Blowout", body: `${result(g)} ${head} Starters often come out once a game is decided.` };
  }
  if (latest && Date.now() - Date.parse(g.date) > 8 * 864e5) {
    return { title: "Likely hurt", body: `${head} He hasn't played since, so most likely an injury, though no report names it.` };
  }
  return { title: "Snap drop", body: `${result(g)} ${head} No injury report after it and he played on, so more likely game script or a rotation change.` };
}

/** The game's date as the league's reports file it: Eastern time. */
const etDay = (iso: string, plus = 0) => new Date(Date.parse(iso) + plus * 864e5).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

// Listings that are about rest or a known problem being managed, not a knock from the game itself.
const MANAGED = /management|recovery|rest\b|g league|not with team|personal|suspension|conditioning/i;

interface InjuryNote { before?: [string, string]; after?: [string, string, number] }

/**
 * What the injury reports said around a game: his listing on the game-day report, and the first listing in the
 * three days after it that is new (not on the game-day report, or for another reason), with that report's date.
 */
function injuryAround(h: ReportHistory | null | undefined, pid: string, iso: string): InjuryNote | undefined {
  if (!h) return undefined;
  const on = h.days.get(etDay(iso))?.get(pid);
  const before = on ? ([on[0], on[1]] as [string, string]) : undefined;
  for (let d = 1; d <= 3; d++) {
    const day = etDay(iso, d);
    const e = h.days.get(day)?.get(pid);
    if (!e || !e[1] || MANAGED.test(e[1])) continue;
    if (before && before[1] === e[1]) break;
    return { before, after: [e[0], e[1], d] };
  }
  return before ? { before } : undefined;
}

interface Return { k: number; days: number; reason?: string }

/**
 * His games after a long gap in the same season: the first back is k 1, then k 2 and 3. The reason is what the
 * injury reports listed him with most often during the gap (NBA only); without reports, the gap alone.
 */
function backFrom(all: GameRecord[], sport: string, pid: string, h: ReportHistory | null | undefined): Map<string, Return> {
  const out = new Map<string, Return>();
  const list = all.filter((g) => g.minutes > 0).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const gapMin = sport === "euroleague" ? 16 : sport === "wnba" ? 12 : 9; // breaks: EuroLeague two weeks, WNBA's All-Star week
  for (let i = 1; i < list.length; i++) {
    const days = Math.round((Date.parse(list[i].date) - Date.parse(list[i - 1].date)) / 864e5);
    if (days < gapMin || days > 60) continue; // over 60 days is the off-season
    let reason: string | undefined;
    if (h) {
      const count = new Map<string, number>();
      for (let d = 1; d < days; d++) {
        const e = h.days.get(etDay(list[i - 1].date, d))?.get(pid);
        if (e?.[1]) count.set(e[1], (count.get(e[1]) ?? 0) + 1);
      }
      reason = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
    }
    for (let k = 0; k < 3 && i + k < list.length; k++) out.set(list[i + k].id, { k: k + 1, days, reason });
  }
  return out;
}

/** "Won 41-7 (by 34)." */
const result = (g: GameRecord) => `${g.teamScore > g.oppScore ? "Won" : "Lost"} ${Math.max(g.teamScore, g.oppScore)}-${Math.min(g.teamScore, g.oppScore)} (by ${Math.abs(g.teamScore - g.oppScore)}).`;

const when = (d: number) => (d === 1 ? "the next day's report" : `the report ${d} days later`);

/**
 * Why a game might not count like the others: foul trouble, or minutes well under his usual without
 * foul trouble or a blowout to explain them (often a knock, sometimes a benching). Basketball only.
 */
function gameNote(g: GameRecord, usual: number, sport: string, inj?: InjuryNote, back?: Return): { title: string; body: string } | undefined {
  // Normal minutes, normal game: nothing to flag. Only a drop of 4+ minutes on his usual earns a "!".
  if (usual - g.minutes < 4) return undefined;
  const s = g.stats;
  const before = inj?.before ? ` Listed ${inj.before[0].toLowerCase()} before the game (${inj.before[1].toLowerCase()}).` : "";
  const pf = s.pf ?? 0;
  const out = sport === "euroleague" ? 5 : 6;
  const mins = `Played ${g.minutes} min, against his usual ${usual}.`;
  const short = usual >= 20 && g.minutes > 0;
  // A new listing straight after a game with clearly fewer minutes: he most likely got hurt in it.
  if (short && inj?.after && g.minutes < usual * 0.8) {
    const fouls = foulTrouble(s) ? ` He also had ${pf} fouls${s.q1pf != null ? ` (${s.q1pf} in the first quarter)` : ""}.` : "";
    return { title: `Likely hurt: ${inj.after[1]}`, body: `${mins} He was then listed ${inj.after[0].toLowerCase()} with ${inj.after[1].toLowerCase()} on ${when(inj.after[2])}, so he most likely picked it up in this game.${fouls}${before}` };
  }
  // Back from a long absence: the first game always, the next two while his minutes are still well down.
  // Only where it means something: the reports named an injury, or he is a regular whose absence stands out.
  if (back && (back.reason || (sport !== "nba" && usual >= 20)) && (back.k === 1 || (usual >= 15 && g.minutes < usual * 0.85))) {
    const why = back.reason ? ` (${back.reason.toLowerCase()})` : "";
    const fouls = foulTrouble(s) ? ` He also had ${pf} fouls.` : "";
    const lead = back.k === 1 ? `First game in ${back.days} days${why}.` : `Game ${back.k} back after ${back.days} days out${why}.`;
    const limit = g.minutes < usual * 0.85 ? " Minutes are usually limited for a game or two after a layoff." : "";
    return { title: back.k === 1 ? (back.reason ? `Back from ${back.reason}` : `Back after ${back.days} days`) : `Easing back: game ${back.k}`, body: `${lead} ${mins}${limit}${fouls}` };
  }
  const after = inj?.after ? ` Then listed ${inj.after[0].toLowerCase()} with ${inj.after[1].toLowerCase()} on ${when(inj.after[2])}.` : "";
  if (foulTrouble(s)) {
    const split = s.q1pf != null ? ` ${s.q1pf} in the first quarter and ${s.h1pf ?? 0} by half-time.` : "";
    return { title: pf >= out ? "Fouled out" : "Foul trouble", body: `${pf} fouls${pf >= out ? ", fouled out" : ""}.${split} ${mins}${after}` };
  }
  const margin = Math.abs(g.teamScore - g.oppScore);
  // Already on the report before tip-off and played well under his usual: playing through it.
  if (short && inj?.before && g.minutes < usual * 0.8) {
    return { title: `Played through: ${inj.before[1]}`, body: `${mins} He was listed ${inj.before[0].toLowerCase()} with ${inj.before[1].toLowerCase()} before the game.` };
  }
  const big = sport === "nba" ? 20 : 18;
  if (short && g.minutes < usual * 0.8 && margin >= big) {
    return { title: "Blowout", body: `${result(g)} ${mins} Starters often sit the last quarter once a game is decided.${after}` };
  }
  if (short && g.minutes < usual * 0.6 && margin < big) {
    return { title: "Short night", body: `${mins} No foul trouble, the game was close (${g.teamScore}-${g.oppScore}) and no injury report named him, so he may have been benched or hurt.` };
  }
  return undefined;
}

function ghostFor(market: MarketDef, g: GameRecord, all: MarketDef[]): { ghost?: number; ghostLabel?: string } {
  const marketId = market.id;
  // A quarter or half: the full game behind it, greyed out.
  const parent = market.parent ? all.find((m) => m.id === market.parent) : undefined;
  if (parent) return { ghost: Math.round(parent.value(g.stats) * 10) / 10 };
  if (marketId === "rec") return { ghost: g.stats.tgt ?? 0, ghostLabel: "tgt" };
  if (marketId === "cmp") return { ghost: g.stats.att ?? 0, ghostLabel: "att" };
  return {};
}

function overlayValue(o: Overlay, g: GameRecord, oppRank: (t: string) => number) {
  if (o === "min") return g.minutes;
  if (o === "dvp") return oppRank(g.opp);
  return g.stats[o] ?? 0;
}

/** Drag handler for the distribution chart: half a point per STEP_PX of sideways travel, from where the press started. */
function useDragX() {
  const v = useView();
  const el = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; line: number } | null>(null);
  const move = (e: React.PointerEvent) => {
    const s = start.current;
    if (s) v.setLine(s.line + Math.round((e.clientX - s.x) / STEP_PX) * 0.5);
  };
  return {
    ref: el,
    handlers: v.market.kind === "yesno" ? {} : {
      onPointerDown: (e: React.PointerEvent) => { start.current = { x: e.clientX, line: v.line }; el.current?.setPointerCapture(e.pointerId); },
      onPointerMove: move,
      onPointerUp: () => { start.current = null; },
      onPointerCancel: () => { start.current = null; },
    },
  };
}

function Distribution({ values }: { values: number[] }) {
  const v = useView();
  const { line } = v;
  const lo = Math.floor(Math.min(...values, line));
  // The line is capped at the market ceiling, so the range cannot run away with it.
  const hi = Math.ceil(Math.max(...values, Math.min(line, v.market.max)));
  const step = Math.max(1, Math.ceil((hi - lo + 1) / 24));
  const buckets: { from: number; to: number; n: number }[] = [];
  for (let x = lo; x <= hi; x += step) buckets.push({ from: x, to: x + step - 1, n: 0 });
  for (const val of values) {
    const b = buckets[Math.min(buckets.length - 1, Math.floor((Math.floor(val) - lo) / step))];
    if (b) b.n++;
  }
  const top = Math.max(1, ...buckets.map((b) => b.n));
  const span = buckets.length;
  const drag = useDragX();
  const linePos = ((line - lo + 0.5) / (span * step)) * 100;

  return (
    <div>
      <div ref={drag.ref} {...drag.handlers} className="relative flex touch-pan-y items-end gap-[3px] select-none" style={{ height: PLOT_H, cursor: "ew-resize" }}>
        {buckets.map((b) => {
          const raw = b.from > line ? "over" : b.to < line ? "under" : "push";
          // Green for the side being bet.
          const side = raw === "push" || v.side === "over" ? raw : raw === "over" ? "under" : "over";
          return (
            <div key={b.from} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              {b.n > 0 && <span className={cn("mb-0.5 text-[10px] leading-3", TEXT[side])}><Num>{String(b.n)}</Num></span>}
              <span className={cn("w-full rounded-[2px]", b.n ? FILL[side] : "bg-card-2")} style={{ height: `${Math.max(1.5, (b.n / top) * 88)}%` }} />
            </div>
          );
        })}
        <div className="pointer-events-none absolute inset-y-0 z-10 border-l border-dashed border-accent" style={{ left: `${linePos}%` }}>
          <span className="absolute -top-1 left-1 bg-card px-1 text-[10px] leading-4 text-accent"><Num>{formatLine(line)}</Num></span>
        </div>
      </div>
      <div className="mt-1.5 flex gap-[3px]">
        {buckets.map((b, i) => (
          <div key={b.from} className="min-w-0 flex-1 text-center text-[9px] text-ink-3">
            {i % Math.ceil(span / 12) === 0 ? <Num>{step === 1 ? String(b.from) : `${b.from}+`}</Num> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function PresetSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const v = useView();
  const prefs = useChartPrefs();
  const [name, setName] = useState("");
  const save = () => {
    if (!name.trim()) return;
    prefs.savePreset({ name: name.trim(), range: v.filter.range === "custom" ? "all" : v.filter.range, type: prefs.type, overlays: prefs.overlays });
    setName("");
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Save chart view" subtitle="Keeps the range, chart type and overlays on this device.">
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex gap-2 pt-1">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name, e.g. L20 with minutes"
          className="h-10 min-w-0 flex-1 rounded-md border border-line-2 bg-card px-3 text-sm text-ink outline-none focus:border-accent"
        />
        <button type="submit" disabled={!name.trim()} className="h-10 rounded-md bg-accent px-4 text-sm text-accent-ink disabled:opacity-40">Save</button>
      </form>
    </Sheet>
  );
}
