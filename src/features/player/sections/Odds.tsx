import { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Card, Empty, Num, Skeleton } from "@/components/ui";
import { UnderlineTabs } from "@/components/Tabs";
import { useAdapter, useAsync } from "@/data/hooks";
import { useSettings } from "@/store/settings";
import { formatLine, formatOdds, relTime, type OddsFormat } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { MarketDef, Movement, PlayerDetail, Prop } from "@/data/types";

/**
 * Player prop prices are not in the data source, so this shows the model's fair price for the prop
 * and the real bookmaker prices for the game itself.
 */
export function OddsSection({ data, prop, market }: { data: PlayerDetail; prop: Prop | null; market: MarketDef }) {
  const adapter = useAdapter();
  const fmt = useSettings((s) => s.oddsFormat);
  const [tab, setTab] = useState("ml");
  const odds = useAsync(() => adapter.getGameOdds(data.game.id), [data.game.id]);
  const home = data.game.homeId === data.team.id ? data.team : data.opponent;
  const away = home === data.team ? data.opponent : data.team;
  const yes = market.kind === "yesno";
  const o = odds.data;

  return (
    <>
      <Card>
        <div className="px-4 pt-4 pb-3">
          <h3 className="text-base text-ink">{market.label} prop</h3>
          <p className="mt-1 text-sm text-ink-3">
            No bookmaker prices for player props in this data. The line is the model line and the prices are its fair odds, with no margin.
          </p>
        </div>
        {!prop ? (
          <p className="border-t border-line px-4 py-4 text-sm text-ink-3">He does not reach the model's minimum for this market, so it has no fair price tonight.</p>
        ) : <div className={cn("grid border-t border-line text-sm", yes ? "grid-cols-2" : "grid-cols-3")}>
          {!yes && <Stat k="Model line" v={<Num>{formatLine(prop.line)}</Num>} />}
          <Stat k={yes ? "Fair yes" : "Fair over"} v={<Num>{formatOdds(prop.over, fmt)}</Num>} />
          <Stat k={yes ? "Fair no" : "Fair under"} v={<Num>{formatOdds(prop.under, fmt)}</Num>} />
        </div>}
      </Card>

      <Card>
        <div className="flex items-baseline justify-between px-4 pt-4 pb-1">
          <h3 className="text-base text-ink">Game markets</h3>
          {o?.moneyline[0] && <span className="text-xs text-ink-3">Prices from {relTime(o.moneyline[0].updatedAt)}</span>}
        </div>
        <UnderlineTabs
          value={tab}
          onChange={setTab}
          items={[{ value: "ml", label: "Head to head" }, { value: "spread", label: "Line" }, { value: "total", label: "Total" }]}
        />
        {odds.loading ? (
          <Skeleton className="m-4 h-40" />
        ) : !o || (!o.moneyline.length && !o.spread && !o.total) ? (
          <Empty title="No prices yet" body="Bookmakers have not posted this game." />
        ) : (
          <Table
            fmt={fmt}
            heads={tab === "total" ? ["Over", "Under"] : [away.abbr, home.abbr]}
            caption={
              tab === "spread" && o.spread ? `${home.abbr} ${o.spread.line > 0 ? "+" : ""}${formatLine(o.spread.line)}`
                : tab === "total" && o.total ? `Total points ${formatLine(o.total.line)}`
                : null
            }
            rows={
              tab === "ml" ? o.moneyline.map((r) => ({ book: r.book, a: r.away, ma: r.moveAway, b: r.home, mb: r.moveHome }))
                : tab === "spread" ? (o.spread?.prices ?? []).map((r) => ({ book: r.book, a: r.away, ma: r.moveAway, b: r.home, mb: r.moveHome }))
                : (o.total?.prices ?? []).map((r) => ({ book: r.book, a: r.over, ma: r.moveOver, b: r.under, mb: r.moveUnder }))
            }
          />
        )}
        {o?.prediction && (
          <p className="border-t border-line px-4 py-3 text-xs text-ink-3">
            Data provider's model: {away.abbr} <Num>{`${Math.round(o.prediction.away * 100)}%`}</Num>, {home.abbr} <Num>{`${Math.round(o.prediction.home * 100)}%`}</Num> to win ({o.prediction.confidence.replace("_", " ")} confidence).
          </p>
        )}
      </Card>
    </>
  );
}

function Stat({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="border-r border-line px-4 py-3 last:border-r-0">
      <div className="label">{k}</div>
      <div className="mt-1 text-lg text-ink">{v}</div>
    </div>
  );
}

type Row = { book: string; a: number | null; ma: Movement; b: number | null; mb: Movement };

function Table({ rows, heads, caption, fmt }: { rows: Row[]; heads: string[]; caption: string | null; fmt: OddsFormat }) {
  if (!rows.length) return <Empty title="No prices for this market" />;
  const ba = Math.max(...rows.map((r) => r.a ?? 0));
  const bb = Math.max(...rows.map((r) => r.b ?? 0));
  return (
    <div>
      {caption && <div className="px-4 pt-3 text-sm text-ink-2">{caption}</div>}
      <table className="mt-2 w-full text-sm">
        <thead>
          <tr className="border-y border-line text-[11px] text-ink-3">
            <th className="px-4 py-2.5 text-left font-normal">Bookmaker</th>
            <th className="px-2 py-2.5 text-right font-normal">{heads[0]}</th>
            <th className="px-4 py-2.5 text-right font-normal">{heads[1]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.book} className="border-b border-line last:border-b-0">
              <td className="px-4 py-2.5 text-ink-2">{r.book}</td>
              <td className="px-2 py-2.5 text-right"><Price v={r.a} move={r.ma} best={r.a === ba} fmt={fmt} /></td>
              <td className="px-4 py-2.5 text-right"><Price v={r.b} move={r.mb} best={r.b === bb} fmt={fmt} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-line px-4 py-3 text-xs text-ink-3">Best price in each column in colour. Arrows show the latest move: down is shortening, up is drifting.</p>
    </div>
  );
}

function Price({ v, move, best, fmt }: { v: number | null; move: Movement; best: boolean; fmt: OddsFormat }) {
  if (v === null) return <span className="text-ink-3">-</span>;
  return (
    <span className={cn("inline-flex items-center justify-end gap-1", best ? "text-accent" : "text-ink")}>
      {move === "SHORTENING" && <ArrowDown size={12} className="text-neg" aria-label="Shortening" />}
      {move === "DRIFTING" && <ArrowUp size={12} className="text-pos" aria-label="Drifting" />}
      <Num>{formatOdds(v, fmt)}</Num>
    </span>
  );
}
