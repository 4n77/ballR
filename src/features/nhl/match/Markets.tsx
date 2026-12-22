import { useMemo, useState } from "react";
import { CircleDollarSign, Clock, Goal, Sparkles, ChevronDown } from "lucide-react";
import { Num, PANEL } from "@/components/ui";
import { cn } from "@/lib/cn";
import { NHL_GROUPS, history, type NhlGroup, type NhlMarket, type NhlModel, type NhlOutcome } from "@/data/nhl/model";
import type { NhlWorld } from "@/data/nhl/world";
import type { RawFixture } from "@/data/nhl/types";
import { EdgeTag, useOdds } from "@/features/soccer/common";
import { ChanceBar, pctS } from "@/features/soccer/match/parts";
import { fill } from "../common";

const ICON: Record<NhlGroup, typeof Goal> = { Result: CircleDollarSign, Goals: Goal, Periods: Clock, Specials: Sparkles };

export function Markets({ w, f, m, group, onGroup }: { w: NhlWorld; f: RawFixture; m: NhlModel; group: NhlGroup | null; onGroup: (g: NhlGroup | null) => void }) {
  const odds = useOdds();
  const hist = useMemo(() => {
    const c = new Map<NhlOutcome, { p: number; n: number } | null>();
    return (o: NhlOutcome) => { if (!c.has(o)) c.set(o, history(w, f, o)); return c.get(o)!; };
  }, [w, f]);
  const shown = m.markets.filter((x) => group == null || x.group === group);
  const value = m.markets.flatMap((x) => x.outcomes.filter((o) => (o.ev ?? -1) > 0).map((o) => ({ x, o }))).sort((a, b) => b.o.ev! - a.o.ev!).slice(0, 6);
  return (
    <div className="space-y-3 px-3">
      {value.length > 0 && (
        <section>
          <h2 className="mb-1.5 text-xs text-ink-3">Best value on real prices</h2>
          <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3">
            {value.map(({ x, o }) => (
              <div key={x.id + o.key} className="w-[150px] shrink-0 rounded-xl border border-pos/40 bg-pos-soft/40 p-2.5">
                <div className="truncate text-[10px] text-ink-3">{x.title}</div>
                <div className="truncate text-sm text-ink">{fill(w, f, o.label)}</div>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <Num className="text-lg text-pos">{odds(o.book!.best)}</Num>
                  <EdgeTag ev={o.ev!} />
                </div>
                <div className="truncate text-[10px] text-ink-3">{o.book!.by} · model {pctS(o.p)}</div>
              </div>
            ))}
          </div>
        </section>
      )}
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {[null, ...NHL_GROUPS].map((g) => {
          const I = g ? ICON[g] : null;
          return (
            <button key={g ?? "all"} onClick={() => onGroup(g)}
              className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs", group === g ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2 hover:text-ink")}>
              {I && <I size={13} />}{g ?? "All"}
            </button>
          );
        })}
      </div>
      <div className="gap-3 md:columns-2 [&>*]:mb-3 [&>*]:break-inside-avoid">
        {shown.map((x) => <MarketCard key={x.id} w={w} f={f} m={x} hist={hist} />)}
      </div>
      <p className="text-[11px] leading-snug text-ink-3">
        Chance is the model's, with its fair price under it. Hit is how often it landed this regular season in both teams' games (or the one team's, for team markets). Book is the best real price, green when it beats fair. The feed's books price the 60-minute result, draw no bet and handicaps; the rest are model only. Edge is the expected return at the typical price.
      </p>
    </div>
  );
}

const COLS = "grid-cols-[minmax(0,1fr)_50px_40px_62px_54px]";

