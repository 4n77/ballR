import { Bookmark, BookmarkCheck, Check, Plus } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { formatOdds } from "@/lib/format";
import { Num } from "@/components/ui";
import { useSettings } from "@/store/settings";
import { pickKey, useFavourites } from "@/store/favourites";
import { useSlip } from "@/store/slip";
import { useUi } from "@/store/ui";
import { useSide } from "@/store/side";
import type { BookPrice, MarketDef, Prop } from "@/data/types";

/** Joined Over/Under price control plus an add-to-slip button. Picking a side sets what "+" adds. */
export function OddsButtons({ prop, price, market, size = "md", side: controlled, onSide }: {
  prop: Prop; price: BookPrice; market: MarketDef; size?: "md" | "sm"; side?: "over" | "under"; onSide?: (s: "over" | "under") => void;
}) {
  const fmt = useSettings((s) => s.oddsFormat);
  const inSlip = useSlip((s) => s.legs.find((l) => l.propId === prop.id));
  const add = useSlip((s) => s.add);
  const remove = useSlip((s) => s.remove);
  const toast = useUi((s) => s.showToast);
  const shared = useSide((s) => s.side);
  const [local, setLocal] = useState<"over" | "under" | null>(null);
  // Follows the shared over/under switch unless this card picked a side itself.
  const side = controlled ?? local ?? inSlip?.side ?? shared;
  const setSide = (s: "over" | "under") => (onSide ? onSide(s) : setLocal(s));
  const yes = market.kind === "yesno";
  const added = inSlip && inSlip.side === side && inSlip.line === price.line;
  const h = size === "md" ? "h-10" : "h-9";

  return (
    <div className="flex items-center gap-1.5">
      <div className={cn("flex flex-1 overflow-hidden rounded-[6px] border border-line-2", h)} role="radiogroup" aria-label="Side">
        {(["over", "under"] as const).map((s, i) => {
          const odds = s === "over" ? price.over : price.under;
          const on = side === s;
          const label = s === "over" ? (yes ? "Yes" : "Over") : yes ? "No" : "Under";
          return (
            <button
              key={s}
              role="radio"
              aria-checked={on}
              aria-label={`${label} ${formatOdds(odds, fmt)}`}
              onClick={() => setSide(s)}
              className={cn(
                "flex min-w-0 flex-1 items-center justify-between gap-1 px-2.5 text-sm transition-colors duration-150",
                i === 1 && "border-l border-line-2",
                on ? "bg-card-3" : "hover:bg-card-2",
              )}
            >
              <span className="text-xs text-ink-3">{s === "over" ? (yes ? "Y" : "O") : yes ? "N" : "U"}</span>
              <span className={on ? (s === "over" ? "text-pos" : "text-neg") : "text-ink-2"}>
                <Num>{formatOdds(odds, fmt)}</Num>
              </span>
            </button>
          );
        })}
      </div>
      <button
        onClick={() => {
          if (added) {
            remove(prop.id);
            toast("Removed from bet slip");
          } else {
            add({ propId: prop.id, side, book: price.book, line: price.line, odds: side === "over" ? price.over : price.under });
            toast(`${side === "over" ? (yes ? "Yes" : "Over") : yes ? "No" : "Under"} added to bet slip`);
          }
        }}
        aria-label={added ? "Remove from bet slip" : "Add to bet slip"}
        className={cn(
          "flex shrink-0 items-center justify-center rounded-[6px] border transition-colors duration-150",
          h,
          size === "md" ? "w-10" : "w-9",
          added ? "border-accent bg-accent text-accent-ink" : "border-line-2 text-ink hover:border-accent hover:text-accent",
        )}
      >
        {added ? <Check size={16} strokeWidth={2.5} /> : <Plus size={16} strokeWidth={2.5} />}
      </button>
    </div>
  );
}

/** Bookmark this prop as a pick: the line shown and the side on the shared over/under switch. */
export function FavStar({ prop, line, odds, className }: { prop: Prop; line?: number; odds?: { over: number; under: number }; className?: string }) {
  const side = useSide((s) => s.side);
  const L = line ?? prop.line;
  const key = pickKey({ playerId: prop.playerId, marketId: prop.marketId, line: L, side });
  const on = useFavourites((s) => s.picks.some((p) => p.key === key));
  const toggle = useFavourites((s) => s.togglePick);
  const toast = useUi((s) => s.showToast);
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        const now = toggle({ sport: prop.sport, playerId: prop.playerId, marketId: prop.marketId, line: L, side, odds: (odds ?? prop)[side], gameId: prop.gameId });
        toast(now ? `Saved ${side} ${L}` : "Pick removed");
      }}
      aria-label={on ? "Remove pick" : `Save ${side} ${L} as a pick`}
      aria-pressed={on}
      className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] hover:text-ink", on ? "text-accent" : "text-ink-3", className)}
    >
      {on ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
    </button>
  );
}
