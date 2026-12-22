import { useMemo } from "react";
import { Sheet } from "@/components/Sheet";
import { Button, Num } from "@/components/ui";
import { cn } from "@/lib/cn";
import { POSITIONS, RANGES, REST, applyFilter, type RestKey, type Tier } from "@/data/soccer/analysis";
import { Face } from "../common";
import { useSv } from "./view";
import { label } from "./Sections";

/** Every game filter in one sheet, with a live count of the games that match. */
export function SoccerFilterSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const v = useSv();
  const f = v.filter;
  const set = v.patch;
  const count = useMemo(() => applyFilter(v.all, f, v.ctx), [v.all, v.ctx, f]);
  // Grounds he has played at, the next match's first.
  const grounds = useMemo(() => {
    const n = new Map<number, number>();
    for (const g of v.all) { const k = g.home ? g.team : g.opp; n.set(k, (n.get(k) ?? 0) + 1); }
    return [...n].sort((a, b) => Number(b[0] === v.next?.h) - Number(a[0] === v.next?.h) || b[1] - a[1]);
  }, [v.all, v.next]);
  const opps = useMemo(() => [...new Set(v.all.map((g) => g.opp))].sort((a, b) => v.asTeam(a).name.localeCompare(v.asTeam(b).name)), [v]);
  // Teammates by minutes shared with him this season; injured ones first.
  const mates = useMemo(() => {
    const shared = new Map<number, number>();
    for (const g of v.all) if (g.team === v.team) for (const id of g.mates) shared.set(id, (shared.get(id) ?? 0) + 1);
    return [...shared]
      .filter(([id]) => v.w.players.get(id)?.team === v.team)
      .sort((a, b) => Number(!!v.w.players.get(b[0])?.inj) - Number(!!v.w.players.get(a[0])?.inj) || b[1] - a[1])
      .slice(0, 18)
      .map(([id, n]) => ({ id, n }));
  }, [v]);
  const posName = POSITIONS.find((p) => p.key === v.pos)?.plural ?? "players";

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="lg"
      title="Filter games"
      subtitle={`${v.player?.name ?? ""} · ${v.stat.label}`}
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
        <Chips value={[f.range]} options={RANGES.map((r) => ({ value: r.value, label: r.label }))} onPick={(r) => set({ range: r as typeof f.range })} />
        <Row label="Competition">
          <Chips value={[f.comp ?? "any"]} options={[{ value: "any", label: "All" }, { value: "league", label: "League" }, { value: "europe", label: "Europe" }]} onPick={(x) => set({ comp: x === "any" ? null : (x as "league" | "europe") })} />
        </Row>
      </Group>

      <Group title="Opponent">
        <div className="flex flex-wrap items-center gap-1.5">
          {v.nextOpp != null && (
            <Chip on={f.opp === v.nextOpp} onClick={() => set({ opp: f.opp === v.nextOpp ? null : v.nextOpp })}>H2H v {v.asTeam(v.nextOpp).abbr}</Chip>
          )}
          <select aria-label="Specific opponent" value={f.opp ?? ""} onChange={(e) => set({ opp: e.target.value ? Number(e.target.value) : null })}
            className="h-8 rounded-[6px] border border-line-2 bg-card px-2 text-xs text-ink outline-none">
            <option value="">Any team</option>
            {opps.map((id) => <option key={id} value={id}>{v.asTeam(id).name}</option>)}
          </select>
        </div>
        <Row label={`Defence v ${posName} (${v.stat.label.toLowerCase()}), by thirds of that competition's table`}>
          <Chips multi value={f.tiers} options={[{ value: "tough", label: "Tough" }, { value: "middle", label: "Middle" }, { value: "soft", label: "Soft" }]} onPick={(t) => set({ tiers: toggle(f.tiers, t as Tier) })} />
        </Row>
      </Group>

      <Group title="Match">
        <Row label="Home / away">
          <Chips value={[f.location ?? "any"]} options={[{ value: "any", label: "Any" }, { value: "home", label: "Home" }, { value: "away", label: "Away" }]} onPick={(x) => set({ location: x === "any" ? null : (x as "home" | "away") })} />
        </Row>
        <Row label="Ground">
          <select value={f.ground ?? ""} onChange={(e) => set({ ground: e.target.value ? Number(e.target.value) : null })}
            className="h-9 w-full max-w-xs rounded-[6px] border border-line-2 bg-card px-2.5 text-sm text-ink">
            <option value="">Any ground</option>
            {grounds.map(([id, n]) => <option key={id} value={id}>{v.asTeam(id).name}'s ground{id === v.next?.h ? " (next)" : ""} · {n} g</option>)}
          </select>
        </Row>
        <Row label="Rest since his club's last match">
          <Chips multi value={f.rest} options={REST.map((r) => ({ value: r.value, label: r.label }))} onPick={(x) => set({ rest: toggle(f.rest, x as RestKey) })} />
        </Row>
        <Row label="Kick-off, local time">
          <Chips value={[f.ko ?? "any"]} options={[{ value: "any", label: "Any" }, { value: "day", label: "Day (before 5pm)" }, { value: "night", label: "Night" }]} onPick={(x) => set({ ko: x === "any" ? null : (x as "day" | "night") })} />
        </Row>
        <Row label="Result">
          <Chips value={[f.result ?? "any"]} options={[{ value: "any", label: "Any" }, { value: "W", label: "Wins" }, { value: "D", label: "Draws" }, { value: "L", label: "Losses" }]} onPick={(x) => set({ result: x === "any" ? null : (x as "W" | "D" | "L") })} />
        </Row>
      </Group>

      <Group title="Role">
        <Row label="Started">
          <Chips value={[f.role ?? "any"]} options={[{ value: "any", label: "Any" }, { value: "start", label: "Started" }, { value: "sub", label: "Off the bench" }]} onPick={(x) => set({ role: x === "any" ? null : (x as "start" | "sub") })} />
        </Row>
        <Row label="Minutes played">
          <Chips value={[String(f.minMin ?? "any")]} options={[{ value: "any", label: "Any" }, { value: "45", label: "45+" }, { value: "60", label: "60+" }, { value: "75", label: "75+" }, { value: "90", label: "90" }]} onPick={(x) => set({ minMin: x === "any" ? null : Number(x) })} />
        </Row>
      </Group>

      <Group title="Teammates" note="With needs every one picked to have played. Without needs every one picked to have missed the match, counted from when he joined.">
        <ul className="divide-y divide-line rounded-md border border-line">
          {mates.map(({ id, n }) => {
            const p = v.w.players.get(id);
            const state = f.with.includes(id) ? "with" : f.without.includes(id) ? "without" : "any";
            return (
              <li key={id} className="flex items-center gap-2.5 px-3 py-2">
                <Face w={v.w} id={id} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-ink">{p?.name}</div>
                  <div className={cn("truncate text-[11px]", p?.inj ? "text-neg" : "text-ink-3")}>
                    {p?.inj ? label(p.inj) : `${n} games together`}
                  </div>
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
  return <div><div className="mb-1.5 text-xs text-ink-3">{label}</div>{children}</div>;
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={cn("h-8 shrink-0 rounded-[6px] border px-2.5 text-xs transition-colors", on ? "border-accent text-accent" : "border-line-2 text-ink-2 hover:text-ink")}>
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
