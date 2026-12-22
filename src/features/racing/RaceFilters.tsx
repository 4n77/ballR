import { useEffect, useRef, useState } from "react";
import { ArrowDownUp, Check, ChevronDown, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  flag, isDebut, marketChances, parseMoney, price, rate, running, settled,
  type Race, type RacingWorld,
} from "@/data/racing/data";

/* ---------- Sort and filter state ---------- */

export type SortKey = "time" | "prize" | "field" | "open" | "banker" | "debut" | "meeting";
export const SORTS: { group: string; items: { key: SortKey; label: string; hint: string }[] }[] = [
  { group: "When", items: [
    { key: "time", label: "Start time", hint: "Soonest first" },
    { key: "meeting", label: "Meeting", hint: "Grouped by course" },
  ] },
  { group: "Race", items: [
    { key: "prize", label: "Prize money", hint: "Richest first" },
    { key: "field", label: "Field size", hint: "Biggest first" },
  ] },
  { group: "Market", items: [
    { key: "open", label: "Most open", hint: "Weakest favourite first" },
    { key: "banker", label: "Strongest favourite", hint: "Shortest favourite first" },
    { key: "debut", label: "Most debutants", hint: "Unknowns first" },
  ] },
];

export type Code = "all" | "flat" | "jumps" | "trot";
export type Surf = "all" | "turf" | "dirt" | "aw";
export type Trip = "all" | "sprint" | "mile" | "middle" | "staying";
export type Size = "all" | "small" | "mid" | "big";
export type Within = "all" | "1h" | "3h";
export interface Filters {
  showDone: boolean; noOdds: boolean;
  code: Code; surface: Surf; trip: Trip; size: Size; within: Within;
  hcap: "all" | "only" | "hide"; maiden: "all" | "only" | "hide";
  debut: boolean; gear: boolean; countries: string[];
}
export const NO_FILTERS: Filters = {
  showDone: false, noOdds: true, code: "all", surface: "all", trip: "all", size: "all", within: "all",
  hcap: "all", maiden: "all", debut: false, gear: false, countries: [],
};

/** Keeps a value in localStorage so sort and filters survive a reload. */
export function useStored<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(key); return s ? { ...init, ...JSON.parse(s) } as T : init; } catch { return init; }
  });
  const set = (x: T) => { setV(x); try { localStorage.setItem(key, JSON.stringify(x)); } catch { /* private mode */ } };
  return [v, set];
}
export function useStoredStr<T extends string>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => (localStorage.getItem(key) as T | null) ?? init);
  return [v, (x: T) => { setV(x); try { localStorage.setItem(key, x); } catch { /* private mode */ } }];
}

/* ---------- Race facts the filters use ---------- */

const isTrot = (r: Race) => /attel|\bmont[eé]\b|trot|harness|pace\b/i.test(r.name);
const isJumps = (r: Race) => /hurdle|chase|national hunt|bumper|\bnh\b/i.test(`${r.name} ${r.type}`);
const surfOf = (r: Race): Surf => (/turf/i.test(r.surface) ? "turf" : /dirt/i.test(r.surface) ? "dirt" : "aw");
const tripOf = (r: Race): Trip | null => (r.f == null ? null : r.f < 7 ? "sprint" : r.f <= 9.5 ? "mile" : r.f <= 13 ? "middle" : "staying");
const fieldOf = (r: Race) => r.runners.filter(running).length;
const hasOdds = (r: Race) => r.runners.some((x) => price(x) != null);
const isMaiden = (r: Race) => /maiden/i.test(r.name);
const hasGear = (r: Race) => r.runners.some((x) => running(x) && x.extra?.insights?.some((i) => /^FIRST_TIME/.test(i.type)));
const favChance = (r: Race) => { const m = marketChances(r); return m.size ? Math.max(...m.values()) : null; };
const prizeOf = (r: Race) => parseMoney(r.prize)?.[0] ?? 0;
function debutants(w: RacingWorld, r: Race) {
  const m = w.meeting.get(r.meeting);
  return rate(w, r, m).filter((x) => running(x.r) && isDebut(x.r, x.form)).length;
}

export const TRIP_LABEL: Record<Exclude<Trip, "all">, string> = { sprint: "Sprint, under 7f", mile: "Mile, 7f to 9.5f", middle: "Middle, to 13f", staying: "Staying, over 13f" };

