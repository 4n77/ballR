import { useMemo } from "react";
import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatLine, signed } from "@/lib/format";
import { applyFilter, summarise, type GameFilter } from "@/stats/engine";
import { useView } from "../view";

type Split = { label: string; patch: Partial<GameFilter> };

/** Hit rate background: red under 50%, green over, stronger further from even. */
export function rateBg(rate: number, n: number) {
  if (!n) return undefined;
  const d = Math.min(1, Math.abs(rate - 0.5) * 2);
  const tone = rate >= 0.5 ? "var(--pos)" : "var(--neg)";
  return { background: `color-mix(in srgb, ${tone} ${Math.round(10 + d * 45)}%, transparent)` };
}

/** Every split for the selected market and line. Rows build on the active filters; tap one to apply it. */
export function SplitsSection() {
  const v = useView();
  const { market, line, filter } = v;
  const nfl = v.sport === "nfl";
  const totals = v.data.games.map((g) => g.total).filter((t): t is number => t !== null).sort((a, b) => a - b);
  const midTotal = totals.length ? Math.round(totals[Math.floor(totals.length / 2)] * 2) / 2 : null;

  const groups: { title: string; rows: Split[] }[] = [
    { title: "Venue", rows: [{ label: "Home", patch: { location: "home" } }, { label: "Away", patch: { location: "away" } }] },
    { title: "Result", rows: [{ label: "Wins", patch: { result: "W" } }, { label: "Losses", patch: { result: "L" } }] },
    { title: "Margin", rows: [{ label: "Within 10", patch: { margin: "close" } }, { label: "Blowout 15+", patch: { margin: "blowout" } }] },
    ...(nfl ? [
      { title: "Week", rows: [{ label: "Short week", patch: { rest: ["short"] } }, { label: "Normal week", patch: { rest: ["normal"] } }, { label: "Off a bye", patch: { rest: ["bye"] } }] },
      { title: "Snap share", rows: [{ label: "70%+ of snaps", patch: { minutes: [70, 100] } }, { label: "Under 70%", patch: { minutes: [0, 69.99] } }] },
    ] as { title: string; rows: Split[] }[] : [
      { title: "Rest", rows: [{ label: "Back-to-back", patch: { rest: ["b2b"] } }, { label: "1 day", patch: { rest: ["1"] } }, { label: "2+ days", patch: { rest: ["2+"] } }] },
      { title: "Role", rows: [{ label: "Started", patch: { role: "starter" } }, { label: "Off the bench", patch: { role: "bench" } }] },
      { title: "Minutes", rows: [{ label: "30+ minutes", patch: { minutes: [30, 99] } }, { label: "Under 30", patch: { minutes: [0, 29.99] } }] },
    ] as { title: string; rows: Split[] }[]),
    { title: "Team line", rows: [{ label: "Favoured", patch: { fav: "fav" } }, { label: "Underdog", patch: { fav: "dog" } }] },
    ...(midTotal !== null ? [{ title: "Game total", rows: [{ label: `${formatLine(midTotal)}+`, patch: { totalMin: midTotal } }, { label: `Under ${formatLine(midTotal)}`, patch: { totalMax: midTotal - 0.5 } }] }] : []),
    { title: `Opponent defence v ${v.data.player.position}`, rows: [{ label: "Tough (1-10)", patch: { tiers: ["tough"] } }, { label: "Middle (11-20)", patch: { tiers: ["solid"] } }, { label: "Soft (21-30)", patch: { tiers: ["soft"] } }] },
    { title: "Season", rows: [{ label: "This season", patch: { range: "season" } }, { label: "Last season", patch: { range: "last" } }] },
  ];

  const rows = useMemo(
    () => groups.map((g) => ({
      ...g,
      rows: g.rows.map((r) => {
        const games = applyFilter(v.data.games, { ...filter, ...r.patch }, v).games;
        const active = Object.entries(r.patch).every(([k, val]) => JSON.stringify(filter[k as keyof GameFilter]) === JSON.stringify(val));
        return { ...r, active, sum: summarise(games.map((x) => market.value(x.stats)), line) };
      }),
    })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [v.data.games, filter, market, line, v.oppRank],
  );

  const clear = (p: Partial<GameFilter>): Partial<GameFilter> =>
    Object.fromEntries(Object.keys(p).map((k) => [k, k === "range" ? "l10" : Array.isArray(p[k as keyof GameFilter]) ? [] : null]));

  return (
    <div>
      <p className="px-4 pt-3 pb-2.5 text-xs text-ink-3">
        Over <Num>{formatLine(line)}</Num> {market.short} · tap a row to chart it
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[360px] text-sm">
          <thead>
            <tr className="border-y border-line text-[11px] text-ink-3">
              <th className="py-2 pl-4 text-left font-normal">Split</th>
              <th className="px-2 text-right font-normal">GP</th>
              <th className="px-2 text-right font-normal">Avg</th>
              <th className="px-2 text-right font-normal">Diff</th>
              <th className="pr-4 pl-2 text-right font-normal">Hit</th>
            </tr>
          </thead>
          {rows.map((g) => (
            <tbody key={g.title}>
              <tr><td colSpan={5} className="px-4 pt-4 pb-1.5 text-[11px] tracking-wide text-ink-3 uppercase">{g.title}</td></tr>
              {g.rows.map((r) => (
                <tr
                  key={r.label}
                  onClick={() => v.patch(r.active ? clear(r.patch) : r.patch)}
                  className={cn("cursor-pointer border-b border-line hover:bg-card-2", r.active && "bg-accent-soft")}
                >
                  <td className={cn("py-2.5 pl-4", r.active ? "text-accent" : "text-ink")}>{r.label}</td>
                  <td className="px-2 text-right text-ink-2"><Num>{String(r.sum.n)}</Num></td>
                  <td className="px-2 text-right text-ink"><Num>{r.sum.n ? r.sum.avg.toFixed(1) : "-"}</Num></td>
                  <td className={cn("px-2 text-right", !r.sum.n ? "text-ink-3" : r.sum.diff > 0 ? "text-pos" : r.sum.diff < 0 ? "text-neg" : "text-ink-3")}><Num>{r.sum.n ? signed(r.sum.diff) : "-"}</Num></td>
                  <td className="pr-4 pl-2 text-right">
                    <span className="inline-block min-w-12 rounded-[4px] px-1.5 py-0.5 text-center text-ink" style={rateBg(r.sum.hitRate, r.sum.n)}>
                      <Num>{r.sum.n ? `${Math.round(r.sum.hitRate * 100)}%` : "-"}</Num>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}
