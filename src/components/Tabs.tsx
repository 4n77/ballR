import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Horizontal underline tabs that scroll on small screens and keep the active tab in view. */
export function UnderlineTabs({
  value, onChange, items, trailing, className,
}: {
  value: string;
  onChange: (v: string) => void;
  items: { value: string; label: ReactNode }[];
  trailing?: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current?.querySelector<HTMLElement>(`[data-v="${CSS.escape(value)}"]`);
      setBar(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
    };
    measure();
    window.addEventListener("resize", measure);
    document.fonts?.ready.then(measure);
    return () => window.removeEventListener("resize", measure);
  }, [value, items.length]);
  useEffect(() => {
    const strip = ref.current;
    const el = strip?.querySelector<HTMLElement>(`[data-v="${CSS.escape(value)}"]`);
    if (strip && el && (el.offsetLeft < strip.scrollLeft || el.offsetLeft + el.offsetWidth > strip.scrollLeft + strip.clientWidth)) {
      strip.scrollTo({ left: el.offsetLeft - 16, behavior: "smooth" });
    }
  }, [value]);
  return (
    <div className={cn("flex items-stretch border-b border-line", className)}>
      <div ref={ref} role="tablist" className="no-scrollbar relative flex min-w-0 flex-1 gap-5 overflow-x-auto px-4">
        {items.map((it) => (
          <button
            key={it.value}
            data-v={it.value}
            role="tab"
            aria-selected={value === it.value}
            onClick={() => onChange(it.value)}
            className={cn(
              "relative shrink-0 py-3 text-sm whitespace-nowrap transition-colors duration-150",
              value === it.value ? "text-ink" : "text-ink-3 hover:text-ink-2",
            )}
          >
            {it.label}
          </button>
        ))}
        {bar && (
          <span
            aria-hidden
            className="pointer-events-none absolute bottom-0 left-0 h-0.5 bg-accent transition-[transform,width] duration-250 ease-[var(--ease-out)]"
            style={{ width: bar.width, transform: `translateX(${bar.left}px)` }}
          />
        )}
      </div>
      {trailing && <div className="flex shrink-0 items-center border-l border-line px-2">{trailing}</div>}
    </div>
  );
}

/** Grid of section tiles used on the player page. */
export function TileTabs({
  value, onChange, items,
}: {
  value: string;
  onChange: (v: string) => void;
  items: { value: string; label: string; icon: ReactNode }[];
}) {
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cn(
            "flex h-16 flex-col items-center justify-center gap-1.5 rounded-md border text-xs transition-colors duration-150",
            value === it.value ? "border-line-2 bg-card-3 text-ink" : "border-line bg-card text-ink-3 hover:text-ink-2",
          )}
        >
          <span className={cn(value === it.value ? "text-accent" : "")}>{it.icon}</span>
          {it.label}
        </button>
      ))}
    </div>
  );
}

/** Every tab at once, an icon over a short label, sharing the full width so nothing scrolls. */
export function IconTabs({
  value, onChange, items, className, rows = 2,
}: {
  value: string;
  onChange: (v: string) => void;
  items: { value: string; label: string; short?: string; icon: ReactNode }[];
  className?: string;
  /** Tabs wrap onto this many rows, each tab a square tile. */
  rows?: number;
}) {
  const cols = Math.ceil(items.length / rows);
  return (
    <div role="tablist" className={cn("grid gap-1.5 px-3 py-2", className)} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {items.map((it) => {
        const on = value === it.value;
        return (
          <button
            key={it.value}
            role="tab"
            aria-selected={on}
            aria-label={it.label}
            title={it.label}
            onClick={() => onChange(it.value)}
            className={cn(
              "flex h-[54px] min-w-0 flex-col items-center justify-center gap-1 rounded-lg border transition-colors duration-150",
              on ? "border-accent bg-accent-soft text-accent" : "border-line-2 bg-card text-ink-3 hover:border-ink-3 hover:text-ink-2",
            )}
          >
            {it.icon}
            <span className={cn("text-[11px] leading-none whitespace-nowrap", on ? "text-ink" : "")}>{it.short ?? it.label}</span>
          </button>
        );
      })}
    </div>
  );
}
