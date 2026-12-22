import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Zap } from "lucide-react";
import { Num, PANEL } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { SavedBet } from "@/store/bets";
import { PriceButton } from "./PriceButton";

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

const FORM: Record<string, string> = { W: "bg-pos", D: "bg-ink-3", L: "bg-neg", O: "bg-yellow" };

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
            <div key={r.key} className={cn("flex items-center gap-2.5", r.minor && "opacity-90")}>
              <span className="flex w-6 shrink-0 justify-center">{r.crest}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className={cn("truncate", r.minor ? "text-xs text-ink-2" : "text-sm text-ink", fav && "text-ink")}>{r.name}</span>
                  {r.form && (
                    <span className="flex shrink-0 gap-[3px]" aria-label={`Form ${r.form.join(" ")}`}>
                      {r.form.map((x, i) => <span key={i} className={cn("h-1.5 w-1.5 rounded-full", FORM[x] ?? "bg-card-3")} />)}
                    </span>
                  )}
                  {r.score != null && <Num className="ml-auto text-sm text-ink">{String(r.score)}</Num>}
                </span>
                <span className="mt-1 flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-card-3">
                    <span className="block h-full rounded-full" style={{ width: `${Math.max(2, r.p * 100)}%`, background: r.color, opacity: fav ? 1 : 0.55 }} />
                  </span>
                  <Num className={cn("w-9 shrink-0 text-right text-xs", fav ? "text-ink" : "text-ink-2")}>{`${Math.round(r.p * 100)}%`}</Num>
                </span>
                {r.sub && <span className="mt-0.5 block truncate text-[10px] text-ink-3">{r.sub}</span>}
              </span>
              {r.bet ? <PriceButton bet={r.bet} ev={r.ev} size={r.minor ? "sm" : "md"} /> : <span className={cn("flex shrink-0 items-center justify-center text-[10px] text-ink-3", r.minor ? "w-[62px]" : "w-[74px]")}>no price</span>}
            </div>
          );
        })}
      </div>
      {(chips?.length || edge) && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-3.5 py-2">
          {chips?.map((c) => (
            <span key={c.label} className="inline-flex items-center gap-1 rounded-[5px] bg-card-2 px-1.5 py-0.5 text-[10px] text-ink-3">
              {c.label} <Num className={c.tone ?? "text-ink-2"}>{c.value}</Num>
            </span>
          ))}
          {edge && (
            <span className="ml-auto inline-flex min-w-0 items-center gap-1 rounded-[5px] bg-pos-soft px-1.5 py-0.5 text-[10px] text-pos">
              <Zap size={10} /> <span className="truncate">{edge.label}</span> <Num>{`+${(edge.ev * 100).toFixed(1)}%`}</Num>
            </span>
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
 * Best value: edges on the day, else the week's, else the prices closest to fair, so the panel always
 * says something true about the board.
 */
export function EdgesPanel({ day, week, allHref }: { day: EdgeItem[]; week: EdgeItem[]; allHref: string }) {
  // At most two per game, so one mispriced match doesn't fill the list.
  const spread = (x: EdgeItem[]) => { const n = new Map<string, number>(); return x.filter((e) => { const g = e.href.split("?")[0]; n.set(g, (n.get(g) ?? 0) + 1); return n.get(g)! <= 2; }); };
  const pos = (x: EdgeItem[]) => spread(x.filter((e) => e.ev > 0).sort((a, b) => b.ev - a.ev));
  const today = pos(day), wk = pos(week);
  const mode = today.length ? "day" : wk.length ? "week" : "near";
  const rows = (mode === "day" ? today : mode === "week" ? wk : spread([...week].sort((a, b) => b.ev - a.ev))).slice(0, 8);
  const title = mode === "day" ? "Best edges today" : mode === "week" ? "Best edges this week" : "Closest to value";
  const note = mode === "day" ? `${today.length} priced ${today.length === 1 ? "outcome beats" : "outcomes beat"} the model on this day.`
    : mode === "week" ? "Nothing beats the model on this day, so these are the week's best."
    : "No price beats the model this week. These are the nearest to fair: watch for them to drift.";
  return (
    <section className={PANEL}>
      <header className="flex items-center gap-2.5 border-b border-line px-3.5 py-2.5">
        <span className={cn("flex h-7 w-7 items-center justify-center rounded-lg", mode === "near" ? "bg-card-3 text-ink-2" : "bg-pos-soft text-pos")}><Zap size={15} /></span>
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
                  <span className="mt-0.5 flex items-center gap-1.5 text-[10px]">
                    <span className="text-ink-3">Model <Num className="text-ink-2">{`${Math.round(e.p * 100)}%`}</Num></span>
                    <Num className={cn("rounded-[3px] px-1", e.ev > 0 ? "bg-pos-soft text-pos" : "bg-card-3 text-ink-3")}>{`${e.ev > 0 ? "+" : ""}${(e.ev * 100).toFixed(1)}%`}</Num>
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