export function applyFilters(w: RacingWorld, races: Race[], f: Filters, sort: SortKey) {
  const now = Date.now() / 1000;
  const debutCache = new Map<number, number>();
  const deb = (r: Race) => { let n = debutCache.get(r.id); if (n == null) { n = debutants(w, r); debutCache.set(r.id, n); } return n; };
  const out = races.filter((r) => {
    const done = settled(r) || r.t <= now - 300;
    if (done && !f.showDone) return false;
    if (!f.noOdds && !hasOdds(r)) return false;
    if (f.code === "flat" && (isJumps(r) || isTrot(r))) return false;
    if (f.code === "jumps" && !isJumps(r)) return false;
    if (f.code === "trot" && !isTrot(r)) return false;
    if (f.surface !== "all" && surfOf(r) !== f.surface) return false;
    if (f.trip !== "all" && tripOf(r) !== f.trip) return false;
    const n = fieldOf(r);
    if (f.size === "small" && n > 8) return false;
    if (f.size === "mid" && (n < 9 || n > 12)) return false;
    if (f.size === "big" && n < 13) return false;
    if (f.within !== "all" && (done || r.t - now > (f.within === "1h" ? 3600 : 10800))) return false;
    if (f.hcap === "only" && !r.hcap) return false;
    if (f.hcap === "hide" && r.hcap) return false;
    if (f.maiden === "only" && !isMaiden(r)) return false;
    if (f.maiden === "hide" && isMaiden(r)) return false;
    if (f.gear && !hasGear(r)) return false;
    if (f.countries.length && !f.countries.includes(w.meeting.get(r.meeting)?.track.cc.toLowerCase() ?? "")) return false;
    if (f.debut && deb(r) === 0) return false;
    return true;
  });
  const by: Record<SortKey, (a: Race, b: Race) => number> = {
    time: (a, b) => a.t - b.t,
    meeting: (a, b) => (w.meeting.get(a.meeting)?.track.name ?? "").localeCompare(w.meeting.get(b.meeting)?.track.name ?? "") || a.t - b.t,
    prize: (a, b) => prizeOf(b) - prizeOf(a) || a.t - b.t,
    field: (a, b) => fieldOf(b) - fieldOf(a) || a.t - b.t,
    open: (a, b) => (favChance(a) ?? 2) - (favChance(b) ?? 2) || a.t - b.t,
    banker: (a, b) => (favChance(b) ?? -1) - (favChance(a) ?? -1) || a.t - b.t,
    debut: (a, b) => deb(b) - deb(a) || a.t - b.t,
  };
  return out.sort(by[sort]);
}

/** Active filters as removable chips. */
export function activeChips(f: Filters): { key: string; label: string; clear: Partial<Filters> }[] {
  const c: { key: string; label: string; clear: Partial<Filters> }[] = [];
  if (f.showDone) c.push({ key: "done", label: "Finished shown", clear: { showDone: false } });
  if (!f.noOdds) c.push({ key: "odds", label: "Priced races only", clear: { noOdds: true } });
  if (f.within !== "all") c.push({ key: "within", label: `Off within ${f.within === "1h" ? "1 hour" : "3 hours"}`, clear: { within: "all" } });
  if (f.code !== "all") c.push({ key: "code", label: { flat: "Flat", jumps: "Jumps", trot: "Trot" }[f.code], clear: { code: "all" } });
  if (f.surface !== "all") c.push({ key: "surf", label: { turf: "Turf", dirt: "Dirt", aw: "All-weather" }[f.surface], clear: { surface: "all" } });
  if (f.trip !== "all") c.push({ key: "trip", label: TRIP_LABEL[f.trip].split(",")[0], clear: { trip: "all" } });
  if (f.size !== "all") c.push({ key: "size", label: { small: "8 or fewer runners", mid: "9 to 12 runners", big: "13+ runners" }[f.size], clear: { size: "all" } });
  if (f.hcap !== "all") c.push({ key: "hcap", label: f.hcap === "only" ? "Handicaps" : "No handicaps", clear: { hcap: "all" } });
  if (f.maiden !== "all") c.push({ key: "maiden", label: f.maiden === "only" ? "Maidens" : "No maidens", clear: { maiden: "all" } });
  if (f.debut) c.push({ key: "debut", label: "Has debutants", clear: { debut: false } });
  if (f.gear) c.push({ key: "gear", label: "First-time gear", clear: { gear: false } });
  for (const cc of f.countries) c.push({ key: `cc-${cc}`, label: `${flag(cc)} ${cc.toUpperCase()}`, clear: { countries: f.countries.filter((x) => x !== cc) } });
  return c;
}
export const filterCount = (f: Filters) => activeChips(f).length;

