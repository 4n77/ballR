import { useEffect, useMemo, useState } from "react";
import { weatherKinds, type WeatherKind } from "@/lib/weather";
import { WeatherChip } from "@/components/WeatherChip";
import { gradeOf } from "@/stats/grade";
import { useNavigate } from "react-router-dom";
import { Check, X } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { Button, GradeBadge, LeanTag, Num, Segmented, Toggle } from "@/components/ui";
import { PlayerFace, TeamLogo } from "@/components/media";
import { SORTS } from "./useFeedProps";
import { playerHref } from "@/lib/links";
import { useFeed } from "@/store/feed";
import { useUi } from "@/store/ui";
import { useAdapter, useMarkets } from "@/data/hooks";
import { useTimeZone } from "@/store/settings";
import { cn } from "@/lib/cn";
import { formatLine } from "@/lib/format";
import { dayHeading, localDay, useSchedule } from "./useSchedule";
import { hasStarted } from "@/lib/schedule";
import type { Slate } from "@/data/types";
import { pickable } from "@/data/types";

const WEATHER_OPTIONS: WeatherKind[] = ["rain", "snow", "wind", "cold", "dry", "indoors"];
export const WEATHER_LABEL: Record<string, string> = { rain: "⛈️ Rain", storm: "Storms", snow: "❄️ Snow", wind: "💨 Windy", cold: "🥶 Freezing", dry: "Dry", indoors: "Indoors" };

