import { useEffect, useMemo, useState, type ReactNode } from "react";
import { StatWeb, type WebAxis } from "@/features/common/StatWeb";
import { cn } from "@/lib/cn";

export interface DvpWebRow { team: string; stats: Record<string, { allowed: number; rank: number } | undefined> }

/**
 * One defence's stat web on a DvP page: tap stats to put them on the web, pick a team (or tap its row in
 * the table). Further out on the web is softer; each spoke shows the rank and how far from league average.
 */
export function DvpWeb({ title, rows, team, teams, onTeam, stats, defaults, pct }: {
  title: ReactNode;
  rows: DvpWebRow[];
  team: string;
  teams: { id: string; label: string }[];
  onTeam: (id: string) => void;
  stats: { key: string; label: string; long?: string }[];
  /** Stats on the web to begin with. */
  defaults: string[];
  /** Stats shown as percentages. */
  pct?: string[];
}) {
  const keys = stats.map((s) => s.key).join(",");
  const [picked, setPicked] = useState<string[]>(defaults);
  // A new set of stats (another position) starts again from its defaults.
  useEffect(() => { setPicked(defaults); }, [keys]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = picked.filter((k) => stats.some((s) => s.key === k));
  const n = rows.length;
  const avg = useMemo(() => Object.fromEntries(stats.map((s) => {
    const xs = rows.map((r) => r.stats[s.key]?.allowed).filter((x): x is number => x != null);
    return [s.key, xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)];
  })), [rows, stats]);
  const row = rows.find((r) => r.team === team);
  if (!row) return null;
  const axes: WebAxis[] = on.flatMap((k) => {
    const c = row.stats[k];
    const s = stats.find((x) => x.key === k)!;
    if (!c) return [];
    return [{ key: k, label: s.long ?? s.label, fmt: pct?.includes(k) ? "pct" : "dec", def: c.allowed, defRank: c.rank, defPct: ((c.rank - 1) / Math.max(1, n - 1)) * 100, vsLeague: avg[k] ? c.allowed / avg[k] - 1 : 0 }];
  });
  return (
    <section className="mt-8 border-t border-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4">
        <h2 className="flex items-center gap-2 text-lg text-ink">{title}</h2>
        <select aria-label="Team" value={team} onChange={(e) => onTeam(e.target.value)} className="h-8 rounded-[6px] border border-line-2 bg-card px-2 text-xs text-ink outline-none">
          {teams.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 px-4 pb-3">
        {stats.map((s) => {
          const sel = on.includes(s.key);
          return (
            <button key={s.key} aria-pressed={sel}
              onClick={() => setPicked(sel ? on.filter((k) => k !== s.key) : [...on, s.key])}
              className={cn("h-7 rounded-[6px] border px-2 text-[11px]", sel ? "border-def bg-def-soft text-def" : "border-line text-ink-3 hover:text-ink-2")}>
              {s.label}
            </button>
          );
        })}
      </div>
      {axes.length ? (
        <StatWeb axes={axes} teams={n} note="Tap stats to put them on the web, and a row or the menu for another team. % is against league average." />
      ) : <p className="px-4 pb-4 text-sm text-ink-3">Tap a stat to start the web.</p>}
    </section>
  );
}
