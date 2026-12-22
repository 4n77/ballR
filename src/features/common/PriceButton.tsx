import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";
import { betKey, useBets, type SavedBet } from "@/store/bets";
import { useOdds } from "@/features/soccer/common";

/**
 * The best real price for an outcome and the book offering it. Tap to save it (it works inside a
 * link without following it). The price is green when it beats the model's fair price.
 */
export function PriceButton({ bet, ev, className }: {
  bet: Omit<SavedBet, "key" | "savedAt">;
  ev?: number;
  className?: string;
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
        "flex h-11 w-[76px] shrink-0 flex-col items-center justify-center rounded-md border leading-none transition-colors",
        saved ? "border-accent bg-accent-soft" : "border-line-2 bg-card-2 hover:border-ink-3",
        className,
      )}
    >
      <Num className={cn("text-[15px]", saved ? "text-accent" : good ? "text-pos" : "text-ink")}>{odds(bet.price)}</Num>
      <span className="mt-1 max-w-full truncate px-1 text-[9px] text-ink-3">{bet.book}</span>
    </button>
  );
}
