import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { Avatar, Button, GradeBadge, LeanTag, Num, Segmented } from "@/components/ui";
import { useFeed, type SortKey } from "@/store/feed";
import { useUi } from "@/store/ui";
import { useMarkets } from "@/data/hooks";
import { useTimeZone } from "@/store/settings";
import { cn } from "@/lib/cn";
import { formatLine, tipOff, shortDate } from "@/lib/format";
import type { Slate } from "@/data/types";

const SORTS: { value: SortKey; label: string; hint: string }[] = [
  { value: "edge", label: "Strongest lean", hint: "Projection furthest from the season hit rate" },
  { value: "hit", label: "L10 hit rate", hint: "Most overs in the last 10" },
  { value: "grade", label: "Matchup grade", hint: "Softest defence first" },
  { value: "odds", label: "Over odds", hint: "Longest fair over price first" },
  { value: "time", label: "Tip-off", hint: "Earliest game first" },
  { value: "name", label: "Player name", hint: "A to Z" },
];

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
              className="flex w-full items-center gap-3 rounded-md px-2 py-3 text-left hover:bg-card-2"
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

export function FilterSheet({ count }: { count: number }) {
  const open = useUi((s) => s.sheet === "filter");
  const close = useUi((s) => s.close);
  const { minHits, grades, lean, setFilter, resetFilters } = useFeed();
  const groups = ["A", "B", "C", "D/F"];
  return (
    <Sheet
      open={open}
      onClose={close}
      title="Filter"
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" onClick={resetFilters}>Clear all</Button>
          <Button size="lg" variant="primary" onClick={close}>Show {count} props</Button>
        </div>
      }
    >
      <div className="space-y-6 pt-1">
        <section>
          <h4 className="label mb-2.5">L10 hit rate, at least</h4>
          <Segmented
            value={String(minHits)}
            onChange={(v) => setFilter({ minHits: Number(v) })}
            options={[0, 5, 6, 7, 8].map((n) => ({ value: String(n), label: n ? `${n}/10` : "Any" }))}
          />
        </section>
        <section>
          <h4 className="label mb-2.5">Matchup grade</h4>
          <div className="flex flex-wrap gap-2">
            {groups.map((g) => {
              const on = grades.includes(g);
              return (
                <button
                  key={g}
                  onClick={() => setFilter({ grades: on ? grades.filter((x) => x !== g) : [...grades, g] })}
                  className={cn(
                    "h-9 rounded-md border px-4 text-sm transition-colors",
                    on ? "border-transparent bg-ink text-bg" : "border-line bg-card text-ink-2 hover:border-line-2",
                  )}
                >
                  {g} range
                </button>
              );
            })}
          </div>
        </section>
        <section>
          <h4 className="label mb-2.5">Model lean</h4>
          <Segmented
            value={lean}
            onChange={(v) => setFilter({ lean: v })}
            options={[
              { value: "any", label: "Any" },
              { value: "over", label: "Over" },
              { value: "under", label: "Under" },
            ]}
          />
        </section>
      </div>
    </Sheet>
  );
}

export function GamesSheet({ slate }: { slate: Slate }) {
  const open = useUi((s) => s.sheet === "games");
  const close = useUi((s) => s.close);
  const { games, setGames } = useFeed();
  const tz = useTimeZone();
  const all = games.length === 0;
  const toggle = (id: string) => {
    const base = all ? [] : games;
    const next = base.includes(id) ? base.filter((g) => g !== id) : [...base, id];
    setGames(next.length === slate.games.length ? [] : next);
  };
  const byDay = useMemo(() => {
    const m = new Map<string, typeof slate.games>();
    for (const g of slate.games) {
      const k = shortDate(g.startsAt, tz);
      m.set(k, [...(m.get(k) ?? []), g]);
    }
    return [...m.entries()];
  }, [slate, tz]);
  return (
    <Sheet
      open={open}
      onClose={close}
      title="Games"
      subtitle={all ? `All ${slate.games.length} games` : `${games.length} of ${slate.games.length} selected`}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" onClick={() => setGames([])}>All games</Button>
          <Button size="lg" variant="primary" onClick={close}>Done</Button>
        </div>
      }
    >
      {byDay.map(([day, list]) => (
        <section key={day} className="mb-4">
          <h4 className="label mb-1.5">{day}</h4>
          <ul>
            {list.map((g) => {
              const on = all || games.includes(g.id);
              return (
                <li key={g.id}>
                  <button onClick={() => toggle(g.id)} className="flex w-full items-center gap-3 border-b border-line py-3 text-left last:border-b-0">
                    <span
                      className={cn(
                        "flex h-5 w-5 items-center justify-center rounded-[5px] border transition-colors",
                        on ? "border-accent bg-accent text-accent-ink" : "border-line-2",
                      )}
                    >
                      {on && <Check size={13} strokeWidth={3} />}
                    </span>
                    <span className="flex-1 text-base text-ink">
                      {slate.teams[g.awayId].abbr} <span className="text-ink-3">@</span> {slate.teams[g.homeId].abbr}
                    </span>
                    <span className="text-sm text-ink-3">{tipOff(g.startsAt, tz)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </Sheet>
  );
}

export function CheatSheet({ slate }: { slate: Slate }) {
  const open = useUi((s) => s.sheet === "cheatsheet");
  const close = useUi((s) => s.close);
  const nav = useNavigate();
  const { byId, visible } = useMarkets();
  const sections = useMemo(() => {
    const vis = new Set(visible.map((m) => m.id));
    const pool = slate.props.filter((p) => vis.has(p.marketId) && byId[p.marketId].kind === "ou");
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
  }, [slate, byId, visible]);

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
                        onClick={() => { close(); nav(`/player/${pl.id}?market=${p.marketId}`); }}
                        className="flex w-full items-center gap-3 border-b border-line bg-card px-3 py-2.5 text-left last:border-b-0 hover:bg-card-2"
                      >
                        <Avatar name={pl.name} team={slate.teams[pl.teamId].abbr} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-ink">{pl.name}</span>
                          <span className="block text-xs text-ink-3">
                            <Num>{formatLine(p.line)}</Num> {m.label} · proj <Num>{String(p.projection)}</Num> · {p.hits}/10
                          </span>
                        </span>
                        <span className={cn("text-right text-sm", p.edge > 0 ? "text-pos" : "text-neg")}>
                          <Num>{`${Math.round((p.edge > 0 ? p.pOver : 1 - p.pOver) * 100)}%`}</Num>
                          <span className="block text-[10px] text-ink-3">{p.edge > 0 ? "over" : "under"}</span>
                        </span>
                        <GradeBadge grade={p.grade} />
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
