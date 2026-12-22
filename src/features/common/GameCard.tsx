import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { Num, PANEL } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { SavedBet } from "@/store/bets";
import { PriceButton } from "./PriceButton";

/** Last-five boxes: win green, loss red, draw grey, overtime loss amber. */
const FORM: Record<string, string> = { W: "bg-pos-soft text-pos", L: "bg-neg-soft text-neg", D: "bg-card-3 text-ink-2", O: "bg-yellow-soft text-yellow text-[7px]" };

export interface CardRow {
  key: string;
  crest?: ReactNode;
  name: string;
  /** Small line under the name: table place, record. */
  sub?: ReactNode;
  /** Last five results, newest last: W, D, L (or O for an overtime loss). */
  form?: string[];
  p: number;
  color: string;
  bet?: Omit<SavedBet, "key" | "savedAt">;
  ev?: number;
  /** A quieter row, e.g. the draw. */
  minor?: boolean;
  score?: number | null;
}


/** "in 2h 10m", "in 3 days", or null once it has started. */
export function countdown(t: number) {
  const s = t - Date.now() / 1000;
  if (s <= 0) return null;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h >= 48 ? `in ${Math.round(h / 24)} days` : h >= 1 ? `in ${h}h ${m}m` : `in ${m}m`;
}

/**
 * One game: each side's win chance as a bar, the best price and book beside it (tap to save),
 * and a strip of key numbers underneath.
 */
export function GameCard({ href, top, rows, chips, edge, status }: {
  href: string;
  top: ReactNode;
  rows: CardRow[];
  chips?: { label: string; value: string; tone?: string }[];
  edge?: { label: string; ev: number } | null;
  status?: ReactNode;
}) {
  const best = Math.max(...rows.filter((r) => !r.minor).map((r) => r.p));
  return (
    <Link to={href} className={cn(PANEL, "group block overflow-hidden transition-colors hover:border-line-2")}>
      <div className="flex items-center gap-2 border-b border-line px-3.5 py-2 text-[11px] text-ink-3">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">{top}</span>
        {status}
        <ChevronRight size={14} className="shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
      </div>
      <div className="space-y-1.5 px-3.5 py-2.5">
        {rows.map((r) => {
          const fav = !r.minor && r.p === best;
          return (
            <div key={r.key} className="flex items-center gap-2.5">
              <span className="flex w-6 shrink-0 justify-center">{r.crest}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className={cn("truncate", r.minor ? "text-sm text-ink-2" : "text-sm text-ink")}>{r.name}</span>
                  {r.form && (
                    <span className="flex shrink-0 gap-[2px]" aria-label={`Last five ${r.form.join(" ")}`}>
                      {r.form.map((x, i) => (
                        <span key={i} className={cn("flex h-4 w-4 items-center justify-center rounded-[3px] text-[9px] leading-none", FORM[x] ?? "bg-card-3 text-ink-3")}>{x === "O" ? "OT" : x}</span>
                      ))}
                    </span>
                  )}
                  {r.score != null && <Num className="ml-auto text-sm text-ink">{String(r.score)}</Num>}
                </span>
                <span className="mt-1 flex items-center gap-2">
                  <span className="h-1 flex-1 overflow-hidden rounded-full bg-card-3">
                    <span className={cn("block h-full rounded-full", fav ? "bg-accent" : "bg-ink-3")} style={{ width: `${Math.max(2, r.p * 100)}%` }} />
                  </span>
                  <Num className={cn("w-9 shrink-0 text-right text-xs", fav ? "text-ink" : "text-ink-2")}>{`${Math.round(r.p * 100)}%`}</Num>
                </span>
                {r.sub && <span className="mt-0.5 block truncate text-[10px] text-ink-3">{r.sub}</span>}
              </span>
              {r.bet ? <PriceButton bet={r.bet} ev={r.ev} /> : <span className="flex h-11 w-[76px] shrink-0 items-center justify-center text-[10px] text-ink-3">no price</span>}
            </div>
          );
        })}
      </div>
      {(chips?.length || edge) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-3.5 py-2 text-[11px] text-ink-3">
          {chips?.map((c) => (
            <span key={c.label}>{c.label} <Num className="text-ink-2">{c.value}</Num></span>
          ))}
          {edge && (
            <span className="ml-auto min-w-0 truncate">Edge <span className="text-ink-2">{edge.label}</span> <Num className="text-pos">{`+${(edge.ev * 100).toFixed(1)}%`}</Num></span>
          )}
        </div>
      )}
    </Link>
  );
}

