import { useState, type ReactNode } from "react";
import { Card, Num, Segmented, SectionHeader, Skeleton } from "@/components/ui";
import { useAdapter, useAsync } from "@/data/hooks";
import { surname } from "@/features/common/StatWeb";
import { RankChip } from "@/features/common/NextCard";
import { cn } from "@/lib/cn";
import { useView } from "../view";

const snapshot = () => import("@/data/adapters/nfl/snapshot");
const DEPTHS = ["Deep", "Intermediate", "Short", "Behind LOS"];
const DEPTH_SHORT = ["Deep", "Mid", "Short", "Behind"];
const DEPTH_SUB = ["20+ yds", "10-19 yds", "0-9 yds", "screens, flats"];
const DIRS = ["Outside L", "Middle", "Outside R"];
/** Share of the field's height for each band, deep at the top. */
const BAND = [30, 25, 27, 18];
const WINDOWS = [{ value: "3", label: "L3" }, { value: "5", label: "L5" }, { value: "10", label: "L10" }, { value: "all", label: "Season" }];
const TURF = "repeating-linear-gradient(to bottom, #1f4a2c 0 24px, #1b4227 24px 48px)";

/**
 * Where his targets land on the field, by depth past the line of scrimmage and side, next to a second
 * field for tonight's defence: what it gives up to his position in each zone, ranked against the league.
 */
export function NflZonesSection() {
  const v = useView();
  const adapter = useAdapter();
  const opp = v.data.opponent;
  const pos = v.data.player.position;
  const posName = adapter.positionNames[pos] ?? `${pos}s`;
  const last = surname(v.data.player.name);
  const [win, setWin] = useState("all");
  const z = useAsync(() => snapshot().then((m) => m.getTargetZones(v.data.player.id, opp.id, win === "all" ? null : Number(win))), [v.data.player.id, opp.id, win]);
  if (z.data === null || (z.data && z.data.total < 5 && win === "all")) return null;
  const cells = z.data?.cells ?? [];
  const n = z.data?.teams ?? 32;
  const hot = cells.slice().sort((a, b) => b.share - a.share)[0];
  // Best fit: where he lives and they leak. Weight his share by how soft the zone is.
  const fit = cells.filter((c) => c.n >= 2).sort((a, b) => b.share * (b.rank / n) - a.share * (a.rank / n))[0];
  const soft = cells.slice().sort((a, b) => b.rank - a.rank)[0];
  const maxShare = Math.max(0.01, ...cells.map((c) => c.share));
  const name = (c: { depth: number; dir: number }) => `${DEPTHS[c.depth].toLowerCase()} ${DIRS[c.dir].toLowerCase()}`;
  return (
    <Card>
      <SectionHeader
        title="Target map"
        sub={`Where ${last} gets targeted, by air yards past the line and side of the field, and what ${opp.abbr} gives up to ${posName} in each zone.`}
        right={<Segmented size="sm" value={win} onChange={setWin} options={WINDOWS} />}
      />
      {!z.data ? <Skeleton className="mx-4 mb-4 h-72" /> : (
        <div className="px-4 pb-4">
          <div className="mb-3 grid grid-cols-3 gap-2">
            <Tile k="His hot zone" v={hot?.n ? name(hot) : "-"} sub={hot?.n ? `${Math.round(hot.share * 100)}% of targets, ${hot.ypt.toFixed(1)} yds a target` : "No targets"} tone="text-accent" />
            <Tile k={`${opp.abbr} softest zone`} v={soft ? name(soft) : "-"} sub={soft ? `${soft.allowed.toFixed(1)} tgts a game to ${pos}s, #${soft.rank} of ${n}` : ""} tone="text-yellow" />
            <Tile k="Best fit" v={fit ? name(fit) : "-"} sub={fit ? `He sees ${Math.round(fit.share * 100)}%, ${opp.abbr} ranks #${fit.rank} of ${n}` : "Not enough targets"} tone={fit && fit.rank * 30 / n >= 19 ? "text-pos" : "text-ink"} />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Field
              title={`${last}'s targets`} badge={`${z.data.total} tgts · ${z.data.games} gms`}
              cells={cells}
              heat={(c) => ({ colour: "190,242,100", a: 0.08 + (c.share / maxShare) * 0.55 })}
              main={(c) => `${Math.round(c.share * 100)}%`}
              sub={(c) => (c.n ? [`${c.n} tgt`, `${Math.round(c.catch * 100)}% caught · ${c.ypt.toFixed(1)} Y/T`] : ["no targets"])}
              tip={(c) => `${name(c)}: ${c.n} targets, ${Math.round(c.catch * 100)}% caught, ${c.ypt.toFixed(1)} yards a target`}
            />
            <Field
              title={`${opp.abbr} defence v ${posName}`} badge={`${z.data.dTotal} tgts · ${z.data.dGames} gms`}
              cells={cells}
              heat={(c) => { const r = (c.rank * 30) / n; return r >= 19 ? { colour: "52,211,153", a: 0.12 + ((r - 19) / 11) * 0.45 } : r <= 11 ? { colour: "248,113,113", a: 0.12 + ((11 - r) / 11) * 0.4 } : { colour: "255,255,255", a: 0.04 }; }}
              main={(c) => c.allowed.toFixed(1)}
              sub={(c) => { const vs = c.lgAllowed ? c.allowed / c.lgAllowed - 1 : 0; return [`${vs > 0 ? "+" : ""}${Math.round(vs * 100)}% v avg`, `${Math.round(c.dCatch * 100)}% caught · ${c.dYpt.toFixed(1)} Y/T`]; }}
              chip={(c) => <RankChip rank={c.rank} n={n} />}
              tip={(c) => `${name(c)}: ${opp.abbr} allows ${c.allowed.toFixed(2)} targets a game to ${posName} (league ${c.lgAllowed.toFixed(2)}), ${Math.round(c.dCatch * 100)}% caught, ${c.dYpt.toFixed(1)} yards a target. #${c.rank} of ${n}, #1 allows the fewest.`}
            />
          </div>
          <p className="mt-2 text-[10px] leading-snug text-ink-3">
            From play-by-play. Depth is air yards at the catch point past the line of scrimmage; sides are from the offence's view. Left: share of his targets per zone, with catch rate and yards a target. Right: targets a game {opp.abbr} allows to {posName} per zone over {win === "all" ? "the season" : `its last ${win} games`}, against the league average. Chips: #1 allows the fewest, green the most.
          </p>
        </div>
      )}
    </Card>
  );
}

