import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Num } from "@/components/ui";
import { TeamLogo } from "@/components/media";
import { cn } from "@/lib/cn";
import { formatLine, shortDate } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import type { GameRecord } from "@/stats/engine";
import { useView } from "../view";
import { sportUi } from "@/data/sportUi";
import { PlayerGameSheet } from "../GameSheet";

type Col = { key: string; label: string; get: (g: GameRecord) => number; fmt?: (g: GameRecord) => string };

/** Every filtered game with every stat. Sort by any column. */
export function GameLogSection() {
  const v = useView();
  const tz = useTimeZone();
  const { market, line } = v;
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: "date", dir: -1 });
  const [open, setOpen] = useState<GameRecord | null>(null);
  const s = (k: string) => (g: GameRecord) => g.stats[k] ?? 0;
  const cols: Col[] = v.sport === "nfl" ? [
    { key: "mkt", label: market.short, get: (g) => market.value(g.stats) },
    ...sportUi("nfl").log,
    { key: "margin", label: "MARGIN", get: (g) => g.margin, fmt: (g) => (g.margin > 0 ? `+${g.margin}` : String(g.margin)) },
  ] : [
    { key: "mkt", label: market.short, get: (g) => market.value(g.stats) },
    { key: "min", label: "MIN", get: (g) => g.minutes },
    { key: "pts", label: "PTS", get: s("pts") },
    { key: "reb", label: "REB", get: s("reb") },
    { key: "ast", label: "AST", get: s("ast") },
    { key: "fg3m", label: "3PM", get: s("fg3m"), fmt: (g) => `${g.stats.fg3m ?? 0}-${g.stats.fg3a ?? 0}` },
    { key: "fgm", label: "FG", get: s("fgm"), fmt: (g) => `${g.stats.fgm ?? 0}-${g.stats.fga ?? 0}` },
    { key: "ftm", label: "FT", get: s("ftm"), fmt: (g) => `${g.stats.ftm ?? 0}-${g.stats.fta ?? 0}` },
    { key: "oreb", label: "OREB", get: s("oreb") },
    { key: "stl", label: "STL", get: s("stl") },
    { key: "blk", label: "BLK", get: s("blk") },
    { key: "tov", label: "TO", get: s("tov") },
    { key: "pf", label: "PF", get: s("pf") },
    { key: "usg", label: "USG%", get: s("usg"), fmt: (g) => (g.stats.usg ?? 0).toFixed(0) },
    { key: "pm", label: "+/-", get: s("pm"), fmt: (g) => { const x = g.stats.pm ?? 0; return x > 0 ? `+${x}` : String(x); } },
    { key: "margin", label: "MARGIN", get: (g) => g.margin, fmt: (g) => (g.margin > 0 ? `+${g.margin}` : String(g.margin)) },
  ];
  const rows = useMemo(() => {
    if (sort.key === "date") return sort.dir === -1 ? v.games : v.games.slice().reverse();
    const col = cols.find((c) => c.key === sort.key)!;
    return v.games.slice().sort((a, b) => (col.get(a) - col.get(b)) * sort.dir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.games, sort, market]);
  const head = (key: string, label: string, cls = "") => (
    <th className={cn("px-2 py-2 font-normal whitespace-nowrap", cls)}>
      <button onClick={() => setSort({ key, dir: sort.key === key ? (-sort.dir as 1 | -1) : -1 })} className={cn("inline-flex items-center gap-0.5", sort.key === key ? "text-ink" : "hover:text-ink-2")}>
        {label}
        {sort.key === key && (sort.dir === -1 ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}
      </button>
    </th>
  );

  if (!rows.length) {
    return (
      <div className="px-4 py-10 text-center">
        <p className="text-sm text-ink">No games match these filters</p>
        <button onClick={v.reset} className="mt-3 h-8 rounded-[6px] border border-line-2 px-3 text-xs text-ink hover:border-accent">Reset filters</button>
      </div>
    );
  }

  return (
    <div>
      <p className="px-4 pt-3 pb-2.5 text-xs text-ink-3">
        <Num>{String(rows.length)}</Num> games · line is today's
      </p>
      <div className="overflow-x-auto border-t border-line">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-line text-left text-[11px] text-ink-3">
              {head("date", "DATE", "sticky left-0 z-10 bg-card pl-4")}
              <th className="px-2 py-2 font-normal">OPP</th>
              <th className="px-2 py-2 font-normal">RESULT</th>
              {cols.map((c) => head(c.key, c.label, c.key === "mkt" ? "text-accent" : ""))}
              <th className="px-2 py-2 font-normal">LINE</th>
              <th className="py-2 pr-4 pl-2 font-normal">HIT</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => {
              const val = market.value(g.stats);
              const side = val > line ? "over" : val < line ? "under" : "push";
              return (
                <tr key={g.id} onClick={() => setOpen(g)} className="group cursor-pointer border-b border-line hover:bg-card-2">
                  <td className="sticky left-0 z-10 bg-card py-2 group-hover:bg-card-2 pr-2 pl-4 whitespace-nowrap text-ink-2">
                    <Num>{shortDate(g.date, tz)}</Num>
                    {g.season === "last" && <span className="ml-1 text-[10px] text-ink-3">LS</span>}
                  </td>
                  <td className="px-2 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5 text-ink">
                      <span className="w-2.5 text-ink-3">{g.home ? "" : "@"}</span>
                      <TeamLogo team={v.teams[g.opp]} size={16} />
                      {v.teams[g.opp]?.abbr}
                    </span>
                  </td>
                  <td className="px-2 whitespace-nowrap">
                    <span className={cn("mr-1 inline-flex h-4 w-4 items-center justify-center rounded-[3px] text-[10px]", g.win ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg")}>{g.win ? "W" : "L"}</span>
                    <Num className="text-ink-2">{`${g.teamScore}-${g.oppScore}`}</Num>
                  </td>
                  {cols.map((c) => (
                    <td key={c.key} className={cn("px-2 text-right whitespace-nowrap", c.key === "mkt" ? (side === "over" ? "text-pos" : side === "under" ? "text-neg" : "text-ink-3") : "text-ink")}>
                      <Num>{c.fmt ? c.fmt(g) : String(c.get(g))}</Num>
                    </td>
                  ))}
                  <td className="px-2 text-right text-ink-3"><Num>{formatLine(line)}</Num></td>
                  <td className="py-2 pr-4 pl-2">
                    <span
                      aria-label={side}
                      className={cn("inline-block h-2.5 w-2.5 rounded-full", side === "over" ? "bg-pos" : side === "under" ? "bg-neg" : "bg-ink-3")}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {open && <PlayerGameSheet g={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
