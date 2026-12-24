import { useNavigate } from "react-router-dom";
import { gradeOf } from "@/stats/grade";
import { Num, rankText } from "@/components/ui";
import { PlayerFace } from "@/components/media";
import { cn } from "@/lib/cn";
import { formatLine, formatOdds, ordinal, signed } from "@/lib/format";
import { playerHref } from "@/lib/links";
import { useAdapter, useMarkets } from "@/data/hooks";
import { useSettings } from "@/store/settings";
import { useFeed, type SortKey } from "@/store/feed";
import { rateTone } from "./HitStrip";
import { FavStar } from "./OddsButtons";
import { sideRate, useSide } from "@/store/side";
import type { Prop, Slate } from "@/data/types";

/** Dense, sortable view of the whole board. Tap a row for the player report at that market and line. */
export function PropTable({ props, slate }: { props: Prop[]; slate: Slate }) {
  const nav = useNavigate();
  const adapter = useAdapter();
  const { byId } = useMarkets();
  const fmt = useSettings((s) => s.oddsFormat);
  const { sort, setSort } = useFeed();
  const side = useSide((s) => s.side);
  const H = ({ k, children, left }: { k?: SortKey; children: React.ReactNode; left?: boolean }) => (
    <th className={cn("px-2 py-2.5 font-normal whitespace-nowrap", left ? "text-left" : "text-right")}>
      {k ? (
        <button onClick={() => setSort(k)} className={cn(sort === k ? "text-accent" : "hover:text-ink")}>{children}</button>
      ) : children}
    </th>
  );
  const pctCell = (v: number, n?: number) => (
    <td className={cn("px-2 text-right", n === 0 ? "text-ink-3" : rateTone(v))}><Num>{n === 0 ? "-" : `${Math.round(v * 100)}%`}</Num></td>
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-line text-[11px] text-ink-3">
            <H k="name" left>PLAYER</H>
            <H left>MARKET</H>
            <H>LINE</H>
            <H k="l5">L5</H>
            <H k="l10">L10</H>
            <H k="l20">L20</H>
            <H k="szn">SZN</H>
            <H k="h2h">H2H</H>
            <H k="streak">STREAK</H>
            <H k="diff">L10 V LINE</H>
            <H k="grade">GRADE</H>
            <H k="edge">PROJ</H>
            <H k="odds">FAIR O / U</H>
            <H> </H>
          </tr>
        </thead>
        <tbody>
          {props.map((p) => {
            const pl = slate.players[p.playerId];
            const g = slate.games.find((x) => x.id === p.gameId)!;
            const opp = slate.teams[g.homeId === pl.teamId ? g.awayId : g.homeId];
            const m = byId[p.marketId];
            const yes = m.kind === "yesno";
            return (
              <tr
                key={p.id}
                onClick={() => nav(playerHref(adapter.sport, pl, { market: p.marketId, line: p.line, game: p.gameId }))}
                className="cursor-pointer border-b border-line hover:bg-card"
              >
                <td className="sticky left-0 z-10 bg-card py-2 pr-2 pl-4">
                  <div className="flex items-center gap-3">
                    <PlayerFace player={pl} team={slate.teams[pl.teamId]} size={28} />
                    <div className="min-w-0">
                      <div className="max-w-[140px] truncate text-sm text-ink">{pl.name}</div>
                      <div className="text-[10px] text-ink-3">{g.homeId === pl.teamId ? "v" : "@"} {opp.abbr} · {pl.position}</div>
                    </div>
                  </div>
                </td>
                <td className="px-2 whitespace-nowrap text-ink-2">{m.short}</td>
                <td className="px-2 text-right text-ink"><Num>{yes ? "Yes" : formatLine(p.line)}</Num></td>
                {pctCell(sideRate(p.rates.l5, side))}
                {pctCell(sideRate(p.rates.l10, side))}
                {pctCell(sideRate(p.rates.l20, side))}
                {pctCell(sideRate(p.rates.szn, side))}
                {pctCell(sideRate(p.h2h.rate, side), p.h2h.n)}
                <td className={cn("px-2 text-right whitespace-nowrap", p.streak > 0 ? "text-pos" : p.streak < 0 ? "text-neg" : "text-ink-3")}>
                  <Num>{p.streak > 0 ? `${p.streak}O` : p.streak < 0 ? `${-p.streak}U` : "-"}</Num>
                </td>
                <td className={cn("px-2 text-right", yes ? "text-ink-3" : p.diff > 0 ? "text-pos" : p.diff < 0 ? "text-neg" : "text-ink-3")}><Num>{yes ? "-" : signed(p.diff)}</Num></td>
                <td className={cn("px-2 text-right whitespace-nowrap", rankText(p.oppRank))}>{ordinal(p.oppRank)} <span className="text-ink-2">{gradeOf(p, side)}</span></td>
                <td className="px-2 text-right text-ink"><Num>{yes ? `${Math.round(p.projection * 100)}%` : p.projection.toFixed(1)}</Num></td>
                <td className="px-2 text-right whitespace-nowrap"><Num className={side === "over" ? "text-pos" : "text-ink-3"}>{formatOdds(p.over, fmt)}</Num> <span className="text-ink-3">/</span> <Num className={side === "under" ? "text-neg" : "text-ink-3"}>{formatOdds(p.under, fmt)}</Num></td>
                <td className="pr-3" onClick={(e) => e.stopPropagation()}><FavStar prop={p} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
