import { useMemo, useState } from "react";
import { useAsync } from "@/data/hooks";
import { soccerWorld, type SoccerWorld } from "@/data/soccer/world";
import { matchModel, playerProps, type MatchModel, type Outcome, type PlayerProp } from "@/data/soccer/markets";
import type { RawFixture } from "@/data/soccer/types";
import { useSettings } from "@/store/settings";
import { formatOdds } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Num } from "@/components/ui";

/** Pass false to skip loading (a page that only sometimes needs it). */
export function useSoccer(on = true) {
  return useAsync(() => (on ? soccerWorld() : Promise.resolve(null)), [on]);
}

/** Models are pure functions of the data, so each fixture's is worked out once. */
const modelCache = new WeakMap<RawFixture, MatchModel>();
export function modelFor(w: SoccerWorld, f: RawFixture) {
  let m = modelCache.get(f);
  if (!m) { m = matchModel(w, f); modelCache.set(f, m); }
  return m;
}
const propCache = new WeakMap<RawFixture, PlayerProp[]>();
export function propsFor(w: SoccerWorld, f: RawFixture) {
  let p = propCache.get(f);
  if (!p) { p = playerProps(w, f, modelFor(w, f)); propCache.set(f, p); }
  return p;
}

export function useModel(w: SoccerWorld | null, f: RawFixture | undefined) {
  return useMemo(() => (w && f ? modelFor(w, f) : null), [w, f]);
}

/** Club names without the suffixes that add nothing. */
export const clubName = (name: string) => name.replace(/\s+(FC|AFC|CF)$/i, "").replace(/^(AFC|FC)\s+/i, "").replace(" & Hove Albion", "");

export function useOdds() {
  const fmt = useSettings((s) => s.oddsFormat);
  return (x: number) => (Number.isFinite(x) && x > 1 ? formatOdds(x, fmt) : "-");
}

/* ------------------------------------------------------------------ media */

const failed = new Set<string>();
function Img({ src, alt, className, style, fallback }: { src: string; alt: string; className?: string; style?: React.CSSProperties; fallback: React.ReactNode }) {
  const [, bump] = useState(0);
  if (failed.has(src)) return <>{fallback}</>;
  return (
    <img
      src={src} alt={alt} loading="lazy" decoding="async" className={className} style={style}
      onError={() => { failed.add(src); bump((n) => n + 1); }}
    />
  );
}

export function Crest({ w, id, size = 20, className }: { w: SoccerWorld; id: number; size?: number; className?: string }) {
  const t = w.teams.get(id);
  const name = t ? clubName(t.name) : "";
  return (
    <Img
      src={t?.logo ?? ""} alt={name} className={cn("inline-block shrink-0 object-contain", className)} style={{ width: size, height: size }}
      fallback={<span className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-card-3 text-ink-2", className)} style={{ width: size, height: size, fontSize: size * 0.36 }}>{name.slice(0, 3).toUpperCase()}</span>}
    />
  );
}

export function Face({ w, id, size = 36, team }: { w: SoccerWorld; id: number; size?: number; team?: number }) {
  const p = w.players.get(id);
  const b = Math.round(size * 0.44);
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      <span className="absolute inset-0 overflow-hidden rounded-full border border-line bg-card-2">
        <Img src={p?.photo ?? ""} alt={p?.name ?? ""} className="absolute inset-0 h-full w-full object-cover object-top"
          fallback={<span className="absolute inset-0 flex items-center justify-center text-[10px] text-ink-3">{(p?.short ?? "?").slice(0, 2)}</span>} />
      </span>
      {team != null && (
        <span className="absolute -right-1 -bottom-1 flex items-center justify-center rounded-full border border-line bg-bg" style={{ width: b, height: b }}>
          <Crest w={w} id={team} size={Math.round(b * 0.78)} />
        </span>
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ edges and prices */

export const evTone = (ev: number) => (ev >= 0.02 ? "text-pos" : ev <= -0.02 ? "text-neg" : "text-ink-3");

export function EdgeTag({ ev, className }: { ev: number; className?: string }) {
  const good = ev > 0;
  return (
    <span className={cn("inline-flex h-5 items-center rounded-[4px] px-1.5 text-[11px]", good ? "bg-pos-soft text-pos" : "bg-card-3 text-ink-3", className)}>
      <Num>{`${good ? "+" : ""}${(ev * 100).toFixed(1)}%`}</Num>
    </span>
  );
}

/** One outcome: label, model chance, fair price, best book price and edge. */
export function OutcomeCells({ o, compact }: { o: Outcome; compact?: boolean }) {
  const odds = useOdds();
  return (
    <>
      <span className="text-right text-sm text-ink"><Num>{`${Math.round(o.p * 100)}%`}</Num></span>
      <span className="text-right text-xs text-ink-2"><Num>{odds(o.fair)}</Num></span>
      <span className="text-right text-xs">
        {o.book ? (
          <span className="block leading-tight">
            <Num className="text-ink">{odds(o.book.best)}</Num>
            {!compact && <span className="block max-w-[84px] truncate text-[10px] text-ink-3">{o.book.by}</span>}
          </span>
        ) : <span className="text-ink-3">-</span>}
      </span>
      <span className="text-right">{o.ev !== undefined ? <EdgeTag ev={o.ev} /> : null}</span>
    </>
  );
}
