import { useAsync } from "@/data/hooks";
import { dartsWorld, type DartsWorld, type RawFixture } from "@/data/darts/world";
import { dartsModel, dartsProps, type DModel, type DProp } from "@/data/darts/model";
import { cn } from "@/lib/cn";

export function useDarts(on = true) {
  return useAsync(() => (on ? dartsWorld() : Promise.resolve(null)), [on]);
}

const modelCache = new WeakMap<RawFixture, DModel>();
export function modelFor(w: DartsWorld, f: RawFixture) {
  let m = modelCache.get(f);
  if (!m) { m = dartsModel(w, f); modelCache.set(f, m); }
  return m;
}
const propCache = new WeakMap<RawFixture, DProp[]>();
export function propsFor(w: DartsWorld, f: RawFixture) {
  let p = propCache.get(f);
  if (!p) { p = dartsProps(w, modelFor(w, f)); propCache.set(f, p); }
  return p;
}

export const P1_C = "var(--accent)";
export const P2_C = "#9d7bff";
export const sideColor = (i: 0 | 1) => (i === 0 ? P1_C : P2_C);

export const nameOf = (w: DartsWorld, id: number) => w.players.get(id)?.n ?? "Unknown";
export const shortOf = (w: DartsWorld, id: number) => {
  const n = nameOf(w, id).trim().split(/\s+/);
  return n.length > 1 ? n.slice(1).join(" ") : n[0];
};
/** Labels carry {1} and {2} for the two players. */
export const fill = (w: DartsWorld, f: { p: [number, number] }, s: string) => s.replace("{1}", shortOf(w, f.p[0])).replace("{2}", shortOf(w, f.p[1]));

/** A round badge: the flag, with initials under it when there's room. */
export function PlayerBadge({ w, id, size = 32, color, className }: { w: DartsWorld; id: number; size?: number; color?: string; className?: string }) {
  const p = w.players.get(id);
  const ini = (p?.n ?? "?").split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span className={cn("relative inline-flex shrink-0 items-center justify-center rounded-full border bg-card-2", className)}
      style={{ width: size, height: size, borderColor: color ? `color-mix(in srgb, ${color} 55%, transparent)` : "var(--line)" }} aria-hidden>
      <span style={{ fontSize: size * (size >= 40 ? 0.42 : 0.5), lineHeight: 1 }}>{p?.flag ?? "🎯"}</span>
      {size >= 40 && <span className="absolute -bottom-1 rounded-[3px] bg-bg px-1 text-[9px] leading-[13px] text-ink-2">{ini}</span>}
    </span>
  );
}

export const betOf = (w: DartsWorld, f: RawFixture, market: { id: string; title: string }, o: { key: string; label: string; p: number; book?: { best: number; by: string } }, fair = false) => {
  const label = fill(w, f, o.label);
  const price = o.book && !fair ? o.book.best : 1 / Math.max(0.001, o.p);
  return {
    sport: "darts" as const, game: f.id, t: f.t, market: market.id, marketTitle: fill(w, f, market.title), outcome: o.key, label,
    h: f.p[0], a: f.p[1], price, book: o.book && !fair ? o.book.by : "Fair", p: o.p,
    href: `/darts/match/${f.id}?tab=markets`, sub: `${nameOf(w, f.p[0])} v ${nameOf(w, f.p[1])}`,
  };
};

/** Last five results, newest last. */
export const formLetters = (w: DartsWorld, id: number, before = Infinity) =>
  (w.byPlayer.get(id) ?? []).filter((m) => m.t < before).slice(0, 5).reverse().map((m) => (m.won ? "W" : "L"));

export const scoreText = (f: RawFixture) => (f.sc ? `${f.sc[0]}-${f.sc[1]}` : "");