/* ---------- Popover shell ---------- */

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  return { open, setOpen, ref };
}
const MENU = "absolute right-0 top-[calc(100%+6px)] z-40 origin-top-right rounded-xl border border-line-2 bg-card/95 shadow-2xl shadow-black/40 backdrop-blur-xl animate-[menu-in_120ms_ease-out]";

/** A menu like the ones on macOS: grouped options with a tick beside the current one. */
export function SortMenu({ value, onChange }: { value: SortKey; onChange: (k: SortKey) => void }) {
  const { open, setOpen, ref } = usePopover();
  const cur = SORTS.flatMap((g) => g.items).find((x) => x.key === value)!;
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs", open ? "border-line-2 bg-card-2 text-ink" : "border-line bg-card text-ink-2 hover:border-line-2")}>
        <ArrowDownUp size={12} className="text-accent" /> <span className="text-ink-3">Sort</span> {cur.label} <ChevronDown size={12} className={cn("transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div role="menu" className={cn(MENU, "w-60 p-1")}>
          {SORTS.map((g, gi) => (
            <div key={g.group} className={cn(gi > 0 && "mt-1 border-t border-line pt-1")}>
              <div className="px-2.5 pt-1 pb-0.5 text-[10px] text-ink-3">{g.group}</div>
              {g.items.map((x) => (
                <button key={x.key} role="menuitemradio" aria-checked={x.key === value} onClick={() => { onChange(x.key); setOpen(false); }}
                  className="group flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-accent hover:text-accent-ink">
                  <Check size={13} className={cn("shrink-0", x.key === value ? "text-accent group-hover:text-accent-ink" : "invisible")} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs">{x.label}</span>
                    <span className="block text-[10px] text-ink-3 group-hover:text-accent-ink/70">{x.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Seg<T extends string>({ value, onChange, opts }: { value: T; onChange: (v: T) => void; opts: [T, string][] }) {
  return (
    <div className="flex rounded-lg bg-card-3 p-0.5">
      {opts.map(([v, t]) => (
        <button key={v} onClick={() => onChange(v)} className={cn("h-7 min-w-0 flex-1 truncate rounded-md px-1.5 text-[11px] transition-colors", v === value ? "bg-card text-ink shadow-sm" : "text-ink-3 hover:text-ink-2")}>{t}</button>
      ))}
    </div>
  );
}
function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button onClick={() => onChange(!on)} role="switch" aria-checked={on} className="flex w-full items-center gap-3 py-1.5 text-left">
      <span className="min-w-0 flex-1"><span className="block text-xs text-ink">{label}</span>{hint && <span className="block text-[10px] text-ink-3">{hint}</span>}</span>
      <span className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", on ? "bg-accent" : "bg-card-3")}>
        <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-[left]", on ? "left-[18px]" : "left-0.5")} />
      </span>
    </button>
  );
}
const Head = ({ children }: { children: React.ReactNode }) => <div className="mt-3 mb-1.5 text-[10px] text-ink-3 uppercase first:mt-0">{children}</div>;

/** Show, hide and narrow the race list. Counts update live so you can see what each choice leaves. */
export function FilterMenu({ f, onChange, countries, total, shown }: { f: Filters; onChange: (f: Filters) => void; countries: string[]; total: number; shown: number }) {
  const { open, setOpen, ref } = usePopover();
  const n = filterCount(f);
  const set = (p: Partial<Filters>) => onChange({ ...f, ...p });
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs", n ? "border-accent/60 bg-accent-soft text-accent" : open ? "border-line-2 bg-card-2 text-ink" : "border-line bg-card text-ink-2 hover:border-line-2")}>
        <SlidersHorizontal size={12} /> Filters {n > 0 && <span className="rounded-full bg-accent px-1.5 text-[10px] leading-4 text-accent-ink">{n}</span>}
      </button>
      {open && (
        <div className={cn(MENU, "flex max-h-[75vh] w-[min(calc(100vw-24px),360px)] flex-col")}>
          <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
            <span className="text-sm text-ink">Filters</span>
            <span className="flex items-center gap-2">
              {n > 0 && <button onClick={() => onChange(NO_FILTERS)} className="inline-flex items-center gap-1 text-[11px] text-ink-3 hover:text-ink"><RotateCcw size={11} /> Reset</button>}
              <button onClick={() => setOpen(false)} aria-label="Close" className="rounded-md p-1 text-ink-3 hover:bg-card-2 hover:text-ink"><X size={14} /></button>
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3">
            <Head>Show</Head>
            <div className="divide-y divide-line rounded-lg bg-card-2/60 px-3">
              <Toggle on={f.showDone} onChange={(v) => set({ showDone: v })} label="Finished races" hint="Results stay on the card" />
              <Toggle on={f.noOdds} onChange={(v) => set({ noOdds: v })} label="Races without prices" hint="Bookmakers not up yet" />
            </div>
            <Head>Off within</Head>
            <Seg value={f.within} onChange={(v) => set({ within: v })} opts={[["all", "Any time"], ["1h", "1 hour"], ["3h", "3 hours"]]} />
            <Head>Code</Head>
            <Seg value={f.code} onChange={(v) => set({ code: v })} opts={[["all", "All"], ["flat", "Flat"], ["jumps", "Jumps"], ["trot", "Trot"]]} />
            <Head>Surface</Head>
            <Seg value={f.surface} onChange={(v) => set({ surface: v })} opts={[["all", "All"], ["turf", "Turf"], ["dirt", "Dirt"], ["aw", "All-weather"]]} />
            <Head>Trip</Head>
            <Seg value={f.trip} onChange={(v) => set({ trip: v })} opts={[["all", "All"], ["sprint", "Sprint"], ["mile", "Mile"], ["middle", "Middle"], ["staying", "Staying"]]} />
            {f.trip !== "all" && <p className="mt-1 text-[10px] text-ink-3">{TRIP_LABEL[f.trip]}</p>}
            <Head>Runners</Head>
            <Seg value={f.size} onChange={(v) => set({ size: v })} opts={[["all", "Any"], ["small", "≤ 8"], ["mid", "9 to 12"], ["big", "13+"]]} />
            <Head>Race type</Head>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2"><span className="w-16 text-[11px] text-ink-2">Handicap</span><div className="flex-1"><Seg value={f.hcap} onChange={(v) => set({ hcap: v })} opts={[["all", "Either"], ["only", "Only"], ["hide", "Hide"]]} /></div></div>
              <div className="flex items-center gap-2"><span className="w-16 text-[11px] text-ink-2">Maiden</span><div className="flex-1"><Seg value={f.maiden} onChange={(v) => set({ maiden: v })} opts={[["all", "Either"], ["only", "Only"], ["hide", "Hide"]]} /></div></div>
            </div>
            <Head>Angles</Head>
            <div className="divide-y divide-line rounded-lg bg-card-2/60 px-3">
              <Toggle on={f.debut} onChange={(v) => set({ debut: v })} label="Has a debutant" hint="At least one horse having its first run" />
              <Toggle on={f.gear} onChange={(v) => set({ gear: v })} label="First-time gear" hint="Blinkers, visor, cheekpieces or tongue strap on for the first time" />
            </div>
            {countries.length > 1 && (<>
              <Head>Country</Head>
              <div className="flex flex-wrap gap-1.5">
                {countries.map((cc) => {
                  const on = f.countries.includes(cc);
                  return (
                    <button key={cc} onClick={() => set({ countries: on ? f.countries.filter((x) => x !== cc) : [...f.countries, cc] })}
                      className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs", on ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>
                      <span className="text-sm leading-none">{flag(cc)}</span> {cc.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </>)}
          </div>
          <div className="flex items-center gap-2 border-t border-line px-3.5 py-2.5">
            <span className="flex-1 text-[11px] text-ink-3"><span className="text-ink">{shown}</span> of {total} races</span>
            <button onClick={() => setOpen(false)} className="h-8 rounded-lg bg-accent px-4 text-xs text-accent-ink">Show {shown}</button>
          </div>
        </div>
      )}
    </div>
  );
}
