import { leagueTeams } from "@/components/ui";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Card, Num, Segmented, Select, Skeleton, StrengthTag, rankText, strengthFromRank } from "@/components/ui";
import { useAdapter, useAsync, useSlate } from "@/data/hooks";
import { ordinal } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { MarketDef, PlayerDetail } from "@/data/types";
import { ShotsAllowedPanel } from "./Shooting";
import { StatWeb, type WebAxis } from "@/features/common/StatWeb";
import { DVP_FOR } from "@/data/adapters/nfl/markets";

/** What each basketball position's defence web shows. */
const BASKET_WEB: Record<string, string[]> = {
  G: ["pts", "ast", "fg3m", "reb", "stl", "tov", "ftm"],
  F: ["pts", "reb", "ast", "fg3m", "stl", "blk"],
  C: ["pts", "reb", "ast", "blk", "fgm", "ftm"],
};
export const LONG: Record<string, string> = {
  pts: "Points", reb: "Rebounds", ast: "Assists", fg3m: "Threes", stl: "Steals", blk: "Blocks", tov: "Turnovers", ftm: "Free throws", fgm: "Field goals", pf: "Fouls",
  fpts: "Fantasy pts", pyd: "Pass yards", ptd: "Pass TDs", cmp: "Completions", att: "Attempts", int: "INT", sk: "Sacks", ryd: "Rush yards", car: "Carries",
  tgt: "Targets", rec: "Receptions", recyd: "Rec yards", td: "TDs", dsk: "Sacks", qbh: "QB hits",
};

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
    <>
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
        <h3 className="text-base text-ink">Defence vs position</h3>
        <Link to={`/${adapter.sport}/dvp`} className="text-xs text-accent hover:underline">All {leagueTeams} teams</Link>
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

      <div className="border-t border-line px-4 pt-4 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-2 first-letter:uppercase">{adapter.positionNames[pos] ?? `${pos}s`} against {teamAbbr}, next to league average</p>
          <Segmented size="sm" value={win} onChange={setWin} options={[{ value: "szn", label: "SZN" }, { value: "l10", label: "L10" }, { value: "l5", label: "L5" }]} />
        </div>
        {radar.data && rows.data ? (() => {
          const keys = (adapter.sport === "nfl" ? DVP_FOR[pos] : BASKET_WEB[pos]) ?? rows.data.map((r) => r.stat);
          const n = leagueTeams;
          const axes: WebAxis[] = keys.flatMap((k) => {
            const r = rows.data!.find((x) => x.stat === k);
            if (!r) return [];
            const rank = r.rank[win];
            return [{ key: k, label: LONG[k] ?? r.label, def: r.allowed, defRank: rank, defPct: ((rank - 1) / Math.max(1, n - 1)) * 100, vsLeague: radar.data![k] ?? r.vsLeague }];
          });
          return <div className="-mx-4 mt-3"><StatWeb axes={axes} teams={n} note={`Season averages; ranks and the web use ${win === "szn" ? "the season" : `the last ${win === "l10" ? 10 : 5} games`}. % is against league average.`} /></div>;
        })() : <Skeleton className="mt-4 h-64" />}
      </div>
    </Card>
    <ShotsAllowedPanel teamId={team} teamAbbr={teamAbbr} pos={pos} />
    </>
  );
}
