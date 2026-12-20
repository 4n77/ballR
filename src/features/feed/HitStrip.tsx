import { cn } from "@/lib/cn";

/** Recent results as small columns against the line. Taller = bigger number; colour = over or under. */
export function HitStrip({ values, line, className, height = 22 }: { values: number[]; line: number; className?: string; height?: number }) {
  const max = Math.max(line * 1.4, ...values, 1);
  return (
    <div className={cn("relative flex items-end gap-[2px]", className)} style={{ height }} aria-label={`${values.filter((v) => v > line).length} of ${values.length} over ${line}`}>
      <span className="absolute inset-x-0 border-t border-dashed border-ink-3" style={{ bottom: `${(line / max) * 100}%` }} />
      {values.map((v, i) => (
        <span
          key={i}
          className={cn("min-w-[3px] flex-1 rounded-t-[1px]", v > line ? "bg-pos" : v < line ? "bg-neg" : "bg-ink-3")}
          style={{ height: `${Math.max(2, (v / max) * 100)}%`, opacity: 0.55 + (0.45 * (i + 1)) / values.length }}
        />
      ))}
    </div>
  );
}

export function rateTone(r: number) {
  return r >= 0.7 ? "text-pos" : r <= 0.3 ? "text-neg" : "text-ink";
}