function MarketCard({ w, f, m, hist }: { w: NhlWorld; f: RawFixture; m: NhlMarket; hist: (o: NhlOutcome) => { p: number; n: number } | null }) {
  const odds = useOdds();
  const priced = m.outcomes.some((o) => o.book);
  const best = Math.max(...m.outcomes.map((o) => o.p));
  const [all, setAll] = useState(false);
  // Long ladders of lines: show the three closest to even, plus any with an edge, until asked for all.
  const groups: NhlOutcome[][] = [];
  for (const o of m.outcomes) {
    const g = groups[groups.length - 1];
    if (m.lined && g && Math.abs(g[0].line ?? 0) === Math.abs(o.line ?? 0)) g.push(o); else groups.push([o]);
  }
  const long = m.lined && groups.length > 4;
  const keep = new Set<NhlOutcome[]>();
  if (long) {
    groups.slice().sort((a, b) => Math.abs(Math.max(...a.map((o) => o.p)) - 0.5) - Math.abs(Math.max(...b.map((o) => o.p)) - 0.5)).slice(0, 3).forEach((g) => keep.add(g));
    for (const g of groups) if (g.some((o) => (o.ev ?? -1) > 0)) keep.add(g);
  }
  const visible = !long || all ? m.outcomes : groups.filter((g) => keep.has(g)).flat();
  let lastLine: number | undefined;
  return (
    <section className={PANEL}>
      <header className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2">
        <span className="min-w-0">
          <span className="block text-sm text-ink">{m.title}</span>
          {m.note && <span className="block text-[10px] text-ink-3">{m.note}</span>}
        </span>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px]", priced ? "bg-accent-soft text-accent" : "bg-card-3 text-ink-3")}>{priced ? "Real odds" : "Model only"}</span>
      </header>
      <div className={cn("grid items-center gap-x-2 px-3.5 pt-1.5 text-[10px] text-ink-3", COLS)}>
        <span /><span className="text-right">Chance</span><span className="text-right">Hit</span><span className="text-right">Book</span><span className="text-right">Edge</span>
      </div>
      <ul className="px-3.5 pb-1.5">
        {visible.map((o) => {
          const split = m.lined && lastLine !== undefined && Math.abs(o.line ?? 0) !== Math.abs(lastLine);
          lastLine = o.line;
          const h = hist(o);
          const beat = o.book && o.book.best > o.fair;
          return (
            <li key={o.key} className={cn("grid min-h-10 items-center gap-x-2 py-1", COLS, split && "border-t border-line")}>
              <span className="min-w-0">
                <span className={cn("line-clamp-2 text-sm leading-tight", o.p === best && !m.lined ? "text-ink" : "text-ink-2")}>{fill(w, f, o.label)}</span>
                <ChanceBar p={o.p} className="mt-1 w-full max-w-[120px]" />
              </span>
              <span className="text-right leading-tight">
                <Num className="block text-sm text-ink">{pctS(o.p)}</Num>
                <Num className="block text-[10px] text-ink-3">{odds(o.fair)}</Num>
              </span>
              <span className={cn("text-right text-xs", !h ? "text-ink-3" : h.p >= o.p + 0.08 ? "text-pos" : h.p <= o.p - 0.08 ? "text-neg" : "text-ink-2")} title={h ? `${Math.round(h.p * h.n)} of ${h.n} games` : undefined}>
                <Num>{h ? pctS(h.p) : "-"}</Num>
              </span>
              <span className="text-right leading-tight">
                {o.book ? (
                  <>
                    <Num className={cn("block text-sm", beat ? "text-pos" : "text-ink")}>{odds(o.book.best)}</Num>
                    <span className="block truncate text-[9px] text-ink-3">{o.book.by}</span>
                  </>
                ) : <span className="text-xs text-ink-3">-</span>}
              </span>
              <span className="text-right">{o.ev !== undefined ? <EdgeTag ev={o.ev} /> : null}</span>
            </li>
          );
        })}
      </ul>
      {long && (
        <button onClick={() => setAll(!all)} className="flex w-full items-center justify-center gap-1 border-t border-line py-2 text-xs text-ink-2 hover:text-accent">
          {all ? "Show main lines" : `Show all ${groups.length} lines`}<ChevronDown size={13} className={cn("transition-transform", all && "rotate-180")} />
        </button>
      )}
    </section>
  );
}
