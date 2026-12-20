import { cn } from "@/lib/cn";
import { Num } from "@/components/ui";

export function HitBar({ hits, className, showCount = true }: { hits: boolean[]; className?: string; showCount?: boolean }) {
  const n = hits.filter(Boolean).length;
  const tone = n >= 7 ? "text-pos" : n <= 3 ? "text-neg" : "text-ink";
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="flex flex-1 gap-[3px]" aria-label={`${n} of ${hits.length} hit`}>
        {hits.map((h, i) => (
          <span key={i} className={cn("h-1.5 min-w-1 flex-1 rounded-[2px]", h ? "bg-pos" : "bg-neg")} />
        ))}
      </div>
      {showCount && (
        <span className={cn("text-sm", tone)}>
          <Num>{`${n}/${hits.length}`}</Num>
        </span>
      )}
    </div>
  );
}
