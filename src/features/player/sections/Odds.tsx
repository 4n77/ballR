import { Card, Num, Skeleton } from "@/components/ui";
import { useAdapter, useAsync } from "@/data/hooks";
import { useSettings } from "@/store/settings";
import { formatLine, formatOdds } from "@/lib/format";
import { cn } from "@/lib/cn";
import { priceAt } from "@/data/pricing";
import type { MarketDef, PlayerDetail, Prop } from "@/data/types";
import { useView } from "../view";

/**
 * The data has no bookmaker prices for player props, so this is the model's fair price at every line
 * (no margin) next to how often each line has landed, then the game's spread and total for context.
 */
export function OddsSection({ data, prop, market }: { data: PlayerDetail; prop: Prop | null; market: MarketDef }) {
  const view = useView();
  const fmt = useSettings((s) => s.oddsFormat);
  const yes = market.kind === "yesno";
  const season = data.games.filter((g) => g.season === "current" && g.minutes > 0).map((g) => market.value(g.stats));
  const l10 = season.slice(0, 10);
  const rate = (xs: number[], line: number) => (xs.length ? xs.filter((x) => (yes ? x >= 1 : x > line)).length / xs.length : null);

  const base = view.line;
  const step = base < 3 ? 0.5 : 1;
  const lines = yes ? [base] : [...new Set(Array.from({ length: 9 }, (_, i) => base + (i - 4) * step))].filter((l) => l > 0);
  const rows = lines.map((line) => {
    const pr = priceAt(data, market, line);
    return { line, p: pr.probs.over, over: pr.over, under: pr.under, l10: rate(l10, line), szn: rate(season, line) };
  });

  return (
    <>
      <Card>
        <div className="flex items-baseline justify-between gap-3 px-4 pt-3.5 pb-2.5">
          <div className="min-w-0">
            <h3 className="text-base text-ink">{market.label}: fair odds {yes ? "" : "at every line"}</h3>
            <p className="mt-0.5 text-xs text-ink-3">The model's price with no bookmaker margin. A book paying more than fair is value. Tap a line to chart it.</p>
          </div>
          {prop && !yes && (
            <div className="shrink-0 text-right text-xs text-ink-3">
              Projection <Num className="block text-lg text-ink">{prop.projection.toFixed(1)}</Num>
            </div>
          )}
        </div>
        <table className="w-full border-t border-line text-sm">
          <thead>
            <tr className="border-b border-line text-[10px] text-ink-3 uppercase">
              <th className="py-2 pl-4 text-left font-normal">{yes ? "" : "Line"}</th>
              <th className="px-1 text-right font-normal">Chance</th>
              <th className="px-1 text-right font-normal">{yes ? "Fair yes" : "Fair over"}</th>
              <th className="px-1 text-right font-normal">{yes ? "Fair no" : "Fair under"}</th>
              <th className="px-1 text-right font-normal">L10</th>
              <th className="pr-4 pl-1 text-right font-normal">Season</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const on = r.line === base;
              return (
                <tr key={r.line} onClick={() => !yes && view.setLine(r.line)}
                  className={cn("border-b border-line last:border-b-0", !yes && "cursor-pointer hover:bg-card-2", on && "bg-accent-soft")}>
                  <td className={cn("py-2.5 pl-4", on ? "text-accent" : "text-ink")}>{yes ? "Yes" : <Num>{formatLine(r.line)}</Num>}</td>
                  <td className="px-1 text-right">
                    <span className="inline-flex items-center justify-end gap-1.5">
                      <span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-card-3 sm:block"><span className={cn("block h-full rounded-full", r.p >= 0.5 ? "bg-pos" : "bg-ink-3")} style={{ width: `${r.p * 100}%` }} /></span>
                      <Num className={r.p >= 0.5 ? "text-ink" : "text-ink-2"}>{`${Math.round(r.p * 100)}%`}</Num>
                    </span>
                  </td>
                  <td className="px-1 text-right text-ink"><Num>{formatOdds(r.over, fmt)}</Num></td>
                  <td className="px-1 text-right text-ink-2"><Num>{formatOdds(r.under, fmt)}</Num></td>
                  <td className="px-1 text-right"><Rate v={r.l10} n={l10.length} /></td>
                  <td className="pr-4 pl-1 text-right"><Rate v={r.szn} n={season.length} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="border-t border-line px-4 py-2.5 text-[11px] text-ink-3">
          Bzzoiro, the data feed, has no player prop prices, so there's nothing to compare against here. Chance is the model's; L10 and Season are how often he went over in his last 10 and this season's {season.length} games.
        </p>
      </Card>
      <GameContext data={data} />
    </>
  );
}

function Rate({ v, n }: { v: number | null; n: number }) {
  if (v == null) return <span className="text-ink-3">-</span>;
  return <Num className={v >= 0.6 ? "text-pos" : v <= 0.4 ? "text-neg" : "text-ink-2"}>{`${Math.round(v * n)}/${n}`}</Num>;
}

/** What the game's lines say about his night: a high total means more possessions, a big spread means blowout minutes. */
function GameContext({ data }: { data: PlayerDetail }) {
  const adapter = useAdapter();
  const odds = useAsync(() => adapter.getGameOdds(data.game.id), [data.game.id]);
  const o = odds.data;
  const nfl = adapter.sport === "nfl";
  const atHome = data.game.homeId === data.team.id;
  const spread = o?.spread ? (atHome ? o.spread.line : -o.spread.line) : null;
  const win = o?.prediction ? (atHome ? o.prediction.home : o.prediction.away) : null;
  const tiles = [
    { k: "Game total", v: o?.total ? formatLine(o.total.line) : "-", sub: o?.total ? (o.total.line >= (nfl ? 48 : 232) ? "High scoring" : o.total.line <= (nfl ? 41 : 220) ? "Low scoring" : "Average") : "Not posted" },
    { k: `${data.team.abbr} spread`, v: spread == null ? "-" : `${spread > 0 ? "+" : ""}${formatLine(spread)}`, sub: spread == null ? "Not posted" : Math.abs(spread) >= 10 ? (nfl ? (spread < 0 ? "Big favourite: may run late" : "Big underdog: may pass late") : "Blowout risk: fewer minutes") : Math.abs(spread) <= (nfl ? 3 : 4) ? "Close game expected" : "Moderate" },
    { k: `${data.team.abbr} win chance`, v: win == null ? "-" : `${Math.round(win * 100)}%`, sub: win == null ? "No prediction" : "Bzzoiro's model" },
  ].filter((t) => !(nfl && t.k.endsWith("win chance"))).concat(nfl && o?.moneyline[0] ? [
    { k: `${data.team.abbr} moneyline`, v: (atHome ? o.moneyline[0].home : o.moneyline[0].away).toFixed(2), sub: `About ${Math.round(100 / (atHome ? o.moneyline[0].home : o.moneyline[0].away))}% with the margin in` },
  ] : []);
  return (
    <Card>
      <div className="px-4 pt-3.5 pb-2.5">
        <h3 className="text-base text-ink">Game context</h3>
        <p className="mt-0.5 text-xs text-ink-3">{nfl ? "Consensus lines: the game script that shapes his volume." : "The lines that shape his minutes and chances."}</p>
      </div>
      {odds.loading ? <Skeleton className="mx-4 mb-4 h-16" /> : (
        <div className="grid grid-cols-3 border-t border-line">
          {tiles.map((t) => (
            <div key={t.k} className="border-r border-line px-4 py-3 last:border-r-0">
              <div className="text-[10px] text-ink-3 uppercase">{t.k}</div>
              <Num className="mt-1 block text-lg text-ink">{t.v}</Num>
              <div className="text-[10px] text-ink-3">{t.sub}</div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
