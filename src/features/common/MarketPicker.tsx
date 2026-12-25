import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface MarketOption {
  id: string;
  label: string;
  /** Tonight's line, when there is one. */
  line?: string | null;
  /** Greyed: no line tonight. */
  dim?: boolean;
}

/**
 * The stat on screen as one bubble; tap for every market in a dropdown, with lines where there are any.
 * `lineNow` is the line for what's selected right now (a quarter or half when one is picked).
 */
export function MarketPicker({ options, value, lineNow, onPick, label = "Stat" }: {
  options: MarketOption[]; value: string; lineNow?: string | null; onPick: (id: string) => void; label?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const cur = options.find((o) => o.id === value) ?? options[0];
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  if (!cur) return null;
  return (
    <div ref={box} className="relative min-w-0">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="listbox" aria-label={label}
        className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border border-accent bg-accent-soft px-3 text-sm text-ink">
        <span className="truncate">{cur.label}</span>
        {lineNow ? <span className="text-accent"><Num>{lineNow}</Num></span> : null}
        <ChevronDown size={14} className={cn("shrink-0 text-ink-2 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div role="listbox" className="anim-fade absolute top-full left-0 z-40 mt-1.5 max-h-[60vh] w-[min(320px,calc(100vw-24px))] overflow-y-auto rounded-xl border border-line-2 bg-card p-1.5 shadow-xl">
          <div className="grid grid-cols-2 gap-1">
            {options.map((o) => {
              const on = o.id === value;
              return (
                <button key={o.id} type="button" role="option" aria-selected={on} onClick={() => { onPick(o.id); setOpen(false); }}
                  className={cn("flex h-9 items-center justify-between gap-2 rounded-full border px-3 text-left text-sm transition-colors",
                    on ? "border-accent bg-accent-soft text-ink" : o.dim ? "border-transparent text-ink-3 hover:bg-card-2" : "border-line text-ink-2 hover:bg-card-2 hover:text-ink")}>
                  <span className="truncate">{o.label}</span>
                  {o.line ? <span className={on ? "text-accent" : "text-ink-3"}><Num>{o.line}</Num></span> : null}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
