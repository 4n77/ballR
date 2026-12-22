import { useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { Button, Num } from "@/components/ui";
import { PlayerFace } from "@/components/media";
import { cn } from "@/lib/cn";
import { applyFilter, RANGES, type GameFilter, type RestKey, type Tier } from "@/stats/engine";
import { VENUES } from "@/data/adapters/nba/teams";
import { useAdapter } from "@/data/hooks";
import { useView } from "./view";
import { sportUi } from "@/data/sportUi";
import { nflVenues } from "@/data/adapters/nfl/snapshot";

/** Every game filter in one sheet, with a live count of the games that match. */
export function FilterSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const v = useView();
  const adapter = useAdapter();
  const f = v.filter;
  const set = v.patch;
  const ui = sportUi(v.sport);
  const nfl = v.sport === "nfl";
  const count = useMemo(() => applyFilter(v.data.games, f, v), [v, f]);
  // Arenas he has played in, tonight's first, then most games.
  const venues = useMemo(() => {
    const n = new Map<string, number>();
    for (const g of v.data.games) n.set(g.venue, (n.get(g.venue) ?? 0) + 1);
    return [...n].map(([id, c]) => ({ id, n: c }))
      .sort((a, b) => Number(b.id === v.data.game.homeId) - Number(a.id === v.data.game.homeId) || b.n - a.n);
  }, [v.data.games, v.data.game.homeId]);
  const venueName = (id: string) => (nfl ? nflVenues[id] : VENUES[id]) ?? `${v.teams[id]?.abbr ?? id} ${ui.venue}`;
  const teamIds = Object.keys(v.teams).sort((a, b) => v.teams[a].abbr.localeCompare(v.teams[b].abbr));
  const mates = v.data.teammates.filter((id) => v.players[id]?.teamId === v.data.player.teamId).slice(0, 14);
  const others = v.data.teammates.filter((id) => v.players[id] && v.players[id].teamId !== v.data.player.teamId).slice(0, 6);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="lg"
      title="Filter games"
      subtitle={`${v.data.player.name} · ${v.market.label}`}
      footer={
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1 text-sm leading-tight text-ink">
            <Num>{`${count.games.length} of ${count.pool.length}`}</Num> <br className="sm:hidden" /><span className="text-ink-3">games match</span>
          </div>
          <Button variant="ghost" onClick={v.reset}>Reset all</Button>
          <Button variant="primary" onClick={onClose}>Show games</Button>
        </div>
      }
    >
      <Group title="Timeframe">
        <Chips
          value={[f.range]}
          options={[...RANGES, { value: "custom", label: "Dates" }]}
          onPick={(r) => set({ range: r as GameFilter["range"] })}
        />
        {f.range === "custom" && (
          <div className="mt-2 flex items-center gap-2">
            <DateInput label="From" value={f.from} onChange={(from) => set({ from })} />
            <span className="text-ink-3">to</span>
            <DateInput label="To" value={f.to} onChange={(to) => set({ to })} />
          </div>
        )}
        <Row label="Season type">
          <Chips value={[f.seasonType ?? "any"]} options={[{ value: "any", label: "Any" }, { value: "regular", label: "Regular" }, { value: "post", label: "Postseason" }]} onPick={(x) => set({ seasonType: x === "any" ? null : (x as "regular" | "post") })} />
        </Row>
      </Group>

      <Group title="Opponent">
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip on={f.opp === v.tonightOpp} onClick={() => set({ opp: f.opp === v.tonightOpp ? null : v.tonightOpp })}>
            H2H v {v.teams[v.tonightOpp]?.abbr}
          </Chip>
          <select
            aria-label="Specific opponent"
            value={f.opp ?? ""}
            onChange={(e) => set({ opp: e.target.value || null })}
            className="h-8 rounded-[6px] border border-line-2 bg-card px-2 text-xs text-ink outline-none"
          >
            <option value="">Any team</option>
            {teamIds.map((id) => <option key={id} value={id}>{v.teams[id].abbr} {v.teams[id].name}</option>)}
          </select>
        </div>
        <Row label={`Defence tier v ${adapter.positionNames[v.data.player.position] ?? v.data.player.position} (${v.statLabel(v.market.primaryStat)})`}>
          <Chips
            multi
            value={f.tiers}
            options={[{ value: "tough", label: "Tough 1-10" }, { value: "solid", label: "Middle 11-20" }, { value: "soft", label: "Soft 21-30" }]}
            onPick={(t) => set({ tiers: toggle(f.tiers, t as Tier) })}
          />
        </Row>
      </Group>

      <Group title="Game">
        <Row label="Home / away">
          <Chips value={[f.location ?? "any"]} options={[{ value: "any", label: "Any" }, { value: "home", label: "Home" }, { value: "away", label: "Away" }]} onPick={(x) => set({ location: x === "any" ? null : (x as "home" | "away") })} />
        </Row>
        <Row label={nfl ? "Week" : "Rest"}>
          <Chips multi value={f.rest} options={ui.rest.map((r) => ({ value: r.key, label: r.label }))} onPick={(x) => set({ rest: toggle(f.rest, x as RestKey) })} />
        </Row>
        <Row label={ui.start}>
          <Chips value={[f.tip ?? "any"]} options={[{ value: "any", label: "Any" }, { value: "day", label: nfl ? "Day (before 5pm ET)" : "Day (before 5pm)" }, { value: "night", label: ui.night }]} onPick={(x) => set({ tip: x === "any" ? null : (x as "day" | "night") })} />
        </Row>
        <Row label={nfl ? "Stadium" : "Arena"}>
          <select
            value={f.venue ?? ""}
            onChange={(e) => set({ venue: e.target.value || null })}
            className="h-9 w-full max-w-xs rounded-[6px] border border-line-2 bg-card px-2.5 text-sm text-ink"
          >
            <option value="">Any {ui.venue}</option>
            {venues.map(({ id, n }) => (
              <option key={id} value={id}>{venueName(id)}{id === v.data.game.homeId ? (nfl ? " (this week)" : " (tonight)") : ""} · {n} g</option>
            ))}
          </select>
        </Row>
        <Row label="Result">
          <Chips value={[f.result ?? "any"]} options={[{ value: "any", label: "Any" }, { value: "W", label: "Wins" }, { value: "L", label: "Losses" }]} onPick={(x) => set({ result: x === "any" ? null : (x as "W" | "L") })} />
        </Row>
        <Row label="Margin">
          <Chips value={[f.margin ?? "any"]} options={[{ value: "any", label: "Any" }, { value: "close", label: "Within 10" }, { value: "blowout", label: "Blowout 15+" }]} onPick={(x) => set({ margin: x === "any" ? null : (x as "close" | "blowout") })} />
        </Row>
      </Group>

      <Group title="Betting market" note="Closing game lines from the data source. Games without a line drop out when these are set.">
        <Row label="Game total">
          <MinMax min={f.totalMin} max={f.totalMax} onChange={(a, b) => set({ totalMin: a, totalMax: b })} step={0.5} />
        </Row>
        <Row label="Team">
          <Chips value={[f.fav ?? "any"]} options={[{ value: "any", label: "Any" }, { value: "fav", label: "Favoured" }, { value: "dog", label: "Underdog" }]} onPick={(x) => set({ fav: x === "any" ? null : (x as "fav" | "dog") })} />
        </Row>
        <Row label="Team spread (negative = favoured)">
          <MinMax min={f.spreadMin} max={f.spreadMax} onChange={(a, b) => set({ spreadMin: a, spreadMax: b })} step={0.5} />
        </Row>
      </Group>

      <Group title="Role">
        <Row label="Started">
          <Chips value={[f.role ?? "any"]} options={[{ value: "any", label: "Any" }, { value: "starter", label: "Starter" }, { value: "bench", label: "Bench" }]} onPick={(x) => set({ role: x === "any" ? null : (x as "starter" | "bench") })} />
        </Row>
        <Row label={nfl ? "Snap share %" : "Minutes"}>
          <MinMax min={f.minutes?.[0] ?? null} max={f.minutes?.[1] ?? null} onChange={(a, b) => set({ minutes: a === null && b === null ? null : [a ?? 0, b ?? (nfl ? 100 : 99)] })} />
        </Row>
        {!nfl && <Row label="Usage %">
          <MinMax min={f.usage?.[0] ?? null} max={f.usage?.[1] ?? null} onChange={(a, b) => set({ usage: a === null && b === null ? null : [a ?? 0, b ?? 100] })} />
        </Row>}
      </Group>

      <Group title="Stat thresholds" note="Games where he reached these numbers.">
        <Thresholds />
      </Group>

      <Group title="Teammates" note="With needs every one picked to play. Without needs every one picked to sit.">
        <ul className="divide-y divide-line rounded-md border border-line">
          {[...mates, ...others].map((id) => {
            const p = v.players[id];
            const state = f.with.includes(id) ? "with" : f.without.includes(id) ? "without" : "any";
            return (
              <li key={id} className="flex items-center gap-2.5 px-3 py-2">
                <PlayerFace player={p} team={v.teams[p.teamId]} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-ink">{p.name}</div>
                  {p.teamId !== v.data.player.teamId && <div className="text-[11px] text-ink-3">Former teammate, now {v.teams[p.teamId]?.abbr}</div>}
                </div>
                <div className="inline-flex rounded-md border border-line bg-card p-0.5">
                  {(["any", "with", "without"] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => set({ with: s === "with" ? [...f.with.filter((x) => x !== id), id] : f.with.filter((x) => x !== id), without: s === "without" ? [...f.without.filter((x) => x !== id), id] : f.without.filter((x) => x !== id) })}
                      className={cn("h-7 rounded-[5px] px-2 text-[11px] capitalize", state === s ? "bg-card-3 text-ink" : "text-ink-3 hover:text-ink-2")}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </Group>
    </Sheet>
  );
}

const toggle = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-line py-4 first:pt-1 last:border-b-0">
      <h3 className="text-sm text-ink">{title}</h3>
      {note && <p className="mt-0.5 text-xs text-ink-3">{note}</p>}
      <div className="mt-2.5 space-y-3">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-xs text-ink-3">{label}</div>
      {children}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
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

function Chips({ value, options, onPick, multi }: { value: string[]; options: { value: string; label: string }[]; onPick: (v: string) => void; multi?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5" role={multi ? "group" : "radiogroup"}>
      {options.map((o) => <Chip key={o.value} on={value.includes(o.value)} onClick={() => onPick(o.value)}>{o.label}</Chip>)}
    </div>
  );
}

function NumberInput({ value, onChange, label, step = 1 }: { value: number | null; onChange: (n: number | null) => void; label: string; step?: number }) {
  return (
    <input
      type="number"
      inputMode="decimal"
      step={step}
      aria-label={label}
      placeholder={label}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      className="h-8 w-24 rounded-[6px] border border-line-2 bg-card px-2 text-xs text-ink outline-none placeholder:text-ink-3 focus:border-accent"
    />
  );
}

function MinMax({ min, max, onChange, step }: { min: number | null; max: number | null; onChange: (a: number | null, b: number | null) => void; step?: number }) {
  return (
    <div className="flex items-center gap-2">
      <NumberInput label="Min" value={min} onChange={(a) => onChange(a, max)} step={step} />
      <span className="text-xs text-ink-3">to</span>
      <NumberInput label="Max" value={max} onChange={(b) => onChange(min, b)} step={step} />
      {(min !== null || max !== null) && (
        <button onClick={() => onChange(null, null)} aria-label="Clear" className="text-ink-3 hover:text-ink"><X size={14} /></button>
      )}
    </div>
  );
}

function DateInput({ label, value, onChange }: { label: string; value?: string; onChange: (v: string | undefined) => void }) {
  return (
    <input
      type="date"
      aria-label={label}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || undefined)}
      className="h-8 rounded-[6px] border border-line-2 bg-card px-2 text-xs text-ink outline-none focus:border-accent"
    />
  );
}

function Thresholds() {
  const v = useView();
  const adapter = useAdapter();
  const f = v.filter;
  const [stat, setStat] = useState(v.market.primaryStat);
  const keys = [...adapter.stats.map((s) => s.key), ...sportUi(v.sport).thresholdKeys].filter((k, i, a) => a.indexOf(k) === i);
  const update = (i: number, p: Partial<GameFilter["thresholds"][number]>) =>
    v.patch({ thresholds: f.thresholds.map((t, j) => (j === i ? { ...t, ...p } : t)) });
  return (
    <div className="space-y-2">
      {f.thresholds.map((t, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <span className="w-14 text-xs text-ink">{v.statLabel(t.stat)}</span>
          <MinMax min={t.min} max={t.max} onChange={(min, max) => update(i, { min, max })} />
          <button onClick={() => v.patch({ thresholds: f.thresholds.filter((_, j) => j !== i) })} className="text-xs text-ink-3 hover:text-ink">Remove</button>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <select aria-label="Stat" value={stat} onChange={(e) => setStat(e.target.value)} className="h-8 rounded-[6px] border border-line-2 bg-card px-2 text-xs text-ink outline-none">
          {keys.map((k) => <option key={k} value={k}>{v.statLabel(k)}</option>)}
        </select>
        <button
          onClick={() => v.patch({ thresholds: [...f.thresholds, { stat, min: null, max: null }] })}
          className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-dashed border-line-2 px-2.5 text-xs text-ink-2 hover:text-ink"
        >
          <Plus size={13} /> Add threshold
        </button>
      </div>
    </div>
  );
}
