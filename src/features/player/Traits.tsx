import { useState } from "react";
import { useAdapter, useAsync } from "@/data/hooks";
import { cn } from "@/lib/cn";
import type { Trait } from "@/data/types";

/**
 * Strength and weakness pills under the player's name. Each is a fixed threshold on this
 * season's box scores (see getTraits); tap one to see the numbers behind it.
 */
export function TraitPills({ playerId }: { playerId: string }) {
  const adapter = useAdapter();
  const traits = useAsync(() => (adapter.getTraits ? adapter.getTraits(playerId) : Promise.resolve([])), [playerId]);
  return <TraitList list={traits.data ?? []} />;
}

/** The pills for a list worked out elsewhere (soccer and NHL build theirs from their own data). */
export function TraitList({ list }: { list: Trait[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!list.length) return null;
  const shown = list.find((t) => t.key === open);
  return (
    <div className="px-4 pb-3">
      <div className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4">
        {list.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setOpen(open === t.key ? null : t.key)}
            aria-expanded={open === t.key}
            className={cn(
              "h-6 rounded-full border px-2 text-[11px] whitespace-nowrap transition-colors",
              t.kind === "strength" ? "border-pos/30 bg-pos-soft text-pos" : "border-neg/30 bg-neg-soft text-neg",
              open === t.key && (t.kind === "strength" ? "border-pos" : "border-neg"),
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {shown && <p className="mt-1.5 text-xs text-ink-2">{shown.label}: {shown.detail}.</p>}
    </div>
  );
}