function Tile({ k, v, sub, tone }: { k: string; v: string; sub: string; tone: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-card-2 px-2 py-1.5 sm:px-3 sm:py-2">
      <div className="truncate text-[9px] tracking-wide text-ink-3 uppercase sm:text-[10px]">{k}</div>
      <div className={cn("text-xs capitalize sm:text-sm", tone)}>{v}</div>
      <div className="hidden text-[11px] text-ink-3 sm:block"><Num>{sub}</Num></div>
    </div>
  );
}

type Cell = import("@/data/adapters/nfl/snapshot").ZoneCell;

/** A strip of football field: turf, sidelines, hash marks, yard markers and the line of scrimmage, with a zone grid on top. */
function Field({ title, badge, cells, heat, main, sub, chip, tip }: {
  title: string; badge: string; cells: Cell[];
  heat: (c: Cell) => { colour: string; a: number };
  main: (c: Cell) => string; sub: (c: Cell) => string[]; chip?: (c: Cell) => ReactNode; tip: (c: Cell) => string;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-card-2 px-3 py-1.5">
        <span className="truncate text-xs text-ink">{title}</span>
        <Num className="shrink-0 text-[10px] text-ink-3">{badge}</Num>
      </div>
      <div className="relative flex h-[330px] sm:h-[380px]" style={{ background: TURF }}>
        {/* Yard markers down the left. */}
        <div className="relative w-12 shrink-0 border-r-2 border-white/70 sm:w-16">
          {DEPTHS.map((d, i) => {
            const top = BAND.slice(0, i).reduce((a, b) => a + b, 0);
            return (
              <div key={d} className="absolute inset-x-0 flex flex-col justify-center px-1 text-white/80" style={{ top: `${top}%`, height: `${BAND[i]}%` }}>
                <span className="text-[10px] leading-tight uppercase"><span className="sm:hidden">{DEPTH_SHORT[i]}</span><span className="hidden sm:inline">{d === "Intermediate" ? "Inter-mediate" : d}</span></span>
                <span className="text-[9px] leading-tight text-white/50">{DEPTH_SUB[i]}</span>
              </div>
            );
          })}
        </div>
        <div className="relative min-w-0 flex-1 border-r-2 border-white/70">
          {/* Yard lines every band, hash marks between the thirds, the line of scrimmage in blue. */}
          {[1, 2].map((k) => (
            <div key={k} aria-hidden className="absolute inset-y-0 w-px" style={{ left: `${(k * 100) / 3}%`, background: "repeating-linear-gradient(to bottom, rgba(255,255,255,.55) 0 2px, transparent 2px 12px)" }} />
          ))}
          {cells.length > 0 && DEPTHS.map((d, dp) => {
            const top = BAND.slice(0, dp).reduce((a, b) => a + b, 0);
            return (
              <div key={d} className="absolute inset-x-0 grid grid-cols-3" style={{ top: `${top}%`, height: `${BAND[dp]}%` }}>
                {dp > 0 && <div aria-hidden className={cn("absolute inset-x-0 top-0", dp === 3 ? "h-[3px] bg-sky-400" : "h-px bg-white/45")} />}
                {[0, 1, 2].map((dir) => {
                  const c = cells[dp * 3 + dir];
                  const h = heat(c);
                  return (
                    <div key={dir} title={tip(c)} className="relative m-1 flex flex-col items-center justify-center gap-0.5 rounded-md text-center" style={{ background: `rgba(${h.colour},${h.a})`, boxShadow: "inset 0 0 0 1px rgba(255,255,255,.12)" }}>
                      <Num className="text-base leading-none text-white drop-shadow">{main(c)}</Num>
                      {chip?.(c)}
                      {sub(c).map((t, k) => <span key={k} className={cn("px-1 text-[9px] leading-tight text-white/75", k > 0 && "hidden sm:block")}><Num>{t}</Num></span>)}
                    </div>
                  );
                })}
              </div>
            );
          })}
          <span aria-hidden className="absolute right-1 rounded bg-sky-400/90 px-1 text-[8px] leading-3 text-black" style={{ top: `calc(${BAND[0] + BAND[1] + BAND[2]}% - 6px)` }}>LOS</span>
        </div>
      </div>
      <div className="grid grid-cols-[48px_repeat(3,minmax(0,1fr))] bg-card-2 sm:grid-cols-[64px_repeat(3,minmax(0,1fr))] text-center text-[10px] text-ink-3">
        <span />{DIRS.map((d) => <span key={d} className="py-1">{d}</span>)}
      </div>
    </div>
  );
}

