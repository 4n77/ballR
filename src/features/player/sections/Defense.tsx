import { useState } from "react";
import { Link } from "react-router-dom";
import { Card, Num, Segmented, Select, Skeleton, StrengthTag, rankText, strengthFromRank } from "@/components/ui";
import { useAdapter, useAsync, useSlate } from "@/data/hooks";
import { ordinal } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { MarketDef, PlayerDetail } from "@/data/types";

export function DefenseSection({ data, market }: { data: PlayerDetail; market: MarketDef }) {
  const adapter = useAdapter();
  const { data: slate } = useSlate();
  const [pos, setPos] = useState(data.player.position);
  const [team, setTeam] = useState(data.opponent.id);
  const [win, setWin] = useState<"szn" | "l10" | "l5">("szn");
  const rows = useAsync(() => adapter.getDefenseVsPosition(team, pos), [team, pos]);
  const radar = useAsync(() => adapter.getDefenseWindow(team, pos, win), [team, pos, win]);
  const teamAbbr = slate?.teams[team]?.abbr ?? team.toUpperCase();
  const teamOptions = Object.values(slate?.teams ?? {})
    .sort((a, b) => a.abbr.localeCompare(b.abbr))
    .map((t) => ({ value: t.id, label: t.abbr }));

  // Put the current market's stat first.
  const sorted = rows.data?.slice().sort((a, b) => (a.stat === market.primaryStat ? -1 : b.stat === market.primaryStat ? 1 : 0));

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
        <h3 className="text-base text-ink">Defence vs position</h3>
        <Link to={`/${adapter.sport}/dvp`} className="text-xs text-accent hover:underline">All 30 teams</Link>
      </div>
      <div className="flex gap-2 px-4 pt-3 pb-3">
        <Select label="Position" value={pos} onChange={setPos} options={adapter.positions.map((p) => ({ value: p, label: p }))} className="w-24" />
        <Select label="Team" value={team} onChange={setTeam} options={teamOptions} className="w-28" />
      </div>

      {sorted ? (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] tracking-wider text-ink-3">
                <th className="py-2.5 pr-2 pl-4 text-left">STAT</th>
                <th className="hidden w-20 py-2.5 sm:table-cell" />
                <th className="px-2 py-2.5 text-right">SZN</th>
                <th className="px-2 py-2.5 text-right">L10</th>
                <th className="px-2 py-2.5 text-right">L5</th>
                <th className="py-2.5 pr-4 pl-2 text-right">STRENGTH</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const on = r.stat === market.primaryStat;
                return (
                  <tr key={r.stat} className={cn("border-t border-line", on && "bg-card-2")}>
                    <td className={cn("relative px-4 py-3", on && "before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-accent")}>
                      <div className="text-ink">{r.label}</div>
                      <div className="text-xs text-ink-3"><Num>{String(r.allowed)}</Num> allowed per game</div>
                    </td>
                    <td className="hidden py-3 sm:table-cell">
                      <div className="h-1.5 w-16 rounded-full bg-card-3">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${(r.rank.szn / 30) * 100}%`, background: r.rank.szn <= 10 ? "var(--neg)" : r.rank.szn <= 15 ? "var(--text-3)" : "var(--pos)" }}
                        />
                      </div>
                    </td>
                    {(["szn", "l10", "l5"] as const).map((k) => (
                      <td key={k} className={cn("px-2 py-3 text-right", rankText(r.rank[k]))}>{ordinal(r.rank[k])}</td>
                    ))}
                    <td className="py-3 pr-4 pl-2 text-right"><StrengthTag value={strengthFromRank(r.rank.szn)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Skeleton className="mx-4 h-64" />
      )}
      <p className="border-t border-line px-4 py-3 text-xs text-ink-3">Totals allowed to all opposing {adapter.positionNames[pos] ?? `${pos}s`} per game. 1st allows the least (toughest), 30th the most (softest).</p>

      <div className="border-t border-line px-4 pt-4 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-2 first-letter:uppercase">{adapter.positionNames[pos] ?? `${pos}s`} against {teamAbbr}, next to league average</p>
          <Segmented size="sm" value={win} onChange={setWin} options={[{ value: "szn", label: "SZN" }, { value: "l10", label: "L10" }, { value: "l5", label: "L5" }]} />
        </div>
        {radar.data ? <Radar values={radar.data} stats={adapter.radarStats} labels={Object.fromEntries(adapter.dvpStats.map((s) => [s.key, s.label]))} /> : <Skeleton className="mt-4 h-64" />}
      </div>
    </Card>
  );
}

function Radar({ values, stats, labels }: { values: Record<string, number>; stats: string[]; labels: Record<string, string> }) {
  const S = 320, C = S / 2, R = 108;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / stats.length;
  const scale = (v: number) => R * Math.min(1, Math.max(0.06, (1 + v - 0.4) / 1.2));
  const pt = (i: number, r: number) => [C + r * Math.cos(ang(i)), C + r * Math.sin(ang(i))] as const;
  const poly = (fn: (i: number) => number) => stats.map((_, i) => pt(i, fn(i)).join(",")).join(" ");

  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto mt-2 block h-auto w-full max-w-[340px]" role="img" aria-label="Defence radar">
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={poly(() => R * f)} fill="none" stroke="var(--line-2)" />
      ))}
      {stats.map((_, i) => {
        const [x, y] = pt(i, R);
        return <line key={i} x1={C} y1={C} x2={x} y2={y} stroke="var(--line)" />;
      })}
      <polygon points={poly(() => scale(0))} fill="none" stroke="var(--text-3)" strokeDasharray="4 4" />
      <polygon points={poly((i) => scale(values[stats[i]] ?? 0))} fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="2" />
      {stats.map((s, i) => {
        const [x, y] = pt(i, scale(values[s] ?? 0));
        return <circle key={s} cx={x} cy={y} r="3.5" fill="var(--accent)" />;
      })}
      {stats.map((s, i) => {
        const [x, y] = pt(i, R + 30);
        const v = values[s] ?? 0;
        return (
          <g key={s}>
            <text x={x} y={y - 3} textAnchor="middle" fontSize="12" fill="var(--text)">{labels[s] ?? s}</text>
            <text x={x} y={y + 12} textAnchor="middle" fontSize="12" fill={v < -0.03 ? "var(--neg)" : v > 0.03 ? "var(--pos)" : "var(--text-3)"}>
              {v > 0 ? "+" : ""}{Math.round(v * 100)}%
            </text>
          </g>
        );
      })}
    </svg>
  );
}
