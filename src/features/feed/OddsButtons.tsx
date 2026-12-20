import { Check, Plus, Star } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { formatOdds } from "@/lib/format";
import { Num } from "@/components/ui";
import { useSettings } from "@/store/settings";
import { useFavourites } from "@/store/favourites";
import { useSlip } from "@/store/slip";
import { useUi } from "@/store/ui";
import type { BookPrice, MarketDef, Prop } from "@/data/types";

/** Joined Over/Under price control plus an add-to-slip button. Picking a side sets what "+" adds. */
export function OddsButtons({ prop, price, market, size = "md" }: { prop: Prop; price: BookPrice; market: MarketDef; size?: "md" | "sm" }) {
  const fmt = useSettings((s) => s.oddsFormat);
  const inSlip = useSlip((s) => s.legs.find((l) => l.propId === prop.id));
  const add = useSlip((s) => s.add);
  const remove = useSlip((s) => s.remove);
  const toast = useUi((s) => s.showToast);
  const [side, setSide] = useState<"over" | "under">(inSlip?.side ?? (prop.lean === "under" ? "under" : "over"));
  const yes = market.kind === "yesno";
  const added = inSlip && inSlip.side === side;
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

export function FavStar({ prop, className }: { prop: Prop; className?: string }) {
  const favs = useFavourites((s) => s.props);
  const toggle = useFavourites((s) => s.toggleProp);
  const toast = useUi((s) => s.showToast);
  const side = favs.find((k) => k.startsWith(`${prop.id}|`))?.split("|")[1] as "over" | "under" | undefined;
  const on = Boolean(side);
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        toggle(prop.id, side ?? (prop.lean === "under" ? "under" : "over"));
        toast(on ? "Removed from favourites" : "Saved to favourites");
      }}
      aria-label={on ? "Remove from favourites" : "Save to favourites"}
      aria-pressed={on}
      className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] text-ink-3 hover:text-ink", className)}
    >
      <Star size={15} className={on ? "fill-accent text-accent" : ""} />
    </button>
  );
}