/** Six numbers for his position on one web: him against other regulars, and tonight's defence against the league. */

/**
 * His targets by kind of pass (passes, for a quarterback), next to the league's share for his position,
 * and how much of each kind tonight's defence allows to the position a game.
 */
export function NflPassTypesSection() {
  const v = useView();
  const opp = v.data.opponent;
  const pos = v.data.player.position;
  const qb = pos === "QB";
  const [win, setWin] = useState("all");
  const [sort, setSort] = useState<"share" | "edge">("share");
  const d = useAsync(() => snapshot().then((m) => m.getPassTypes(v.data.player.id, opp.id, win === "all" ? null : Number(win))), [v.data.player.id, opp.id, win]);
  if (d.data === null) return null;
  const n = d.data?.teams ?? 32;
  const rows = (d.data?.rows ?? []).slice().sort((a, b) => (sort === "share" ? b.share - a.share : (b.share - b.lgShare) - (a.share - a.lgShare)));
  const top = Math.max(0.05, ...rows.map((r) => Math.max(r.share, r.lgShare)));
  const noun = qb ? "passes" : "targets";
  return (
    <Card>
      <SectionHeader
        title={qb ? "Pass types" : "Target types"}
        sub={`His ${noun} by kind of throw against the league for ${pos}s, and what ${opp.abbr} gives up of each.`}
        right={<Segmented size="sm" value={win} onChange={setWin} options={WINDOWS} />}
      />
      <div className="flex items-center gap-2 px-4 pb-2">
        <Segmented size="sm" value={sort} onChange={(x) => setSort(x as "share" | "edge")} options={[{ value: "share", label: "Most used" }, { value: "edge", label: "Above league" }]} />
        <span className="ml-auto flex items-center gap-3 text-[10px] text-ink-3">
          <span className="flex items-center gap-1"><span className="h-2 w-3 rounded-sm bg-accent" />Him</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-0.5 bg-ink-2" />League</span>
        </span>
      </div>
      {!d.data ? <Skeleton className="mx-4 mb-4 h-64" /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[500px] text-xs">
            <thead>
              <tr className="text-[10px] text-ink-3 uppercase">
                <th className="py-1.5 pl-4 text-left font-normal">Kind</th>
                <th className="px-2 text-left font-normal">Share of his {noun}</th>
                <th className="px-2 text-right font-normal">{qb ? "Comp" : "Catch"}</th>
                <th className="px-2 text-right font-normal">Yds/{qb ? "att" : "tgt"}</th>
                <th className="py-1.5 pr-4 pl-2 text-right font-normal">{opp.abbr} allows a game</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const edge = r.share - r.lgShare;
                const vs = r.lgAllowed ? r.allowed / r.lgAllowed - 1 : 0;
                return (
                  <tr key={r.key} className="border-t border-line">
                    <td className="py-2 pl-4 whitespace-nowrap text-ink-2">{r.label}</td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-2">
                        <span className="relative h-3 w-20 shrink-0 rounded-sm bg-card-3 sm:w-32">
                          <span className="absolute inset-y-0 left-0 rounded-sm bg-accent/80" style={{ width: `${(r.share / top) * 100}%` }} />
                          <span className="absolute -inset-y-0.5 w-0.5 bg-ink-2" style={{ left: `${(r.lgShare / top) * 100}%` }} title={`League: ${Math.round(r.lgShare * 100)}%`} />
                        </span>
                        <Num className="w-9 text-ink">{`${Math.round(r.share * 100)}%`}</Num>
                        <Num className={cn("text-[10px]", Math.abs(edge) < 0.02 ? "text-ink-3" : edge > 0 ? "text-pos" : "text-neg")}>{`${edge > 0 ? "+" : ""}${Math.round(edge * 100)}`}</Num>
                        <span className="text-[10px] text-ink-3">({r.n})</span>
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right"><Num className="text-ink-2">{r.n ? `${Math.round(r.catch * 100)}%` : "-"}</Num></td>
                    <td className="px-2 py-2 text-right"><Num className="text-ink-2">{r.n ? r.ypt.toFixed(1) : "-"}</Num></td>
                    <td className="py-2 pr-4 pl-2">
                      <div className="flex items-center justify-end gap-2">
                        <Num className="text-ink">{r.allowed.toFixed(1)}</Num>
                        <Num className={cn("w-9 text-right text-[10px]", Math.abs(vs) < 0.05 ? "text-ink-3" : vs > 0 ? "text-pos" : "text-neg")}>{`${vs > 0 ? "+" : ""}${Math.round(vs * 100)}%`}</Num>
                        <RankChip rank={r.rank} n={n} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="px-4 pt-1 pb-3 text-[10px] leading-snug text-ink-3">
            {d.data.total} {noun} in {d.data.games} games, {d.data.charted} charted. Play action, screens, RPO, motion, blitz, QB on the move and contested come from FTN charting; the rest from play-by-play.
            Defence: {pos === "QB" ? "all" : `${pos}`} {noun} of that kind a game; #1 of {n} allows the fewest.
          </p>
        </div>
      )}
    </Card>
  );
}
