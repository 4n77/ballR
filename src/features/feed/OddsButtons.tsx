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

export function OddsButtons({ prop, price, market, size = "md" }: { prop: Prop; price: BookPrice; market: MarketDef; size?: "md" | "sm" }) {
  const fmt = useSettings((s) => s.oddsFormat);
  const favs = useFavourites((s) => s.props);
  const toggleFav = useFavourites((s) => s.toggleProp);
  const inSlip = useSlip((s) => s.legs.find((l) => l.propId === prop.id));
  const add = useSlip((s) => s.add);
  const remove = useSlip((s) => s.remove);
  const toast = useUi((s) => s.showToast);
  const [side, setSide] = useState<"over" | "under">(inSlip?.side ?? (prop.lean === "under" ? "under" : "over"));
  const yes = market.kind === "yesno";

  const Side = ({ s }: { s: "over" | "under" }) => {
    const odds = s === "over" ? price.over : price.under;
    const fav = favs.includes(`${prop.id}|${s}`);
    const active = side === s;
    return (
      <div
        className={cn(
          "flex min-w-0 flex-1 items-center rounded-md border transition-colors duration-150",
          size === "md" ? "h-11" : "h-9",
          active ? "border-line-2 bg-card-3" : "border-transparent bg-card-2",
        )}
      >
        <button
          onClick={() => setSide(s)}
          aria-pressed={active}
          aria-label={`${s === "over" ? (yes ? "Yes" : "Over") : yes ? "No" : "Under"} at ${formatOdds(odds, fmt)}`}
          className="flex h-full min-w-0 flex-1 items-center justify-center gap-1 pl-1.5 text-sm"
        >
          <span className="text-ink-3">{s === "over" ? (yes ? "Y" : "O") : yes ? "N" : "U"}</span>
          <span className={s === "over" ? "text-pos" : "text-neg"}>
            <Num>{formatOdds(odds, fmt)}</Num>
          </span>
        </button>
        <button
          onClick={() => {
            toggleFav(prop.id, s);
            toast(fav ? "Removed from favourites" : "Saved to favourites");
          }}
          aria-label={fav ? "Remove from favourites" : "Add to favourites"}
          aria-pressed={fav}
          className="flex h-full w-7 shrink-0 items-center justify-center pr-1 text-ink-3 hover:text-ink"
        >
          <Star size={14} className={fav ? "fill-accent text-accent" : ""} />
        </button>
      </div>
    );
  };

  return (
    <div className="flex items-center gap-1.5">
      <Side s="over" />
      <Side s="under" />
      <button
        onClick={() => {
          if (inSlip && inSlip.side === side) {
            remove(prop.id);
            toast("Removed from bet slip");
          } else {
            add({ propId: prop.id, side, book: price.book, line: price.line, odds: side === "over" ? price.over : price.under });
            toast("Added to bet slip");
          }
        }}
        aria-label={inSlip && inSlip.side === side ? "Remove from bet slip" : "Add to bet slip"}
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full border transition-colors duration-150",
          size === "md" ? "h-11 w-11" : "h-9 w-9",
          inSlip && inSlip.side === side ? "border-accent bg-accent text-accent-ink" : "border-line-2 text-ink hover:bg-card-2",
        )}
      >
        {inSlip && inSlip.side === side ? <Check size={18} /> : <Plus size={18} />}
      </button>
    </div>
  );
}
