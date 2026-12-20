import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { BookBadge, Button, Empty, Num, Segmented, Skeleton } from "@/components/ui";
import { useAdapter, useMarkets, useSlate } from "@/data/hooks";
import { useSlip, type SlipLeg } from "@/store/slip";
import { useSettings } from "@/store/settings";
import { formatLine, formatOdds, type OddsFormat } from "@/lib/format";
import { cn } from "@/lib/cn";
import { bookMeta } from "../feed/PropCard";
import { PlayerFace } from "@/components/media";

const money = (n: number) => n.toLocaleString("en-AU", { style: "currency", currency: "AUD", minimumFractionDigits: 2 });

function StakeInput({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <label className="flex h-10 w-28 items-center rounded-md border border-line bg-card-2 px-2.5 focus-within:border-line-2">
      <span className="text-sm text-ink-3">$</span>
      <input
        aria-label={label}
        inputMode="decimal"
        value={value || ""}
        placeholder="0"
        onChange={(e) => onChange(Math.max(0, Number(e.target.value.replace(/[^\d.]/g, "")) || 0))}
        className="h-full w-full bg-transparent pl-1 text-right text-base outline-none"
      />
    </label>
  );
}

export function Slip() {
  const { data: slate } = useSlate();
  const adapter = useAdapter();
  const { byId } = useMarkets();
  const fmt = useSettings((s) => s.oddsFormat);
  const { legs, mode, setMode, remove, setStake, multiStake, setMultiStake, clear } = useSlip();

  if (!slate) return <div className="p-4"><Skeleton className="h-64" /></div>;

  // Use the latest price for each leg where the prop is still on the board.
  const rows = legs.map((l) => {
    const prop = slate.props.find((p) => p.id === l.propId);
    const price = prop?.prices.find((p) => p.book === l.book);
    const odds = price ? (l.side === "over" ? price.over : price.under) : l.odds;
    return { leg: l, prop, odds, moved: price ? Math.abs(odds - l.odds) >= 0.01 : false };
  });
  const active = rows.filter((r) => r.prop);
  const multiOdds = active.reduce((a, r) => a * r.odds, 1);
  const singleStake = active.reduce((a, r) => a + r.leg.stake, 0);
  const singleReturn = active.reduce((a, r) => a + r.leg.stake * r.odds, 0);
  const sameGame = new Set(active.map((r) => r.prop!.gameId)).size < active.length;

  return (
    <div className="px-4 pt-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl text-ink">Bet slip</h1>
          <p className="mt-1 text-sm text-ink-3">For research and tracking only. No bets are placed.</p>
        </div>
        {legs.length > 0 && <Button size="sm" variant="ghost" onClick={clear}>Clear all</Button>}
      </div>

      {legs.length === 0 ? (
        <Empty
          title="Your slip is empty"
          body="Tap + on any prop to add it. Build singles or a multi and see the estimated return."
          action={<Link to="/props"><Button>Browse props</Button></Link>}
        />
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <div>
            <Segmented
              value={mode}
              onChange={setMode}
              options={[{ value: "single", label: `Singles · ${active.length}` }, { value: "multi", label: "Multi" }]}
            />
            <ul className="mt-3 space-y-2">
              {rows.map(({ leg, prop, odds, moved }) => (
                <LegRow key={leg.propId} books={adapter.books} fmt={fmt} leg={leg} odds={odds} moved={moved} showStake={mode === "single"} onStake={(n) => setStake(leg.propId, n)} onRemove={() => remove(leg.propId)}>
                  {prop ? (
                    <div className="flex items-center gap-3">
                      <PlayerFace player={slate.players[prop.playerId]} team={slate.teams[slate.players[prop.playerId].teamId]} size={36} />
                      <div className="min-w-0">
                        <div className="truncate text-base text-ink">{slate.players[prop.playerId].name}</div>
                        <div className="text-sm text-ink-2">
                          <span className={leg.side === "over" ? "text-pos" : "text-neg"}>
                            {byId[prop.marketId].kind === "yesno" ? (leg.side === "over" ? "Yes" : "No") : leg.side === "over" ? "Over" : "Under"}
                          </span>{" "}
                          {byId[prop.marketId].kind === "ou" && <Num>{formatLine(leg.line)}</Num>} {byId[prop.marketId].label}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-sm text-ink-3">This prop is no longer on the board.</div>
                  )}
                </LegRow>
              ))}
            </ul>
          </div>

          <aside className="rounded-lg border border-line bg-card p-4 lg:sticky lg:top-[72px]">
            {mode === "single" ? (
              <dl className="space-y-2.5 text-sm">
                <Line k="Legs" v={String(active.length)} />
                <Line k="Total stake" v={money(singleStake)} />
                <div className="border-t border-line pt-2.5">
                  <Line k="Estimated return" v={money(singleReturn)} big />
                </div>
              </dl>
            ) : active.length < 2 ? (
              <p className="text-sm text-ink-3">Add at least two legs to build a multi.</p>
            ) : (
              <div className="space-y-3 text-sm">
                <Line k={`${active.length}-leg multi`} v={formatOdds(multiOdds, fmt)} />
                <div className="flex items-center justify-between">
                  <span className="text-ink-3">Stake</span>
                  <StakeInput value={multiStake} onChange={setMultiStake} label="Multi stake" />
                </div>
                <div className="border-t border-line pt-3">
                  <Line k="Estimated return" v={money(multiStake * multiOdds)} big />
                </div>
                {sameGame && (
                  <p className="rounded-md bg-warn-soft px-3 py-2 text-xs text-warn">
                    Some legs are from the same game. Books price same-game multis differently, so the real price may be lower.
                  </p>
                )}
              </div>
            )}
            <p className="mt-4 text-xs text-ink-3">Prices update with the board. Estimates only.</p>
          </aside>
        </div>
      )}
    </div>
  );
}

function LegRow({ leg, odds, moved, showStake, onStake, onRemove, children, books, fmt }: {
    books: { id: string; name: string; code: string }[]; fmt: OddsFormat;
    leg: SlipLeg; odds: number; moved: boolean; showStake: boolean; onStake: (n: number) => void; onRemove: () => void; children: React.ReactNode;
  }) {
    const b = bookMeta(books, leg.book);
    return (
      <li className="rounded-lg border border-line bg-card px-4 py-3.5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">{children}</div>
          <button onClick={onRemove} aria-label="Remove leg" className="-mt-1 -mr-2 flex h-8 w-8 items-center justify-center rounded-md text-ink-3 hover:bg-card-2 hover:text-ink">
            <X size={16} />
          </button>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <BookBadge code={b.code} name={b.name} />
          <span className="text-sm text-ink-3">{b.name}</span>
          <span className={cn("ml-auto text-base", moved ? "text-warn" : "text-ink")}>
            <Num>{formatOdds(odds, fmt)}</Num>
          </span>
          {showStake && <StakeInput value={leg.stake} onChange={onStake} label="Stake" />}
        </div>
        {moved && <p className="mt-2 text-xs text-warn">Price moved from {formatOdds(leg.odds, fmt)}.</p>}
      </li>
    );
}

function Line({ k, v, big }: { k: string; v: string; big?: boolean }) {
  return (
    <div className="flex items-baseline justify-between">
      <dt className="text-ink-3">{k}</dt>
      <dd className={big ? "text-xl text-accent" : "text-ink"}><Num>{v}</Num></dd>
    </div>
  );
}