export function SortSheet() {
  const open = useUi((s) => s.sheet === "sort");
  const close = useUi((s) => s.close);
  const { sort, setSort } = useFeed();
  return (
    <Sheet open={open} onClose={close} title="Sort props">
      <ul className="-mx-1">
        {SORTS.map((s) => (
          <li key={s.value}>
            <button
              onClick={() => { setSort(s.value); close(); }}
              className="flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left hover:bg-card-2"
            >
              <span className="flex-1">
                <span className="block text-base text-ink">{s.label}</span>
                <span className="block text-sm text-ink-3">{s.hint}</span>
              </span>
              {sort === s.value && <Check size={18} className="text-accent" />}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function ChipBtn({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={cn("h-8 shrink-0 rounded-[6px] border px-2.5 text-xs transition-colors", on ? "border-accent text-accent" : "border-line-2 text-ink-2 hover:text-ink")}
    >
      {children}
    </button>
  );
}

const flip = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

export function FilterSheet({ count, slate }: { count: number; slate: Slate }) {
  const open = useUi((s) => s.sheet === "filter");
  const close = useUi((s) => s.close);
  const showToast = useUi((s) => s.showToast);
  const adapter = useAdapter();
  const st = useFeed();
  const set = st.setFilter;
  const [name, setName] = useState("");
  const teamIds = [...new Set(slate.games.flatMap((g) => [g.awayId, g.homeId]))];
  const num = (v: string) => (v === "" ? null : Number(v));
  return (
    <Sheet
      open={open}
      onClose={close}
      size="lg"
      title="Filter props"
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" onClick={st.resetFilters}>Reset all</Button>
          <Button size="lg" variant="primary" onClick={close}>Show {count} props</Button>
        </div>
      }
    >
      <div className="space-y-5 pt-1">
        <section>
          <h4 className="label mb-2">Saved filters</h4>
          <div className="flex flex-wrap gap-1.5">
            {st.presets.map((p) => (
              <span key={p.name} className="inline-flex h-8 items-center rounded-[6px] border border-line-2">
                <button onClick={() => { st.applyPreset(p.name); showToast(`Applied ${p.name}`); }} className="h-full px-2.5 text-xs text-ink">{p.name}</button>
                <button onClick={() => st.deletePreset(p.name)} aria-label={`Delete ${p.name}`} className="flex h-full w-7 items-center justify-center border-l border-line-2 text-ink-3 hover:text-ink"><X size={12} /></button>
              </span>
            ))}
            <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { st.savePreset(name.trim()); showToast(`Saved ${name.trim()}`); setName(""); } }}>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this filter" className="h-8 w-36 rounded-[6px] border border-line-2 bg-card px-2 text-xs text-ink outline-none placeholder:text-ink-3 focus:border-accent" />
              <button type="submit" disabled={!name.trim()} className="h-8 rounded-[6px] bg-card-3 px-2.5 text-xs text-ink disabled:opacity-40">Save</button>
            </form>
          </div>
          <p className="mt-1.5 text-xs text-ink-3">Saves the market, sort and filters on this device.</p>
        </section>

        <section>
          <h4 className="label mb-2">Hit rate, at least</h4>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              size="sm"
              value={st.rateWindow}
              onChange={(v) => set({ rateWindow: v })}
              options={[{ value: "l5", label: "L5" }, { value: "l10", label: "L10" }, { value: "l20", label: "L20" }, { value: "szn", label: "Season" }]}
            />
            <Segmented
              size="sm"
              value={String(st.minRate)}
              onChange={(v) => set({ minRate: Number(v) })}
              options={[0, 0.5, 0.6, 0.7, 0.8].map((n) => ({ value: String(n), label: n ? `${n * 100}%` : "Any" }))}
            />
          </div>
        </section>

        {adapter.sport === "nfl" && (
          <section>
            <h4 className="label mb-2">Weather</h4>
            <div className="flex flex-wrap gap-1.5">
              {WEATHER_OPTIONS.map((k) => {
                const n = slate.games.filter((g) => weatherKinds(g.weather).includes(k)).length;
                return (
                  <ChipBtn key={k} on={(st.weather ?? []).includes(k)} onClick={() => set({ weather: flip(st.weather ?? [], k) })}>
                    {WEATHER_LABEL[k]} <span className="text-ink-3">{n}</span>
                  </ChipBtn>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-ink-3">Forecast for kick-off to full time. Retractable roofs count as indoors.</p>
          </section>
        )}

        <section>
          <h4 className="label mb-2">Team</h4>
          <div className="flex flex-wrap gap-1.5">
            {teamIds.map((t) => (
              <ChipBtn key={t} on={st.teams.includes(t)} onClick={() => set({ teams: flip(st.teams, t) })}>
                <span className="inline-flex items-center gap-1.5"><TeamLogo team={slate.teams[t]} size={14} />{slate.teams[t].abbr}</span>
              </ChipBtn>
            ))}
          </div>
        </section>

        <section>
          <h4 className="label mb-2">Position</h4>
          <div className="flex flex-wrap gap-1.5">
            {adapter.positions.map((p) => (
              <ChipBtn key={p} on={st.positions.includes(p)} onClick={() => set({ positions: flip(st.positions, p) })}>{adapter.positionNames[p] ?? p}</ChipBtn>
            ))}
          </div>
        </section>

        <section>
          <h4 className="label mb-2">Fair over odds (decimal)</h4>
          <div className="flex items-center gap-2">
            <input type="number" step="0.05" inputMode="decimal" aria-label="Minimum odds" placeholder="Min" value={st.oddsMin ?? ""} onChange={(e) => set({ oddsMin: num(e.target.value) })} className="h-8 w-24 rounded-[6px] border border-line-2 bg-card px-2 text-xs text-ink outline-none focus:border-accent" />
            <span className="text-xs text-ink-3">to</span>
            <input type="number" step="0.05" inputMode="decimal" aria-label="Maximum odds" placeholder="Max" value={st.oddsMax ?? ""} onChange={(e) => set({ oddsMax: num(e.target.value) })} className="h-8 w-24 rounded-[6px] border border-line-2 bg-card px-2 text-xs text-ink outline-none focus:border-accent" />
          </div>
        </section>

        <section>
          <h4 className="label mb-2">Grade</h4>
          <div className="flex flex-wrap gap-1.5">
            {["A", "B", "C", "D/F"].map((g) => (
              <ChipBtn key={g} on={st.grades.includes(g)} onClick={() => set({ grades: flip(st.grades, g) })}>{g} range</ChipBtn>
            ))}
          </div>
        </section>

        <section>
          <h4 className="label mb-2">Model lean</h4>
          <Segmented
            size="sm"
            value={st.lean}
            onChange={(v) => set({ lean: v })}
            options={[{ value: "any", label: "Any" }, { value: "over", label: "Over" }, { value: "under", label: "Under" }]}
          />
        </section>

        <section className="flex items-center justify-between gap-4">
          <div>
            <h4 className="text-sm text-ink">Teammate out tonight</h4>
            <p className="text-xs text-ink-3">A rotation teammate missed his team's latest games. Not an official injury status.</p>
          </div>
          <Toggle label="Teammate out tonight" checked={st.teammateOut} onChange={(v) => set({ teammateOut: v })} />
        </section>
      </div>
    </Sheet>
  );
}

/** Pick games from every upcoming game, grouped by day in your time zone. Applies on "Show games". */
export function GamesSheet({ slate }: { slate: Slate }) {
  const open = useUi((s) => s.sheet === "games");
  const close = useUi((s) => s.close);
  const setGames = useFeed((s) => s.setGames);
  const sched = useSchedule(slate);
  const tz = useTimeZone();
  const [draft, setDraft] = useState<Set<string>>(new Set());
  // Start from what the board shows each time the sheet opens.
  useEffect(() => { if (open) setDraft(new Set(sched.gameIds)); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = sched.all.length;
  const allOn = draft.size === total;
  const toggle = (ids: string[], on: boolean) => setDraft((d) => {
    const next = new Set(d);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    return next;
  });
  const byDay = useMemo(() => {
    const m = new Map<string, Slate["games"]>();
    for (const g of sched.all) {
      const k = localDay(g.startsAt, tz);
      m.set(k, [...(m.get(k) ?? []), g]);
    }
    return [...m.values()];
  }, [sched.all, tz]);
  const apply = () => { setGames([...draft]); close(); };
  const time = (iso: string) => new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", timeZone: tz }).format(new Date(iso)).toUpperCase();

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Games"
      footer={
        <Button size="lg" variant="primary" className="w-full" disabled={!draft.size} onClick={apply}>
          {!draft.size ? "Pick at least one game" : allOn ? "Show all games" : `Show ${draft.size} game${draft.size === 1 ? "" : "s"}`}
        </Button>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-2">
        <Button size="lg" disabled={!draft.size} onClick={() => setDraft(new Set())}>Clear all</Button>
        <Button size="lg" disabled={allOn} onClick={() => setDraft(new Set(sched.all.map((g) => g.id)))}>Select all</Button>
      </div>
      {byDay.map((list) => {
        const ids = list.map((g) => g.id);
        const dayOn = ids.every((id) => draft.has(id));
        return (
          <section key={ids[0]} className="mb-5">
            <div className="mb-2 flex items-baseline justify-between px-1">
              <h4 className="text-sm text-ink-3">{dayHeading(list[0].startsAt, tz)}</h4>
              <button onClick={() => toggle(ids, !dayOn)} className="text-xs text-ink-3 hover:text-accent">
                {dayOn ? "Clear day" : "Select day"}
              </button>
            </div>
            <ul className="overflow-hidden rounded-[10px] bg-card-2">
              {list.map((g) => {
                const on = draft.has(g.id);
                const away = slate.teams[g.awayId], home = slate.teams[g.homeId];
                return (
                  <li key={g.id} className="border-b border-line last:border-b-0">
                    <button
                      onClick={() => toggle([g.id], !on)}
                      aria-pressed={on}
                      className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-card-3"
                    >
                      <span className={cn("w-5 shrink-0", on ? "text-accent" : "text-transparent")}><Check size={18} strokeWidth={2.5} /></span>
                      <span className={cn("flex shrink-0 items-center gap-1", !on && "opacity-50")}>
                        <TeamLogo team={away} size={22} />
                        <TeamLogo team={home} size={22} />
                      </span>
                      <span className={cn("min-w-0 flex-1 text-[15px] leading-5", on ? "text-ink" : "text-ink-3")}>
                        <span className="block truncate">{away.city} {away.name}</span>
                        <span className="block truncate">{home.city} {home.name}</span>
                      </span>
                      <WeatherChip weather={g.weather} />
                      <span className="shrink-0 text-sm text-ink-3">{hasStarted(Date.parse(g.startsAt), Date.now()) ? "Started" : time(g.startsAt)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </Sheet>
  );
}

export function CheatSheet({ slate }: { slate: Slate }) {
  const open = useUi((s) => s.sheet === "cheatsheet");
  const close = useUi((s) => s.close);
  const nav = useNavigate();
  const sport = useAdapter().sport;
  const { byId, visible } = useMarkets();
  const { gameIds } = useSchedule(slate);
  const sections = useMemo(() => {
    const vis = new Set(visible.map((m) => m.id));
    const pool = slate.props.filter((p) => gameIds.has(p.gameId) && vis.has(p.marketId) && byId[p.marketId].kind === "ou" && !byId[p.marketId].noValue && pickable(byId[p.marketId], p.line));
    const top = (list: typeof pool, n = 5) => {
      const seen = new Set<string>();
      return list.filter((p) => (seen.has(p.playerId) ? false : (seen.add(p.playerId), true))).slice(0, n);
    };
    return [
      { title: "Best overs", sub: "Form and matchup push the over, 6+ hits in L10", items: top(pool.filter((p) => p.lean === "over" && p.hits >= 6).sort((a, b) => b.edge - a.edge)) },
      { title: "Best unders", sub: "Form and matchup push the under, 4 or fewer hits", items: top(pool.filter((p) => p.lean === "under" && p.hits <= 4).sort((a, b) => a.edge - b.edge)) },
      { title: "Hot streaks", sub: "8+ overs in the last 10", items: top(pool.filter((p) => p.hits >= 8).sort((a, b) => b.hits - a.hits || b.edge - a.edge)) },
      { title: "Softest matchups", sub: "Opponent ranks bottom five against the position", items: top(pool.filter((p) => p.oppRank >= 26).sort((a, b) => b.oppRank - a.oppRank || b.edge - a.edge)) },
    ];
  }, [slate, byId, visible, gameIds]);

  return (
    <Sheet open={open} onClose={close} size="lg" title="Cheat sheet" subtitle="Where the model and recent form agree, across the slate.">
      <div className="space-y-6">
        {sections.map((s) => (
          <section key={s.title}>
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h4 className="text-base text-ink">{s.title}</h4>
              <span className="text-xs text-ink-3">{s.sub}</span>
            </div>
            {s.items.length ? (
              <ul className="overflow-hidden rounded-md border border-line">
                {s.items.map((p) => {
                  const pl = slate.players[p.playerId];
                  const m = byId[p.marketId];
                  return (
                    <li key={p.id}>
                      <button
                        onClick={() => { close(); nav(playerHref(sport, pl, { market: p.marketId, line: p.line, game: p.gameId })); }}
                        className="flex w-full items-center gap-3 border-b border-line bg-card px-3 py-2.5 text-left last:border-b-0 hover:bg-card-2"
                      >
                        <PlayerFace player={pl} team={slate.teams[pl.teamId]} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-ink">{pl.name}</span>
                          <span className="block text-xs text-ink-3">
                            <Num>{formatLine(p.line)}</Num> {m.label} · proj <Num>{p.projection.toFixed(1)}</Num> · {p.hits}/10
                          </span>
                        </span>
                        <span className={cn("text-right text-sm", p.edge > 0 ? "text-pos" : "text-neg")}>
                          <Num>{`${Math.round((p.edge > 0 ? p.pOver : 1 - p.pOver) * 100)}%`}</Num>
                          <span className="block text-[10px] text-ink-3">{p.edge > 0 ? "over" : "under"}</span>
                        </span>
                        <GradeBadge grade={gradeOf(p, p.edge > 0 ? "over" : "under")} />
                        <span className="hidden sm:inline-flex"><LeanTag lean={p.lean} /></span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="rounded-md border border-dashed border-line-2 px-3 py-4 text-sm text-ink-3">Nothing qualifies right now.</p>
            )}
          </section>
        ))}
      </div>
    </Sheet>
  );
}