export interface EdgeItem {
  key: string;
  href: string;
  crests: ReactNode;
  label: string;
  sub: string;
  p: number;
  ev: number;
  bet: Omit<SavedBet, "key" | "savedAt">;
}

/**
 * How strong a bet is for its odds: the Kelly stake, edge divided by the net odds. A 60% shot with a
 * 3% edge beats a 17% shot with an 8% edge, because the longshot's edge rests on the model being right
 * about an upset the market doesn't believe.
 */
export const strength = (e: Pick<EdgeItem, "ev" | "bet">) => e.ev / Math.max(0.02, e.bet.price - 1);
/** The home panel only shows outcomes the model makes at least this likely. */
export const LIKELY = 0.5;

/**
 * Best bets: likely outcomes priced above fair, on the day, else the week, else the likely ones
 * closest to fair, so the panel always has something to watch.
 */
export function EdgesPanel({ day, week, allHref }: { day: EdgeItem[]; week: EdgeItem[]; allHref: string }) {
  // At most two per game, so one mispriced match doesn't fill the list.
  const spread = (x: EdgeItem[]) => { const n = new Map<string, number>(); return x.filter((e) => { const g = e.href.split("?")[0]; n.set(g, (n.get(g) ?? 0) + 1); return n.get(g)! <= 2; }); };
  const likely = (x: EdgeItem[]) => x.filter((e) => e.p >= LIKELY);
  const pos = (x: EdgeItem[]) => spread(likely(x).filter((e) => e.ev > 0).sort((a, b) => strength(b) - strength(a)));
  const today = pos(day), wk = pos(week);
  const mode = today.length ? "day" : wk.length ? "week" : "near";
  const rows = (mode === "day" ? today : mode === "week" ? wk : spread(likely(week).sort((a, b) => b.ev - a.ev))).slice(0, 8);
  const title = mode === "day" ? "Best bets today" : mode === "week" ? "Best bets this week" : "Closest to fair";
  const note = mode === "day" ? "The model gives these 50% or better and the price is above fair. Ranked by edge for the odds."
    : mode === "week" ? "None on this day, so these are the week's: 50% or better, priced above fair."
    : "No likely outcome is priced above fair this week. These are the closest: watch for them to drift.";
  return (
    <section className={PANEL}>
      <header className="flex items-center gap-2.5 border-b border-line px-3.5 py-2.5">
        <span className="min-w-0">
          <span className="block text-sm text-ink">{title}</span>
          <span className="block text-[10px] leading-tight text-ink-3">{note}</span>
        </span>
        <Link to={allHref} className="ml-auto shrink-0 text-xs text-ink-3 hover:text-ink">All</Link>
      </header>
      {rows.length ? (
        <ul>
          {rows.map((e, i) => (
            <li key={e.key} className={cn("border-b border-line last:border-b-0", i >= 4 && "max-lg:hidden")}>
              <Link to={e.href} className="flex items-center gap-2.5 px-3.5 py-2 hover:bg-card-2">
                <span className="flex shrink-0 -space-x-1.5">{e.crests}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{e.label}</span>
                  <span className="block truncate text-[11px] text-ink-3">{e.sub}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-ink-3">
                    <span><Num className="text-ink">{`${Math.round(e.p * 100)}%`}</Num> chance</span>
                    <span>fair <Num className="text-ink-2">{(1 / e.p).toFixed(2)}</Num></span>
                    <span>edge <Num className={e.ev > 0 ? "text-pos" : "text-ink-3"}>{`${e.ev > 0 ? "+" : ""}${(e.ev * 100).toFixed(1)}%`}</Num></span>
                  </span>
                </span>
                <PriceButton bet={e.bet} ev={e.ev} />
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="px-4 py-4 text-sm text-ink-3">No priced games yet.</p>}
    </section>
  );
}
