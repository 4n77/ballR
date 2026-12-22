import { Bookmark, BookmarkCheck } from "lucide-react";
import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";
import { betKey, useBets, type SavedBet } from "@/store/bets";
import { useOdds } from "@/features/soccer/common";

/**
 * The best real price for an outcome and the book offering it. Tap to save it (it works inside a
 * link without following it). Green when it beats the model's fair price.
 */
export function PriceButton({ bet, ev, className, size = "md" }: {
  bet: Omit<SavedBet, "key" | "savedAt">;
  ev?: number;
  className?: string;
  size?: "sm" | "md";
}) {
  const odds = useOdds();
  const key = betKey(bet);
  const saved = useBets((s) => s.bets.some((x) => x.key === key));
  const toggle = useBets((s) => s.toggle);
  const good = ev !== undefined && ev > 0;
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`${bet.label} at ${odds(bet.price)} with ${bet.book}. ${saved ? "Saved, tap to remove" : "Tap to save"}`}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggle(bet); }}
      className={cn(
        "group relative flex shrink-0 flex-col items-center justify-center rounded-md border leading-none transition-colors",
        size === "md" ? "h-11 w-[74px]" : "h-9 w-[62px]",
        saved ? "border-accent bg-accent-soft" : good ? "border-pos/50 bg-pos-soft hover:border-pos" : "border-line-2 bg-card-2 hover:border-accent",
        className,
      )}
    >
      <Num className={cn(size === "md" ? "text-[15px]" : "text-sm", saved ? "text-accent" : good ? "text-pos" : "text-ink")}>{odds(bet.price)}</Num>
      <span className="mt-1 max-w-full truncate px-1 text-[9px] text-ink-3">{bet.book}</span>
      <span className={cn("absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full border", saved ? "border-accent bg-accent text-bg" : "border-line-2 bg-card text-ink-3 opacity-0 group-hover:opacity-100")}>
        {saved ? <BookmarkCheck size={10} /> : <Bookmark size={10} />}
      </span>
    </button>
  );
}
