import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { ArrowUpRight, Lock } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Sheet } from "@/components/Sheet";
import { SPORTS } from "@/data/sports";
import { SportLogo } from "@/components/SportLogo";
import { useSettings } from "@/store/settings";
import { useUi } from "@/store/ui";
import { cn } from "@/lib/cn";

type Meta = (typeof SPORTS)[number];

/** House order. Sports in season come first in this order, then the ones between seasons, in the same order. */
const PREFERRED = ["nba", "afl", "nfl", "soccer", "nhl", "darts", "wnba", "euroleague", "racing", "tennis"];
const BY_ID = new Map(SPORTS.map((s) => [s.id as string, s]));
const pref = (id: string) => { const i = PREFERRED.indexOf(id); return i < 0 ? PREFERRED.length + SPORTS.findIndex((s) => s.id === id) : i; };
const active = (s: Meta) => s.status === "live" || s.status === "external";
const DEFAULT_ORDER = SPORTS.slice().sort((a, b) => Number(active(b)) - Number(active(a)) || pref(a.id) - pref(b.id)).map((s) => s.id as string);

/** The saved order, with any sport added since slotted in where the default puts it. */
function merged(saved: string[]) {
  if (!saved.length) return DEFAULT_ORDER;
  const out = saved.filter((id) => BY_ID.has(id));
  for (const id of DEFAULT_ORDER) if (!out.includes(id)) out.splice(Math.min(DEFAULT_ORDER.indexOf(id), out.length), 0, id);
  return out;
}

const HOLD_MS = 280; // touch: hold this long to pick a tile up, so taps and scrolling still work
const SLOP = 8;

interface Press { id: string; x: number; y: number; touch: boolean; timer?: number }
interface Drag { id: string; x: number; y: number; gx: number; gy: number }

export function SportPicker() {
  const open = useUi((s) => s.sheet === "sport");
  const close = useUi((s) => s.close);
  const sport = useSettings((s) => s.sport);
  const setSport = useSettings((s) => s.setSport);
  const saved = useSettings((s) => s.sportOrder);
  const setSaved = useSettings((s) => s.setSportOrder);
  const nav = useNavigate();

  const stored = useMemo(() => merged(saved), [saved]);
  const [order, setOrder] = useState(stored);
  const [drag, setDrag] = useState<Drag | null>(null);
  useEffect(() => { if (!drag) setOrder(stored); }, [stored, drag]);

  const grid = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<string, HTMLDivElement>());
  const press = useRef<Press | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const orderRef = useRef(order);
  orderRef.current = order;
  const before = useRef<Map<string, { x: number; y: number }> | null>(null);
  const suppressClick = useRef(false);

  // Where each tile sits in the grid, ignoring any transform on it.
  const slots = () => new Map([...els.current].map(([id, el]) => [id, { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }]));

  // Keep the lifted tile under the finger, wherever its slot now is.
  const place = () => {
    const d = dragRef.current, g = grid.current;
    const el = d && els.current.get(d.id);
    if (!d || !el || !g) return;
    const r = g.getBoundingClientRect();
    el.style.transition = "none";
    el.style.transform = `translate(${d.x - d.gx - (r.left + el.offsetLeft)}px, ${d.y - d.gy - (r.top + el.offsetTop)}px) scale(1.04)`;
  };

  // Slide the other tiles from where they were to their new slots.
  useLayoutEffect(() => {
    const prev = before.current;
    before.current = null;
    if (prev) {
      for (const [id, el] of els.current) {
        if (id === dragRef.current?.id) continue;
        const p = prev.get(id);
        if (!p) continue;
        const dx = p.x - el.offsetLeft, dy = p.y - el.offsetTop;
        if (!dx && !dy) continue;
        el.style.transition = "none";
        el.style.transform = `translate(${dx}px, ${dy}px)`;
        void el.offsetWidth;
        el.style.transition = "transform 200ms cubic-bezier(.2,.8,.2,1)";
        el.style.transform = "";
      }
    }
    place();
  }, [order]);

  const start = (id: string, x: number, y: number) => {
    const el = els.current.get(id);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const d = { id, x, y, gx: x - r.left, gy: y - r.top };
    dragRef.current = d;
    setDrag(d);
    suppressClick.current = true;
    navigator.vibrate?.(8);
    place();
  };

  const move = (x: number, y: number) => {
    const d = dragRef.current, g = grid.current;
    if (!d || !g) return;
    d.x = x; d.y = y;
    place();
    const r = g.getBoundingClientRect();
    const px = x - r.left, py = y - r.top;
    for (const [id, s] of slots()) {
      if (id === d.id || px < s.x || px > s.x + s.w || py < s.y || py > s.y + s.h) continue;
      const cur = orderRef.current;
      const next = cur.filter((k) => k !== d.id);
      next.splice(cur.indexOf(id), 0, d.id);
      before.current = new Map([...slots()].map(([k, v]) => [k, { x: v.x, y: v.y }]));
      setOrder(next);
      break;
    }
  };

  const end = (commit: boolean) => {
    const p = press.current;
    if (p?.timer) window.clearTimeout(p.timer);
    press.current = null;
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    const el = els.current.get(d.id);
    if (el) { el.style.transition = "transform 180ms cubic-bezier(.2,.8,.2,1)"; el.style.transform = ""; }
    setDrag(null);
    if (commit) {
      const o = orderRef.current;
      setSaved(o.join() === DEFAULT_ORDER.join() ? [] : o);
    }
    window.setTimeout(() => { suppressClick.current = false; }, 0);
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const p = press.current;
      if (dragRef.current) { move(e.clientX, e.clientY); return; }
      if (!p) return;
      const far = Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP;
      if (p.touch) { if (far) end(false); } // a swipe before the hold is a scroll
      else if (far) start(p.id, e.clientX, e.clientY);
    };
    const onUp = () => end(true);
    const onCancel = () => end(false);
    // While a tile is lifted, a finger moving must not scroll the sheet.
    const onTouch = (e: TouchEvent) => { if (dragRef.current) e.preventDefault(); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("touchmove", onTouch, { passive: false });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("touchmove", onTouch);
    };
  });

  const down = (id: string) => (e: RPointerEvent) => {
    if (e.button !== 0) return;
    const touch = e.pointerType !== "mouse";
    const p: Press = { id, x: e.clientX, y: e.clientY, touch };
    if (touch) p.timer = window.setTimeout(() => { if (press.current === p) start(id, p.x, p.y); }, HOLD_MS);
    press.current = p;
  };

  const pick = (s: Meta) => { setSport(s.id); close(); nav("/"); };
  const custom = saved.length > 0;

  return (
    <Sheet open={open} onClose={() => { end(false); close(); }} title="Choose a sport" subtitle="Hold a sport and drag it to change the order." size="lg">
      <div ref={grid} className="relative grid grid-cols-2 gap-2 sm:grid-cols-3">
        {order.map((id) => {
          const s = BY_ID.get(id);
          if (!s) return null;
          return (
            <div
              key={id}
              ref={(el) => { if (el) els.current.set(id, el); else els.current.delete(id); }}
              onPointerDown={down(id)}
              onClickCapture={(e) => { if (suppressClick.current) { e.preventDefault(); e.stopPropagation(); } }}
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
              className={cn("relative select-none [-webkit-touch-callout:none]", drag?.id === id && "z-10 cursor-grabbing [&>*]:shadow-2xl [&>*]:shadow-black/50")}
            >
              {s.status === "external" && s.href ? <ExternalSport s={s} onGo={close} /> : <SportTile s={s} active={s.id === sport} onPick={() => pick(s)} />}
            </div>
          );
        })}
      </div>
      {custom && (
        <div className="mt-3 flex justify-end">
          <button onClick={() => setSaved([])} className="text-xs text-ink-3 hover:text-ink">Reset order</button>
        </div>
      )}
    </Sheet>
  );
}

