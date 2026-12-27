import { useState, type ReactNode } from "react";
import { Card, Num, Segmented, SectionHeader, Skeleton } from "@/components/ui";
import { useAdapter, useAsync } from "@/data/hooks";
import { surname } from "@/features/common/StatWeb";
import { RankChip, rankTone } from "@/features/common/NextCard";
import { cn } from "@/lib/cn";
import { useView } from "../view";

const snapshot = () => import("@/data/adapters/nfl/snapshot");
const DEPTHS = ["Deep", "Intermediate", "Short", "Behind LOS"];
const DEPTH_SHORT = ["Deep", "Mid", "Short", "Behind"];
const DEPTH_SUB = ["20+ yds", "10-19 yds", "0-9 yds", "screens, flats"];
const DIRS = ["Outside L", "Middle", "Outside R"];
/** Share of the field's height for each band, deep at the top. */
const BAND = [26, 24, 26, 24];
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
  const name = (c: { depth: number; dir: number }) => `${DEPTHS[c.depth]}, ${DIRS[c.dir].replace("Outside", "outside").replace("Middle", "middle")}`;
  // A quarterback gets the same field for his passes, against everything the defence allows through the air.
  const qb = pos === "QB";
  const unit = qb ? "passes" : "targets";
  const vs = qb ? "all passes" : posName;
  return (
    <Card>
      <SectionHeader
        title={qb ? "Pass map" : "Target map"}
        sub={qb ? `Where ${last} throws, by air yards past the line and side of the field, and how many passes ${opp.abbr} faces in each zone.` : `Where ${last} gets targeted, by air yards past the line and side of the field, and what ${opp.abbr} gives up to ${posName} in each zone.`}
        right={<Segmented size="sm" value={win} onChange={setWin} options={WINDOWS} />}
      />
      {!z.data ? <Skeleton className="mx-4 mb-4 h-72" /> : (
        <div className="px-4 pb-4">
          <div className="mb-3 grid grid-cols-3 gap-2">
            <Tile k={qb ? "His go-to throw" : "His hot zone"} v={hot?.n ? name(hot) : "-"} sub={hot?.n ? `${Math.round(hot.share * 100)}% of ${unit}, ${hot.ypt.toFixed(1)} yds a ${qb ? "pass" : "target"}` : `No ${unit}`} tone="text-accent" />
            <Tile k={`${opp.abbr} softest zone`} v={soft ? name(soft) : "-"} sub={soft ? `${soft.allowed.toFixed(1)} ${qb ? "passes a game" : `tgts a game to ${pos}s`}, #${soft.rank} of ${n}` : ""} tone="text-pos" />
            <Tile k="Best fit" v={fit ? name(fit) : "-"} sub={fit ? `${qb ? "He throws" : "He sees"} ${Math.round(fit.share * 100)}%, ${opp.abbr} ranks #${fit.rank} of ${n}` : `Not enough ${unit}`} tone={fit ? rankTone(fit.rank, n) : "text-ink"} />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Field
              title={`${last}'s ${unit}`} badge={`${z.data.total} ${qb ? "att" : "tgts"} · ${z.data.games} gms`}
              cells={cells}
              heat={(c) => ({ colour: "190,242,100", a: 0.08 + (c.share / maxShare) * 0.55 })}
              main={(c) => `${Math.round(c.share * 100)}%`}
              sub={(c) => (c.n ? (qb ? [`${c.n} att`, `${Math.round(c.catch * 100)}% comp · ${c.ypt.toFixed(1)} Y/A`] : [`${c.n} tgt`, `${Math.round(c.catch * 100)}% caught · ${c.ypt.toFixed(1)} Y/T`]) : [`no ${unit}`])}
              tip={(c) => qb ? `${name(c)}: ${c.n} passes, ${Math.round(c.catch * 100)}% completed, ${c.ypt.toFixed(1)} yards an attempt` : `${name(c)}: ${c.n} targets, ${Math.round(c.catch * 100)}% caught, ${c.ypt.toFixed(1)} yards a target`}
            />
            <Field
              title={qb ? `${opp.abbr} pass defence` : `${opp.abbr} defence v ${posName}`} badge={`${z.data.dTotal} ${qb ? "att" : "tgts"} · ${z.data.dGames} gms`}
              cells={cells}
              heat={(c) => { const r = (c.rank * 30) / n; return r >= 19 ? { colour: "52,211,153", a: 0.12 + ((r - 19) / 11) * 0.45 } : r <= 11 ? { colour: "248,113,113", a: 0.12 + ((11 - r) / 11) * 0.4 } : { colour: "255,255,255", a: 0.04 }; }}
              main={(c) => c.allowed.toFixed(1)}
              sub={(c) => { const vs = c.lgAllowed ? c.allowed / c.lgAllowed - 1 : 0; return [`${vs > 0 ? "+" : ""}${Math.round(vs * 100)}% v avg`, qb ? `${Math.round(c.dCatch * 100)}% comp · ${c.dYpt.toFixed(1)} Y/A` : `${Math.round(c.dCatch * 100)}% caught · ${c.dYpt.toFixed(1)} Y/T`]; }}
              chip={(c) => <RankChip rank={c.rank} n={n} />}
              tip={(c) => `${name(c)}: ${opp.abbr} allows ${c.allowed.toFixed(2)} ${qb ? "passes a game" : `targets a game to ${posName}`} (league ${c.lgAllowed.toFixed(2)}), ${Math.round(c.dCatch * 100)}% caught, ${c.dYpt.toFixed(1)} yards a target. #${c.rank} of ${n}, #1 allows the fewest.`}
            />
          </div>
          <p className="mt-2 text-[10px] leading-snug text-ink-3">
            From play-by-play. Depth is air yards at the catch point past the line of scrimmage; sides are from the offence's view. Left: share of his {unit} per zone, with {qb ? "completion rate and yards an attempt (his team's passes in games he threw five or more)" : "catch rate and yards a target"}. Right: {qb ? "passes" : "targets"} a game {opp.abbr} {qb ? "faces" : `allows to ${vs}`} per zone over {win === "all" ? "the season" : `its last ${win} games`}, against the league average. Chips: #1 allows the fewest, green the most.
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
      <div className={cn("text-xs sm:text-sm", tone)}>{v}</div>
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

const LANES = ["Left end", "Left tackle", "Inside", "Right tackle", "Right end"];
const LANE_SHORT = ["L end", "L tackle", "Inside", "R tackle", "R end"];
/** Lane widths across the field, left to right; the inside lane covers both guards and the centre. */
const LANE_W = [18, 20, 24, 20, 18];
const LANE_X = LANE_W.map((_, i) => LANE_W.slice(0, i).reduce((a, b) => a + b, 0));
/** The offensive line, drawn under the line of scrimmage: tackles mid-lane, guards and centre inside. */
const LINE: [string, number][] = [["TE", 12], ["LT", 28], ["LG", 41], ["C", 50], ["RG", 59], ["RT", 72], ["TE", 88]];
/** Where the line of scrimmage sits, as a share of the field's height from the top. */
const LOS = 70;
type Lane = import("@/data/adapters/nfl/snapshot").LaneCell;

/**
 * Where he runs along the line, lane by lane, next to what tonight's defence gives up on the ground to his
 * position in each lane, and his run profile against what that defence allows.
 */
export function NflRushMapSection() {
  const v = useView();
  const adapter = useAdapter();
  const opp = v.data.opponent;
  const pos = v.data.player.position;
  const posName = adapter.positionNames[pos] ?? `${pos}s`;
  const last = surname(v.data.player.name);
  const [win, setWin] = useState("all");
  const z = useAsync(() => snapshot().then((m) => m.getRushLanes(v.data.player.id, opp.id, win === "all" ? null : Number(win))), [v.data.player.id, opp.id, win]);
  if (z.data === null || (z.data && z.data.total < 5 && win === "all")) return null;
  const lanes = z.data?.lanes ?? [];
  const n = z.data?.teams ?? 32;
  const fav = lanes.slice().sort((a, b) => b.share - a.share)[0];
  const soft = lanes.slice().sort((a, b) => b.rank - a.rank)[0];
  const fit = lanes.filter((c) => c.n >= 3).sort((a, b) => b.share * (b.rank / n) - a.share * (a.rank / n))[0];
  const maxShare = Math.max(0.01, ...lanes.map((c) => c.share));
  const maxAllowed = Math.max(1, ...lanes.map((c) => Math.max(c.allowed, c.lgAllowed)));
  const lname = (c: Lane) => LANES[c.lane];
  const qb = pos === "QB";
  return (
    <Card>
      <SectionHeader
        title="Run map"
        sub={`Where ${last} runs along the line, and what ${opp.abbr} gives up on the ground to ${posName} in each lane.${qb && z.data ? ` ${z.data.scrambles} of his ${z.data.total} carries were scrambles.` : ""}`}
        right={<Segmented size="sm" value={win} onChange={setWin} options={WINDOWS} />}
      />
      {!z.data ? <Skeleton className="mx-4 mb-4 h-72" /> : (
        <div className="px-4 pb-4">
          <div className="mb-3 grid grid-cols-3 gap-2">
            <Tile k="His go-to lane" v={fav?.n ? lname(fav) : "-"} sub={fav?.n ? `${Math.round(fav.share * 100)}% of carries, ${fav.ypc.toFixed(1)} yds a carry` : "No carries"} tone="text-accent" />
            <Tile k={`${opp.abbr} softest lane`} v={soft ? lname(soft) : "-"} sub={soft ? `${soft.allowed.toFixed(1)} rush yds a game to ${pos}s, #${soft.rank} of ${n}` : ""} tone="text-pos" />
            <Tile k="Best fit" v={fit ? lname(fit) : "-"} sub={fit ? `He runs ${Math.round(fit.share * 100)}% there, ${opp.abbr} ranks #${fit.rank} of ${n}` : "Not enough carries"} tone={fit ? rankTone(fit.rank, n) : "text-ink"} />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <RushField
              title={`${last}'s carries`} badge={`${z.data.total} car · ${z.data.games} gms`} lanes={lanes}
              h={(c) => c.share / maxShare} colour={() => "rgba(190,242,100,.85)"}
              main={(c) => `${Math.round(c.share * 100)}%`}
              sub={(c) => (c.n ? [`${c.ypc.toFixed(1)} YPC`, `${c.n} car`, `${Math.round(c.stuff * 100)}% stuffed`] : ["no carries"])}
              tip={(c) => `${lname(c)}: ${c.n} carries, ${c.ypc.toFixed(1)} yards a carry, ${Math.round(c.stuff * 100)}% stuffed, ${Math.round(c.expl * 100)}% went 10+, ${c.td} TD`}
            />
            <RushField
              title={`${opp.abbr} run defence v ${posName}`} badge={`${z.data.dTotal} car · ${z.data.dGames} gms`} lanes={lanes}
              h={(c) => c.allowed / maxAllowed} lg={(c) => c.lgAllowed / maxAllowed}
              colour={(c) => { const r = (c.rank * 30) / n; return r >= 19 ? "rgba(52,211,153,.85)" : r <= 11 ? "rgba(248,113,113,.85)" : "rgba(255,255,255,.45)"; }}
              main={(c) => c.allowed.toFixed(1)}
              chip={(c) => <RankChip rank={c.rank} n={n} />}
              sub={(c) => { const vs = c.lgAllowed ? c.allowed / c.lgAllowed - 1 : 0; return [`${c.dYpc.toFixed(1)} YPC`, `${vs > 0 ? "+" : ""}${Math.round(vs * 100)}% v avg`]; }}
              tip={(c) => `${lname(c)}: ${opp.abbr} allows ${c.allowed.toFixed(1)} rushing yards a game to ${posName} here (league ${c.lgAllowed.toFixed(1)}) on ${c.dCar.toFixed(1)} carries, ${c.dYpc.toFixed(1)} a carry. #${c.rank} of ${n}, #1 allows the fewest.`}
            />
          </div>
          <div className="mt-3 overflow-hidden rounded-lg border border-line">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-card-2 text-[10px] text-ink-3 uppercase">
                  <th className="py-1.5 pl-3 text-left font-normal">Run profile</th>
                  <th className="px-2 text-right font-normal">{last}</th>
                  <th className="hidden px-2 text-right font-normal sm:table-cell">{pos} avg</th>
                  <th className="py-1.5 pr-3 pl-2 text-right font-normal">{opp.abbr} allows</th>
                </tr>
              </thead>
              <tbody>
                {z.data.profile.map((r) => {
                  const f = (x: number) => (r.fmt === "pct" ? `${Math.round(x * 100)}%` : x.toFixed(1));
                  const better = r.key === "stuff" || r.key === "box" ? r.him < r.lg : r.him > r.lg;
                  const close = Math.abs(r.him - r.lg) < (r.fmt === "pct" ? 0.02 : 0.15);
                  return (
                    <tr key={r.key} className="border-t border-line">
                      <td className="py-1.5 pl-3 text-ink-2">{r.label}</td>
                      <td className="px-2 text-right"><Num className={close ? "text-ink" : better ? "text-pos" : "text-neg"}>{f(r.him)}</Num></td>
                      <td className="hidden px-2 text-right sm:table-cell"><Num className="text-ink-3">{f(r.lg)}</Num></td>
                      <td className="py-1.5 pr-3 pl-2">
                        <div className="flex items-center justify-end gap-2"><Num className={rankTone(r.rank, n)}>{f(r.def)}</Num><RankChip rank={r.rank} n={n} /></div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[10px] leading-snug text-ink-3">
            From play-by-play: the lane is where the run was charted to go, from the offence's view; inside covers both guards and the centre. Left: share of his carries per lane, yards a carry and how often he was stuffed for no gain. Right: rushing yards a game {opp.abbr} allows to {posName} per lane over {win === "all" ? "the season" : `its last ${win} games`}; the white tick is the league average. Chips: #1 is toughest. Green is easier, red is tougher.
          </p>
        </div>
      )}
    </Card>
  );
}

/** The field from behind the offence: lanes along the line of scrimmage, the line drawn under it, a bar per lane rising upfield. */
function RushField({ title, badge, lanes, h, lg, colour, main, sub, chip, tip }: {
  title: string; badge: string; lanes: Lane[];
  h: (c: Lane) => number; lg?: (c: Lane) => number; colour: (c: Lane) => string;
  main: (c: Lane) => string; sub: (c: Lane) => string[]; chip?: (c: Lane) => ReactNode; tip: (c: Lane) => string;
}) {
  const room = LOS - 16;
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-card-2 px-3 py-1.5">
        <span className="truncate text-xs text-ink">{title}</span>
        <Num className="shrink-0 text-[10px] text-ink-3">{badge}</Num>
      </div>
      <div className="relative h-[290px] border-x-2 border-white/70 sm:h-[320px]" style={{ background: "repeating-linear-gradient(to bottom, #1f4a2c 0 34px, #1b4227 34px 68px)" }}>
        {/* Five-yard lines upfield, the line of scrimmage in blue. */}
        {[LOS - 17, LOS - 34, LOS - 51].map((t) => <div key={t} aria-hidden className="absolute inset-x-0 h-px bg-white/30" style={{ top: `${t}%` }} />)}
        {LANE_X.slice(1).map((x) => <div key={x} aria-hidden className="absolute w-px" style={{ left: `${x}%`, top: 0, height: `${LOS}%`, background: "repeating-linear-gradient(to bottom, rgba(255,255,255,.35) 0 2px, transparent 2px 10px)" }} />)}
        <div aria-hidden className="absolute inset-x-0 h-[3px] bg-sky-400" style={{ top: `${LOS}%` }} />
        <span aria-hidden className="absolute right-0.5 rounded bg-sky-400/90 px-1 text-[8px] leading-3 text-black" style={{ top: `calc(${LOS}% + 4px)` }}>LOS</span>
        {/* The line. */}
        {LINE.map(([k, x], i) => (
          <span key={i} aria-hidden className={cn("absolute flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full border text-[7px] leading-none", k === "TE" ? "border-dashed border-white/40 text-white/50" : "border-white/70 bg-black/30 text-white/85")} style={{ left: `${x}%`, top: `calc(${LOS}% + 7px)` }}>{k}</span>
        ))}
        {lanes.map((c) => {
          const top = LOS - Math.max(0.03, h(c)) * room;
          const lgTop = lg ? LOS - lg(c) * room : 100;
          const labelAt = Math.min(top, lgTop);
          return (
            <div key={c.lane} title={tip(c)} className="absolute top-0 bottom-0" style={{ left: `${LANE_X[c.lane]}%`, width: `${LANE_W[c.lane]}%` }}>
              {/* The bar runs upfield from the line. */}
              <div className="absolute inset-x-[14%] rounded-t-md" style={{ top: `${top}%`, bottom: `${100 - LOS}%`, background: colour(c), boxShadow: "inset 0 0 0 1px rgba(255,255,255,.15)" }} />
              {lg && <div aria-hidden className="absolute inset-x-[6%] h-0.5 bg-white/90" style={{ top: `${lgTop}%` }} />}
              <div className="absolute inset-x-0 flex flex-col items-center gap-0.5" style={{ bottom: `calc(${100 - labelAt}% + 4px)` }}>
                {chip?.(c)}
                <Num className="text-sm leading-none text-white drop-shadow sm:text-base">{main(c)}</Num>
              </div>
              <div className="absolute inset-x-0 bottom-1.5 flex flex-col items-center text-center" style={{ top: `calc(${LOS}% + 34px)` }}>
                {sub(c).map((t, k) => <span key={k} className={cn("text-[9px] leading-tight", k === 0 ? "text-white" : "text-white/65", k > 1 && "hidden sm:block")}><Num>{t}</Num></span>)}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex bg-card-2 text-center text-[10px] text-ink-3">
        {LANES.map((d, i) => <span key={d} className="truncate py-1" style={{ width: `${LANE_W[i]}%` }}><span className="sm:hidden">{LANE_SHORT[i]}</span><span className="hidden sm:inline">{d}</span></span>)}
      </div>
    </div>
  );
}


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
                        <Num className={rankTone(r.rank, n)}>{r.allowed.toFixed(1)}</Num>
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
            {d.data.total} {noun} in {d.data.games} games, {d.data.charted} charted. Play action, screens, RPO, motion, blitz, QB on the move and contested come from charting data; the rest from play-by-play.
            Defence: {pos === "QB" ? "all" : `${pos}`} {noun} of that kind a game; #1 of {n} allows the fewest.
          </p>
        </div>
      )}
    </Card>
  );
}

/**
 * The DvP page's fields for one defence: where it gives up targets to a position (every pass for
 * quarterbacks), and for running backs and quarterbacks, rushing yards by lane. Rank 1 allows the least.
 */
export function NflDvpFields({ teamId, abbr, group, posName, last, picker }: { teamId: string; abbr: string; group: string; posName: string; last: number | null; picker?: ReactNode }) {
  const qb = group === "QB";
  const runs = group === "RB" || qb;
  const z = useAsync(() => snapshot().then((m) => m.getTargetZones(null, teamId, last, group)), [teamId, group, last]);
  const r = useAsync(() => (runs ? snapshot().then((m) => m.getRushLanes(null, teamId, last, group)) : Promise.resolve(null)), [teamId, group, last, runs]);
  const cells = z.data?.cells ?? [];
  const lanes = r.data?.lanes ?? [];
  const n = z.data?.teams ?? r.data?.teams ?? 32;
  const name = (c: { depth: number; dir: number }) => `${DEPTHS[c.depth]}, ${DIRS[c.dir].replace("Outside", "outside").replace("Middle", "middle")}`;
  // Zones the position barely sees anywhere (deep balls to backs, say) rank on ties of zero: leave them neutral.
  const live = (c: Cell) => c.lgAllowed >= 0.25;
  const softZ = cells.filter(live).sort((a, b) => b.rank - a.rank)[0];
  const toughZ = cells.filter(live).sort((a, b) => a.rank - b.rank)[0];
  const softL = lanes.slice().sort((a, b) => b.rank - a.rank)[0];
  const maxAllowed = Math.max(1, ...lanes.map((c) => Math.max(c.allowed, c.lgAllowed)));
  const heat = (c: Cell) => { if (!live(c)) return { colour: "255,255,255", a: 0.03 }; const k = (c.rank * 30) / n; return k >= 19 ? { colour: "52,211,153", a: 0.12 + ((k - 19) / 11) * 0.45 } : k <= 11 ? { colour: "248,113,113", a: 0.12 + ((11 - k) / 11) * 0.4 } : { colour: "255,255,255", a: 0.04 }; };
  const span = last ? `its last ${last} games` : "the season";
  if (z.data === null && r.data === null) return null;
  return (
    <Card>
      <SectionHeader
        title={qb ? `${abbr} pass and run defence` : runs ? `${abbr} run and target maps v ${posName}` : `${abbr} target map v ${posName}`}
        sub={`Where ${abbr} gives up ${qb ? "passes" : `targets to ${posName}`}${runs ? ", and rushing yards by lane" : ""}, over ${span}. Green is easier (allows a lot there), red is tougher.`}
        right={picker}
      />
      {z.loading || (runs && r.loading) ? <Skeleton className="mx-4 mb-4 h-72" /> : (
        <div className="px-4 pb-4">
          <div className="mb-3 grid grid-cols-3 gap-2">
            <Tile k="Softest zone" v={softZ ? name(softZ) : "-"} sub={softZ ? `${softZ.allowed.toFixed(1)} ${qb ? "passes" : "tgts"} a game, #${softZ.rank} of ${n}` : ""} tone="text-pos" />
            <Tile k="Toughest zone" v={toughZ ? name(toughZ) : "-"} sub={toughZ ? `${toughZ.allowed.toFixed(1)} ${qb ? "passes" : "tgts"} a game, #${toughZ.rank} of ${n}` : ""} tone="text-neg" />
            {runs
              ? <Tile k="Softest lane" v={softL ? LANES[softL.lane] : "-"} sub={softL ? `${softL.allowed.toFixed(1)} rush yds a game, #${softL.rank} of ${n}` : ""} tone="text-pos" />
              : <Tile k="Targets faced" v={z.data ? `${(z.data.dTotal / Math.max(1, z.data.dGames)).toFixed(1)} a game` : "-"} sub={z.data ? `${z.data.dTotal} to ${posName} in ${z.data.dGames} games` : ""} tone="text-pos" />}
          </div>
          <div className={cn("grid grid-cols-1 gap-3", runs && "lg:grid-cols-2")}>
            {z.data && (
              <Field
                title={qb ? `${abbr} pass defence` : `${abbr} v ${posName}: targets`} badge={`${z.data.dTotal} ${qb ? "att" : "tgts"} · ${z.data.dGames} gms`}
                cells={cells} heat={heat}
                main={(c) => c.allowed.toFixed(1)}
                sub={(c) => { const vs = c.lgAllowed ? c.allowed / c.lgAllowed - 1 : 0; return [`${vs > 0 ? "+" : ""}${Math.round(vs * 100)}% v avg`, qb ? `${Math.round(c.dCatch * 100)}% comp · ${c.dYpt.toFixed(1)} Y/A` : `${Math.round(c.dCatch * 100)}% caught · ${c.dYpt.toFixed(1)} Y/T`]; }}
                chip={(c) => (live(c) ? <RankChip rank={c.rank} n={n} /> : null)}
                tip={(c) => `${name(c)}: ${abbr} allows ${c.allowed.toFixed(2)} ${qb ? "passes a game" : `targets a game to ${posName}`} (league ${c.lgAllowed.toFixed(2)}). #${c.rank} of ${n}, #1 allows the fewest.`}
              />
            )}
            {runs && r.data && (
              <RushField
                title={`${abbr} run defence v ${posName}`} badge={`${r.data.dTotal} car · ${r.data.dGames} gms`} lanes={lanes}
                h={(c) => c.allowed / maxAllowed} lg={(c) => c.lgAllowed / maxAllowed}
                colour={(c) => { const k = (c.rank * 30) / n; return k >= 19 ? "rgba(52,211,153,.85)" : k <= 11 ? "rgba(248,113,113,.85)" : "rgba(255,255,255,.45)"; }}
                main={(c) => c.allowed.toFixed(1)}
                chip={(c) => <RankChip rank={c.rank} n={n} />}
                sub={(c) => { const vs = c.lgAllowed ? c.allowed / c.lgAllowed - 1 : 0; return [`${c.dYpc.toFixed(1)} YPC`, `${vs > 0 ? "+" : ""}${Math.round(vs * 100)}% v avg`]; }}
                tip={(c) => `${LANES[c.lane]}: ${abbr} allows ${c.allowed.toFixed(1)} rushing yards a game to ${posName} here (league ${c.lgAllowed.toFixed(1)}) on ${c.dCar.toFixed(1)} carries. #${c.rank} of ${n}, #1 allows the fewest.`}
              />
            )}
          </div>
          <p className="mt-2 text-[10px] leading-snug text-ink-3">
            From play-by-play. Field: {qb ? "passes" : "targets"} a game per zone by air yards past the line and side, from the offence's view. {runs ? "Run map: rushing yards a game per lane; the white tick is the league average. " : ""}Chips: #1 allows the fewest, green the most; zones the position rarely sees anywhere are left grey.
          </p>
        </div>
      )}
    </Card>
  );
}
