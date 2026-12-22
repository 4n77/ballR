import { Bookmark, BookmarkCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { betKey, useBets, type SavedBet } from "@/store/bets";
import { useUi } from "@/store/ui";

/** Save or unsave anything as a bookmark. Works inside a link without following it. */
export function BookmarkButton({ bet, className, size = 16, label }: { bet: Omit<SavedBet, "key" | "savedAt">; className?: string; size?: number; label?: string }) {
  const key = betKey(bet);
  const on = useBets((s) => s.bets.some((x) => x.key === key));
  const toggle = useBets((s) => s.toggle);
  const toast = useUi((s) => s.showToast);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Remove bookmark: ${bet.label}` : `Bookmark ${bet.label}`}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); const now = toggle(bet); toast(now ? "Bookmarked" : "Bookmark removed"); }}
      className={cn("inline-flex shrink-0 items-center justify-center gap-1 rounded-[6px] border transition-colors", label ? "h-8 px-2.5 text-xs" : "h-8 w-8", on ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-3 hover:border-accent hover:text-accent", className)}
    >
      {on ? <BookmarkCheck size={size} /> : <Bookmark size={size} />}
      {label}
    </button>
  );
}
