import { useNavigate } from "react-router-dom";
import { Num, rankText } from "@/components/ui";
import { PlayerFace } from "@/components/media";
import { cn } from "@/lib/cn";
import { formatLine, formatOdds, ordinal, signed } from "@/lib/format";
import { playerHref } from "@/lib/links";
import { useAdapter, useMarkets } from "@/data/hooks";
import { useSettings } from "@/store/settings";
import { useFeed, type SortKey } from "@/store/feed";
import { rateTone } from "./HitStrip";
import type { Prop, Slate } from "@/data/types";

/** Dense, sortable view of the whole board. Tap a row for the player report at that market and line. */
export function PropTable({ props, slate }: { props: Prop[]; slate: Slate }) {
  const nav = useNavigate();
  const adapter = useAdapter();
  const { byId } = useMarkets();
  const fmt = useSettings((s) => s.oddsFormat);
  const { sort, setSort } = useFeed();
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
            <H k="grade">DVP</H>
            <H k="edge">PROJ</H>
            <H k="odds">FAIR O / U</H>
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
                onClick={() => nav(playerHref(adapter.sport, pl, { market: p.marketId, line: p.line }))}
                className="cursor-pointer border-b border-line hover:bg-card"
              >
                <td className="sticky left-0 z-10 bg-bg py-2 pr-2 pl-4">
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
                {pctCell(p.rates.l5)}
                {pctCell(p.rates.l10)}
                {pctCell(p.rates.l20)}
                {pctCell(p.rates.szn)}
                {pctCell(p.h2h.rate, p.h2h.n)}
                <td className={cn("px-2 text-right whitespace-nowrap", p.streak > 0 ? "text-pos" : p.streak < 0 ? "text-neg" : "text-ink-3")}>
                  <Num>{p.streak > 0 ? `${p.streak}O` : p.streak < 0 ? `${-p.streak}U` : "-"}</Num>
                </td>
                <td className={cn("px-2 text-right", yes ? "text-ink-3" : p.diff > 0 ? "text-pos" : p.diff < 0 ? "text-neg" : "text-ink-3")}><Num>{yes ? "-" : signed(p.diff)}</Num></td>
                <td className={cn("px-2 text-right whitespace-nowrap", rankText(p.oppRank))}>{ordinal(p.oppRank)} <span className="text-ink-3">{p.grade}</span></td>
                <td className="px-2 text-right text-ink"><Num>{yes ? `${Math.round(p.projection * 100)}%` : p.projection.toFixed(1)}</Num></td>
                <td className="px-2 pr-4 text-right whitespace-nowrap"><Num className="text-pos">{formatOdds(p.over, fmt)}</Num> <span className="text-ink-3">/</span> <Num className="text-neg">{formatOdds(p.under, fmt)}</Num></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
