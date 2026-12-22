import { leagueTeams, r30 } from "@/components/ui";
import type { ReactNode } from "react";
import { useMemo, useRef, useState } from "react";
import { BarChart3, BedDouble, MapPin, Swords, Timer, Trophy, Bookmark, BookmarkCheck, Layers, LineChart, Minus, Plus, RotateCcw, Shield, SlidersHorizontal, Sigma, X } from "lucide-react";
import { Num, PANEL, Segmented, StrengthTag, strengthFromRank } from "@/components/ui";
import { useAdapter, useAsync } from "@/data/hooks";
import { ordinal } from "@/lib/format";
import { PlayerFace, TeamLogo } from "@/components/media";
import { Link } from "react-router-dom";
import { playerHref } from "@/lib/links";
import type { SportId } from "@/data/types";
import { Sheet } from "@/components/Sheet";
import { cn } from "@/lib/cn";
import { formatLine, formatOdds, shortDate, signed } from "@/lib/format";
import { useSettings, useTimeZone } from "@/store/settings";
import { useChartPrefs, type ChartType, type Overlay } from "@/store/player";
import { sportUi } from "@/data/sportUi";
import { nflVenues } from "@/data/adapters/nfl/snapshot";
import { useFavourites, pickKey } from "@/store/favourites";
import { useUi } from "@/store/ui";
import { RANGES, activeChips, applyFilter, summarise, type GameRecord, type RestKey } from "@/stats/engine";
import { BarChart, SideToggle, STEP_PX } from "./BarChart";
import { useView } from "./view";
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
  const listed = chips.filter((c) => !["loc", "tip", "opps", "band", "mins", "rest", "result", "margin", "role"].includes(c.key) && !(c.key === "venue" && filter.venue === tonight));
  const tonightOpp = v.data.game.homeId === v.data.player.teamId ? v.data.game.awayId : v.data.game.homeId;
  const oppTeams: OppTeam[] = Object.values(v.teams).filter((t) => t.id !== v.data.player.teamId).map((t) => ({ id: t.id, abbr: t.abbr, name: t.name, logo: <TeamLogo team={t} size={16} />, dvp: v.oppRank(t.id) }));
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
  const selected = sel !== null && sel < chronological.length ? chronological[sel] : null;

  const overlays = prefs.overlays.filter((o) => OVERLAYS.some((x) => x.key === o));
  const overlayOn = prefs.type !== "dist" && overlays.length > 0;

  // Defence line: what each opponent allows this stat to his position group, scaled to his own
  // season average so it sits on the bars' scale. Above his average = a softer defence than usual.
  const adapter = useAdapter();
  const group = ["G", "F", "C"].includes(v.data.player.position[0]) ? v.data.player.position[0] : "G";
  const dvp = useAsync(() => (prefs.def && !yes ? adapter.getDvpTable("pos", group, "szn") : Promise.resolve(null)), [prefs.def, yes, group]);
  const def = useMemo(() => {
    if (!dvp.data?.length) return null;
    const rows = dvp.data.map((r) => {
      const x = market.value(Object.fromEntries(Object.entries(r.stats).map(([k, s]) => [k, s.allowed])));
      return { id: r.teamId, allowed: Number.isFinite(x) ? x : 0 };
    });
    const lg = rows.reduce((a, r) => a + r.allowed, 0) / rows.length;
    if (!lg) return null;
    const asc = rows.slice().sort((a, b) => a.allowed - b.allowed).map((r) => r.id);
    // Height on the chart: the toughest defence sits at the bottom, the softest at the top, and
    // everyone else in between by how much they actually allow.
    const lo = Math.min(...rows.map((r) => r.allowed));
    const hi = Math.max(...rows.map((r) => r.allowed));
    const byTeam = new Map(rows.map((r) => [r.id, { allowed: r.allowed, rank: asc.indexOf(r.id) + 1, y: hi > lo ? (r.allowed - lo) / (hi - lo) : 0.5 }]));
    return { byTeam };
  }, [dvp.data, market]);
  const defOn = prefs.def && !yes && prefs.type !== "dist" && !!def;
  const groupName = { G: "guards", F: "forwards", C: "centres" }[group];
  const tonightDef = def?.byTeam.get(v.data.opponent.id);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] [&>*]:min-w-0">
      {/* Pick: side, line, price */}
      <section className={PANEL + " p-3.5"}>
        <div className="flex items-center justify-between gap-2">
          <SideSwitch />
          <PriceTag />
        </div>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div>
            <div className="text-xs text-ink-3">
              {yes ? `${market.label}: ${label(side).toLowerCase()}` : <>{label(side)} <Num>{formatLine(line)}</Num> {market.short}</>}
            </div>
            <div className="flex items-baseline gap-2">
              <span className={cn("text-3xl", !sum.n ? "text-ink" : rate >= 0.6 ? "text-pos" : rate <= 0.4 ? "text-neg" : "text-ink")}>
                <Num>{sum.n ? `${Math.round(rate * 100)}%` : "-"}</Num>
              </span>
              <span className="text-sm text-ink-2"><Num>{`${sideHits}/${sum.n}`}</Num>{sum.pushes ? <span className="text-ink-3"> · {sum.pushes} push</span> : null}</span>
            </div>
          </div>
          {!yes && <LineStepper />}
        </div>
        <MatchupStrip />
      </section>
      {aside && <div className="hidden md:block [&>*]:h-full">{aside}</div>}
      </div>

      {/* Chart */}
      <section className={PANEL}>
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
                className={cn("inline-flex h-8 items-center gap-1 rounded-[6px] border px-2 text-xs transition-colors", prefs.def ? "border-yellow bg-yellow-soft text-yellow" : "border-line-2 text-ink-2 hover:text-ink")}
              >
                <Shield size={13} /> <span className="hidden min-[400px]:inline">Def</span>
              </button>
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
            maxMin={ui.min.max} avg={avgMin} games={pool.map((g) => g.minutes)} />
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
                  key: g.id, value: val, date: g.date, opp: v.teams[g.opp], home: g.home, outline: g.opp === v.data.opponent.id, ...ghostFor(market.id, g),
                  title: `${shortDate(g.date, tz)} ${g.home ? "v" : "@"} ${v.teams[g.opp]?.abbr ?? ""}: ${val} ${market.short} in ${g.minutes}${ui.min.unit}${ui.min.unit === "%" ? " of snaps" : ""}${market.id === "rec" ? ` on ${g.stats.tgt ?? 0} targets` : market.id === "cmp" ? ` on ${g.stats.att ?? 0} attempts` : ""}`,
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
              layers={overlayOn || defOn ? () => [...(defOn && def ? [
                <polyline
                  key="def"
                  fill="none"
                  style={{ stroke: "var(--yellow)" }}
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
              <span aria-hidden className="mt-1.5 h-0.5 w-4 shrink-0 rounded-full bg-yellow" />
              <span>
                Def: what each opponent allows {groupName} in {market.short}. Bottom is the toughest defence, top the softest.
                {tonightDef ? <> {v.data.opponent.abbr} allows <Num className="text-ink-2">{tonightDef.allowed.toFixed(1)}</Num> a game, <span className="text-ink-2">{rankWords(tonightDef.rank, def.byTeam.size)}</span>.</> : null}
              </span>
            </p>
          )}
          {selected && <GameDetail g={selected} tz={tz} onClose={() => setSel(null)} />}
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
function MatchupStrip() {
  const v = useView();
  const adapter = useAdapter();
  const opp = v.data.opponent;
  const pos = v.data.player.position;
  const stat = v.market.primaryStat;
  const rows = useAsync(() => adapter.getDefenseVsPosition(opp.id, pos), [opp.id, pos]);
  const row = rows.data?.find((r) => r.stat === stat);
  const rank = row?.rank.szn ?? v.prop?.oppRank ?? v.oppRank(opp.id);
  const strength = strengthFromRank(rank);
  const posName = adapter.positionNames[pos] ?? `${pos}s`;
  const statName = adapter.stats.find((s) => s.key === stat)?.label ?? v.market.short;
  // Soft helps overs, tough helps unders.
  const soft = r30(rank) >= 21, tough = r30(rank) <= 10;
  const helps = v.side === "over" ? soft : tough;
  const hurts = v.side === "over" ? tough : soft;
  const verdict = helps ? `Good spot for the ${v.side}` : hurts ? `Works against the ${v.side}` : "Neutral matchup";
  const vs = row ? Math.round(row.vsLeague * 100) : null;
  return (
    <div className="mt-3 rounded-lg bg-card-2 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <TeamLogo team={opp} size={18} />
        <span className="min-w-0 flex-1 truncate text-sm text-ink">{opp.abbr} v {posName}</span>
        <StrengthTag value={strength} />
      </div>
      <p className="mt-1.5 text-xs text-ink-2">
        {row ? <>Allows <Num>{row.allowed.toFixed(1)}</Num> {statName} a game{vs !== null && vs !== 0 ? <>, <span className={vs > 0 ? "text-pos" : "text-neg"}><Num>{`${Math.abs(vs)}%`}</Num> {vs > 0 ? "more" : "less"}</span> than average</> : null}. </> : null}
        <span className="text-ink-3"><Num>{rankWords(rank, leagueTeams)}</Num>.</span>{" "}
        <span className={helps ? "text-pos" : hurts ? "text-neg" : "text-ink-2"}>{verdict}.</span>
      </p>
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

/** Fair odds at the current line for the chosen side, and a button to bookmark the pick. */
function PriceTag() {
  const v = useView();
  const fmt = useSettings((s) => s.oddsFormat);
  const toast = useUi((s) => s.showToast);
  const togglePick = useFavourites((s) => s.togglePick);
  const pick = { playerId: v.data.player.id, marketId: v.market.id, line: v.line, side: v.side, gameId: v.data.game.id };
  const saved = useFavourites((s) => s.picks.some((p) => p.key === pickKey(pick)));
  const odds = v.price[v.side];
  const p = v.probs[v.side];
  return (
    <div className="flex items-center gap-2">
      <div className="text-right leading-tight">
        <div className={cn("text-base", v.side === "over" ? "text-pos" : "text-neg")}><Num>{formatOdds(odds, fmt)}</Num></div>
        <div className="text-[10px] text-ink-3"><Num>{`fair · ${Math.round(p * 100)}%`}</Num>{v.probs.push > 0.005 ? <Num>{` · push ${Math.round(v.probs.push * 100)}%`}</Num> : null}</div>
      </div>
      <button
        onClick={() => {
          const now = togglePick({ ...pick, sport: v.sport, odds });
          toast(now ? "Pick saved" : "Pick removed");
        }}
        aria-pressed={saved}
        aria-label={saved ? "Remove pick" : "Save pick"}
        className={cn(
          "inline-flex h-9 items-center gap-1.5 rounded-[6px] border px-2.5 text-xs transition-colors",
          saved ? "border-accent bg-accent text-accent-ink" : "border-line-2 text-ink hover:border-accent",
        )}
      >
        {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />} {saved ? "Saved" : "Save"}
      </button>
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

function LineStepper() {
  const v = useView();
  const changed = v.line !== v.defaultLine;
  return (
    <div className="flex items-center gap-1" aria-label="Line">
            <button onClick={() => v.setLine(v.line - 0.5)} disabled={v.line <= 0.5} aria-label="Lower line" className="disabled:opacity-30 flex h-9 w-9 items-center justify-center rounded-[6px] border border-line-2 text-ink hover:border-accent">
        <Minus size={14} />
      </button>
      <span className={cn("w-12 text-center text-lg", changed ? "text-accent" : "text-ink")}><Num>{formatLine(v.line)}</Num></span>
      <button onClick={() => v.setLine(v.line + 0.5)} disabled={v.line >= v.market.max} aria-label="Raise line" className="disabled:opacity-30 flex h-9 w-9 items-center justify-center rounded-[6px] border border-line-2 text-ink hover:border-accent">
        <Plus size={14} />
      </button>
      <button
        onClick={() => v.setLine(v.defaultLine)}
        disabled={!changed}
        aria-label="Back to the model line"
        title="Back to the model line"
        className="ml-0.5 flex h-9 w-8 items-center justify-center rounded-[6px] text-ink-3 hover:text-ink disabled:opacity-30"
      >
        <RotateCcw size={14} />
      </button>
    </div>
  );
}

/** NFL: the chances behind the count, drawn as a grey bar: targets behind receptions, attempts behind completions. */
function ghostFor(marketId: string, g: GameRecord): { ghost?: number; ghostLabel?: string } {
  if (marketId === "rec") return { ghost: g.stats.tgt ?? 0, ghostLabel: "tgt" };
  if (marketId === "cmp") return { ghost: g.stats.att ?? 0, ghostLabel: "att" };
  return {};
}

function overlayValue(o: Overlay, g: GameRecord, oppRank: (t: string) => number) {
  if (o === "min") return g.minutes;
  if (o === "dvp") return oppRank(g.opp);
  return g.stats[o] ?? 0;
}

/** A past game as a popup: his line, both box scores and who was missing on each side. Tap outside to close. */
function GameDetail({ g, tz, onClose }: { g: GameRecord; tz: string; onClose: () => void }) {
  const v = useView();
  const adapter = useAdapter();
  const { data: box, loading } = useAsync(() => adapter.getGameBox?.(g.id) ?? Promise.resolve(null), [g.id, adapter.sport]);
  const [side, setSide] = useState<string>(g.teamId);
  const value = v.market.value(g.stats);
  const s = g.stats;
  const sd = value > v.line ? "over" : value < v.line ? "under" : "push";
  const me = v.data.player.id;
  const ui = sportUi(v.sport);
  const nfl = v.sport === "nfl";
  const sideIds = box ? [box.awayId, box.homeId] : [];
  const cur = box?.sides[side] ?? (box ? box.sides[sideIds[0]] : undefined);
  const team = (id: string) => v.teams[id];
  return (
    <Sheet open onClose={onClose} size="lg"
      title={<span className="flex items-center gap-2"><TeamLogo team={team(g.opp)} size={20} />{g.home ? "v" : "@"} {team(g.opp)?.abbr} · {shortDate(g.date, tz)}</span>}
      subtitle={<span className={g.win ? "text-pos" : "text-neg"}>{g.win ? "Won" : "Lost"} <Num>{`${g.teamScore}-${g.oppScore}`}</Num>{g.postseason ? " · playoffs" : ""}</span>}>
      <div className="space-y-4 pb-2">
        {box && (
          <div className="flex items-center justify-center gap-4 rounded-lg bg-card-2 py-3">
            {[box.awayId, box.homeId].map((id, i) => {
              const sc = id === box.homeId ? box.homeScore : box.awayScore;
              const won = sc > (id === box.homeId ? box.awayScore : box.homeScore);
              return (
                <div key={id} className={cn("flex items-center gap-2", i === 1 && "flex-row-reverse")}>
                  <TeamLogo team={team(id)} size={30} />
                  <span className={cn("text-center", i === 1 && "text-right")}>
                    <span className="block text-[11px] text-ink-3">{team(id)?.abbr}{i === 1 ? " · home" : ""}</span>
                    <Num className={cn("block text-2xl", won ? "text-ink" : "text-ink-3")}>{String(sc)}</Num>
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <div className="rounded-lg border border-line px-3 py-2.5">
          <div className="mb-1.5 text-[10px] text-ink-3 uppercase">{v.data.player.name}</div>
          <div className="grid grid-cols-4 gap-y-1.5 text-xs sm:grid-cols-8">
            <Cell k={v.market.short} val={formatLine(value)} tone={TEXT[sd]} />
            {ui.cells(s, g).map(([k, val]) => <Cell key={k} k={k} val={val} />)}
            <Cell k="Opp DvP" val={`#${v.oppRank(g.opp)}`} />
            <Cell k="Rest" val={g.rest === null ? "-" : !nfl && g.rest === 0 ? "B2B" : nfl && g.rest >= 10 ? "Bye" : `${g.rest}d`} />
            <Cell k="Role" val={g.starter ? "Start" : "Bench"} />
          </div>
        </div>

        {loading && !box ? <div className="h-40 animate-pulse rounded-lg bg-card-2" /> : !box ? (
          <p className="text-xs text-ink-3">No box score for this game in the data.</p>
        ) : (
          <>
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-sm text-ink">Missing</h3>
                <span className="text-[10px] text-ink-3">Regulars who didn't play</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {sideIds.map((id) => {
                  const list = box.sides[id]?.missing ?? [];
                  return (
                    <div key={id} className="rounded-lg bg-card-2 p-2.5">
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs text-ink-2"><TeamLogo team={team(id)} size={16} /> {team(id)?.abbr}</div>
                      {list.length ? (
                        <ul className="space-y-1">
                          {list.map((m) => (
                            <li key={m.playerId} className="flex items-center gap-2 text-xs">
                              <span className={cn("rounded-[3px] px-1 text-[9px] leading-4", m.status === "DNP" ? "bg-card-3 text-ink-2" : "bg-neg-soft text-neg")}>{m.status}</span>
                              <span className="min-w-0 flex-1 truncate text-ink">{m.name}</span>
                              <span className="shrink-0 truncate text-[10px] text-ink-3">{m.reason ?? ""}</span>
                              <Num className="w-14 shrink-0 text-right text-[10px] text-ink-3">{nfl ? `${Math.round(m.mpg)}% snaps` : `${m.mpg} mpg`}</Num>
                            </li>
                          ))}
                        </ul>
                      ) : <p className="text-[11px] text-ink-3">Full strength.</p>}
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-sm text-ink">Box score</h3>
                <Segmented size="sm" value={cur ? (box.sides[side] ? side : sideIds[0]) : side} onChange={setSide}
                  options={sideIds.map((id) => ({ value: id, label: team(id)?.abbr ?? id }))} />
              </div>
              <div className="-mx-1 overflow-x-auto">
                <table className="w-full min-w-[620px] text-xs">
                  <thead>
                    <tr className="border-b border-line text-[10px] text-ink-3">
                      <th className="py-1.5 pl-1 text-left font-normal">Player</th>
                      {[...ui.box.map((b) => b.label), ...(nfl ? [] : ["+/-"])].map((h) => <th key={h} className="px-1 text-right font-normal">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {(cur?.players ?? []).map((p, i, arr) => {
                      const st = p.stats;
                      const pl = v.players[p.playerId];
                      const mine = p.playerId === me;
                      return (
                        <tr key={p.playerId} className={cn("border-b border-line last:border-b-0", mine && "bg-accent-soft", i > 0 && arr[i - 1].starter && !p.starter && "border-t-2 border-t-line-2")}>
                          <td className="py-1.5 pl-1"><span className="flex items-center gap-1">
                            {pl ? (
                              <Link to={playerHref(v.sport as SportId, pl)} onClick={onClose} className={cn("flex items-center gap-1.5 hover:underline", mine ? "text-accent" : "text-ink")}>
                                <PlayerFace player={pl} team={team(pl.teamId)} size={20} badge={false} /> <span className="max-w-32 truncate">{p.name}</span>
                              </Link>
                            ) : <span className="text-ink">{p.name}</span>}
                            {(p.starter || nfl) && <span className="text-[9px] text-ink-3">{p.position}</span>}
                          </span></td>
                          {ui.box.map((b) => b.get(st)).map((x, k) => (
                            <td key={k} className={cn("px-1 text-right tabular-nums", k === 1 ? "text-ink" : "text-ink-2")}><Num>{String(x ?? 0)}</Num></td>
                          ))}
                          {!nfl && <td className={cn("px-1 text-right tabular-nums", (st.pm ?? 0) > 0 ? "text-pos" : (st.pm ?? 0) < 0 ? "text-neg" : "text-ink-3")}><Num>{signed(Math.round(st.pm ?? 0), 0)}</Num></td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-1.5 text-[10px] text-ink-3">{nfl ? "Quarterbacks, backs, receivers and tight ends, most snaps first." : "Starters first, then the bench by minutes."} Tap a name to open that player.</p>
            </div>
          </>
        )}
      </div>
    </Sheet>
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