function SportTile({ s, active, onPick }: { s: Meta; active: boolean; onPick: () => void }) {
  const live = s.status === "live";
  return (
    <button
      aria-disabled={!live}
      onClick={() => { if (live) onPick(); }}
      className={cn(
        "relative flex h-full min-h-24 w-full flex-col justify-between gap-2 rounded-lg border p-3 text-left transition-colors duration-150",
        live && active && "border-accent bg-accent-soft",
        live && !active && "border-line bg-card hover:border-line-2",
        !live && "cursor-default border-line bg-card",
        !live && !s.starts && "opacity-45",
      )}
    >
      <span className="flex items-center justify-between gap-2"><span className={cn("min-w-0 truncate text-ink", s.short.length > 8 ? "text-sm tracking-tight sm:text-lg sm:tracking-normal" : "text-lg")}>{s.short}</span><span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center overflow-hidden"><SportLogo sport={s} size={26} /></span></span>
      <span className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1">
        <span className="text-[11px] leading-tight text-ink-3">{s.name}</span>
        {live && s.beta ? (
          <span className="shrink-0 rounded-[3px] bg-[#8b5cf6]/20 px-1 py-px text-[9px] tracking-wider text-[#9d7bff]">BETA</span>
        ) : live ? (
          <span className={cn("shrink-0 text-[9px] tracking-wider", active ? "text-accent" : "text-ink-3")}>
            {active ? "ACTIVE" : "LIVE"}
          </span>
        ) : s.starts ? (
          <span className="shrink-0 rounded-[3px] bg-yellow-soft px-1 py-px text-[9px] tracking-wider whitespace-nowrap text-yellow">{s.offseason ? `BACK ${s.starts}` : `STARTS ${s.starts}`}</span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-0.5 text-[9px] tracking-wider text-ink-3">
            <Lock size={10} /> SOON
          </span>
        )}
      </span>
    </button>
  );
}

/**
 * A sport that lives on a sister site with its own subscription. Styled as a way out, not a tab:
 * its brand, the arrow, and "Take me to" make clear it leaves runthestats.
 */
function ExternalSport({ s, onGo }: { s: Meta; onGo: () => void }) {
  return (
    <a
      href={s.href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onGo}
      draggable={false}
      aria-label={`${s.name}: take me to ${s.brand}. Opens in a new tab.`}
      className="group relative flex h-full min-h-24 flex-col justify-between gap-2 rounded-lg border border-dashed border-line-2 bg-card p-3 text-left transition-colors duration-150 hover:border-accent"
    >
      <span className="flex items-center justify-between gap-2">
        <span className="text-lg text-ink">{s.short}</span>
        <SportLogo sport={s} size={30} />
      </span>
      <span className="flex items-center justify-between gap-1">
        <span className="text-[11px] leading-tight text-ink-2 group-hover:text-ink">Open {s.brand}</span>
        <ArrowUpRight size={13} className="shrink-0 text-accent" />
      </span>
    </a>
  );
}
