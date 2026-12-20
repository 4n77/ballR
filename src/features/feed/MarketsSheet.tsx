import { useEffect, useMemo, useState } from "react";
import { GripVertical, Lock, Search } from "lucide-react";
import {
  DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Sheet } from "@/components/Sheet";
import { Button, Toggle } from "@/components/ui";
import { useAdapter, useMarkets } from "@/data/hooks";
import { useMarketPrefs } from "@/store/markets";
import { useUi } from "@/store/ui";
import { cn } from "@/lib/cn";
import type { MarketDef } from "@/data/types";

function Row({ m, on, onToggle, dragDisabled }: { m: MarketDef; on: boolean; onToggle: () => void; dragDisabled: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: m.id, disabled: dragDisabled });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex h-14 items-center gap-3 border-b border-line bg-raised last:border-b-0",
        isDragging && "relative z-10 rounded-md border border-line-2 bg-card-2",
      )}
    >
      <button
        {...attributes}
        {...listeners}
        aria-label={`Reorder ${m.label}`}
        disabled={dragDisabled}
        className={cn("flex h-10 w-8 touch-none items-center justify-center text-ink-3", dragDisabled ? "opacity-30" : "cursor-grab active:cursor-grabbing")}
      >
        <GripVertical size={16} />
      </button>
      <span className={cn("flex-1 text-base", on ? "text-ink" : "text-ink-3")}>{m.label}</span>
      {m.locked ? (
        <span className="flex w-10 justify-center text-ink-3" title="Always shown">
          <Lock size={16} />
        </span>
      ) : (
        <Toggle checked={on} onChange={onToggle} label={`Show ${m.label}`} />
      )}
    </li>
  );
}

export function MarketsSheet() {
  const open = useUi((s) => s.sheet === "markets");
  const close = useUi((s) => s.close);
  const adapter = useAdapter();
  const { all, hidden } = useMarkets();
  const save = useMarketPrefs((s) => s.save);
  const [order, setOrder] = useState<string[]>([]);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");

  useEffect(() => {
    if (open) {
      setOrder(all.map((m) => m.id));
      setOff(new Set(hidden));
      setQ("");
    }
  }, [open, all, hidden]);

  const byId = useMemo(() => Object.fromEntries(adapter.markets.map((m) => [m.id, m])), [adapter]);
  const shown = order.filter((id) => !off.has(id)).length;
  const filtered = q ? order.filter((id) => byId[id].label.toLowerCase().includes(q.toLowerCase())) : order;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    setOrder((o) => arrayMove(o, o.indexOf(String(e.active.id)), o.indexOf(String(e.over!.id))));
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Customise markets"
      subtitle={`${shown} of ${order.length} shown`}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            size="lg"
            onClick={() => { setOrder(adapter.markets.map((m) => m.id)); setOff(new Set()); }}
          >
            Reset
          </Button>
          <Button variant="primary" size="lg" onClick={() => { save(adapter.sport, order, [...off]); close(); }}>
            Save
          </Button>
        </div>
      }
    >
      <label className="sticky top-0 z-20 flex h-11 items-center gap-2 rounded-md border border-line bg-card px-3">
        <Search size={16} className="text-ink-3" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search markets"
          className="h-full flex-1 bg-transparent text-base outline-none placeholder:text-ink-3"
        />
      </label>
      <p className="mt-3 mb-1 text-sm text-ink-3">Hide markets you don't bet. Drag to reorder.</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={filtered} strategy={verticalListSortingStrategy}>
          <ul>
            {filtered.map((id) => (
              <Row
                key={id}
                m={byId[id]}
                on={!off.has(id)}
                dragDisabled={Boolean(q)}
                onToggle={() =>
                  setOff((s) => {
                    const n = new Set(s);
                    if (n.has(id)) n.delete(id); else n.add(id);
                    return n;
                  })
                }
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {!filtered.length && <p className="py-8 text-center text-sm text-ink-3">No markets match "{q}".</p>}
    </Sheet>
  );
}
