import { useState } from "react";
import { useAsync } from "@/data/hooks";
import { nhlShots, nhlWorld, teamLogo, type NhlWorld } from "@/data/nhl/world";
import { nhlModel, nhlProps, type NhlModel, type NhlProp } from "@/data/nhl/model";
import type { RawFixture } from "@/data/nhl/types";
import type { Team } from "@/data/types";
import { useSettings } from "@/store/settings";
import { cn } from "@/lib/cn";

/** Pass false to skip loading (a page that only sometimes needs it). */
export function useNhl(on = true) {
  return useAsync(() => (on ? nhlWorld() : Promise.resolve(null)), [on]);
}
export function useNhlShots() {
  return useAsync(() => nhlShots(), []);
}

const modelCache = new WeakMap<RawFixture, NhlModel>();
export function modelFor(w: NhlWorld, f: RawFixture) {
  let m = modelCache.get(f);
  if (!m) { m = nhlModel(w, f); modelCache.set(f, m); }
  return m;
}
const propCache = new WeakMap<RawFixture, NhlProp[]>();
export function propsFor(w: NhlWorld, f: RawFixture) {
  let p = propCache.get(f);
  if (!p) { p = nhlProps(w, f, modelFor(w, f)); propCache.set(f, p); }
  return p;
}

/** "Panthers", or the place for teams better known by it. */
export const nick = (w: NhlWorld, id: number) => w.teams.get(id)?.common ?? "";
export const abbrOf = (w: NhlWorld, id: number) => w.teams.get(id)?.abbr ?? "";

/** Outcome labels carry {H} and {A} for the two teams. */
export const fill = (w: NhlWorld, f: { h: number; a: number }, s: string) => s.replace("{H}", nick(w, f.h)).replace("{A}", nick(w, f.a));

const teamCache = new Map<string, Team>();
export function asTeam(w: NhlWorld, id: number, dark: boolean): Team {
  const k = `${id}|${dark}`;
  let t = teamCache.get(k);
  if (!t) {
    const x = w.teams.get(id);
    t = { id: String(id), name: x?.common ?? "", city: (x?.name ?? "").replace(x?.common ?? "", "").trim(), abbr: x?.abbr ?? "", logo: x ? teamLogo(x.abbr, dark) : undefined };
    teamCache.set(k, t);
  }
  return t;
}
export const useDark = () => useSettings((s) => s.theme) === "dark";

const failed = new Set<string>();
function Img({ src, alt, className, style, fallback }: { src: string; alt: string; className?: string; style?: React.CSSProperties; fallback: React.ReactNode }) {
  const [, bump] = useState(0);
  if (!src || failed.has(src)) return <>{fallback}</>;
  return <img src={src} alt={alt} loading="lazy" decoding="async" className={className} style={style} onError={() => { failed.add(src); bump((n) => n + 1); }} />;
}

export function Crest({ w, id, size = 20, className }: { w: NhlWorld; id: number; size?: number; className?: string }) {
  const dark = useDark();
  const t = w.teams.get(id);
  return (
    <Img src={t ? teamLogo(t.abbr, dark) : ""} alt={t?.common ?? ""} className={cn("inline-block shrink-0 object-contain", className)} style={{ width: size, height: size }}
      fallback={<span className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-card-3 text-ink-2", className)} style={{ width: size, height: size, fontSize: size * 0.34 }}>{t?.abbr ?? "?"}</span>} />
  );
}

export function Face({ w, id, size = 36, team }: { w: NhlWorld; id: number; size?: number; team?: number }) {
  const p = w.players.get(id);
  const b = Math.round(size * 0.44);
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      <span className="absolute inset-0 overflow-hidden rounded-full border border-line bg-card-2">
        <Img src={p?.head ?? ""} alt={p?.name ?? ""} className="absolute inset-0 h-full w-full object-cover object-top"
          fallback={<span className="absolute inset-0 flex items-center justify-center text-[10px] text-ink-3">{p?.num ?? (p?.short ?? "?").slice(0, 2)}</span>} />
      </span>
      {team != null && (
        <span className="absolute -right-1 -bottom-1 flex items-center justify-center rounded-full border border-line bg-bg" style={{ width: b, height: b }}>
          <Crest w={w} id={team} size={Math.round(b * 0.8)} />
        </span>
      )}
    </span>
  );
}

export const POS_NAME: Record<string, string> = { C: "Centre", L: "Left wing", R: "Right wing", D: "Defence", G: "Goalie" };
const tidy = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
export const injLabel = (inj: [string, string, string]) => tidy(inj[0]);
/** Out for the game: everything but day-to-day. */
export const isOut = (inj: [string, string, string] | null) => !!inj && !/day-to-day|questionable|probable/i.test(inj[0]);
