import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Num, Segmented } from "@/components/ui";
import { Sheet } from "@/components/Sheet";
import { cn } from "@/lib/cn";
import { dayMonth } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import type { NhlWorld } from "@/data/nhl/world";
import { Crest, Face } from "./common";

const POS = ["C", "L", "R", "D"];
const STRENGTH = ["", "PP", "SH", "EN"];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** A past NHL game: score by period, goals, team stats and both teams' skaters and goalies. */
export function NhlBoxSheet({ w, gameId, team, highlight, onClose }: { w: NhlWorld; gameId: number; team?: number; highlight?: number; onClose: () => void }) {
  const tz = useTimeZone();
  const g = w.game.get(gameId);
  const [side, setSide] = useState<number>(team ?? g?.a ?? 0);
  const box = useMemo(() => {
    const sk: Record<number, { id: number; s: import("@/data/nhl/world").Skate }[]> = {};
    for (const [id, list] of w.skates) for (const s of list) if (s.game === gameId) (sk[s.team] ??= []).push({ id, s });
    const gk: Record<number, { id: number; s: import("@/data/nhl/world").GoalieGame }[]> = {};
    for (const [id, list] of w.goalieGames) for (const s of list) if (s.game === gameId) (gk[s.team] ??= []).push({ id, s });
    for (const l of Object.values(sk)) l.sort((a, b) => b.s.points - a.s.points || b.s.toi - a.s.toi);
    for (const l of Object.values(gk)) l.sort((a, b) => b.s.toi - a.s.toi);
    return { sk, gk };
  }, [w, gameId]);
  if (!g) return null;
  const abbr = (id: number) => w.teams.get(id)?.abbr ?? "";
  const name = (id: number) => w.players.get(id)?.short ?? `#${id}`;
  const pl = (id: number, cls?: string) => w.players.has(id)
    ? <Link to={`/nhl/player/${id}`} onClick={onClose} className={cn("hover:underline", cls)}>{name(id)}</Link>
    : <span className={cls}>{name(id)}</span>;
  const won = g.s[0] > g.s[1] ? g.h : g.a;
  const stats: [string, number, number, ((x: number, i: 0 | 1) => string)?][] = [
    ["Shots", g.st[1][0], g.st[0][0]],
    ["Power play", g.st[1][4], g.st[0][4], (x, i) => `${x}/${g.st[i][5]}`],
    ["Faceoffs", g.st[1][6], g.st[0][6], (x, i) => { const t = g.st[i][7]; return t ? `${Math.round((x / t) * 100)}%` : "-"; }],
    ["Hits", g.st[1][1], g.st[0][1]],
    ["Blocks", g.st[1][2], g.st[0][2]],
    ["PIM", g.st[1][3], g.st[0][3]],
    ["Giveaways", g.st[1][8], g.st[0][8]],
    ["Takeaways", g.st[1][9], g.st[0][9]],
  ];
  const skaters = box.sk[side] ?? [];
  const goalies = box.gk[side] ?? [];
  return (
    <Sheet open onClose={onClose} size="lg"
      title={<span className="flex items-center gap-2"><Crest w={w} id={g.a} size={20} />{abbr(g.a)} @ {abbr(g.h)}<Crest w={w} id={g.h} size={20} /></span>}
      subtitle={`${dayMonth(new Date(g.t * 1000).toISOString(), tz)}${g.ot ? (g.ot === 2 ? " · shootout" : " · overtime") : ""}${g.po ? " · playoffs" : ""}`}>
      <div className="space-y-4 pb-2">
        <div className="rounded-lg bg-card-2 px-3 py-3">
          <div className="flex items-center justify-center gap-4">
            {[g.a, g.h].map((id, i) => (
              <div key={id} className={cn("flex items-center gap-2", i === 1 && "flex-row-reverse")}>
                <Crest w={w} id={id} size={30} />
                <span className={cn("text-center", i === 1 && "text-right")}>
                  <span className="block text-[11px] text-ink-3">{abbr(id)}{i === 1 ? " · home" : ""}</span>
                  <Num className={cn("block text-2xl", won === id ? "text-ink" : "text-ink-3")}>{String(i === 1 ? g.s[0] : g.s[1])}</Num>
                </span>
              </div>
            ))}
          </div>
          <table className="mx-auto mt-2 text-xs">
            <thead><tr className="text-[10px] text-ink-3"><th className="pr-3 text-left font-normal" />{g.p.map((_, i) => <th key={i} className="w-8 font-normal">{i + 1}</th>)}{g.ot ? <th className="w-8 font-normal">{g.ot === 2 ? "SO" : "OT"}</th> : null}</tr></thead>
            <tbody>
              {[[g.a, 1], [g.h, 0]].map(([id, k]) => {
                const regGoals = g.p.reduce((s, x) => s + x[k], 0);
                return (
                  <tr key={id} className="text-center text-ink-2">
                    <td className="pr-3 text-left text-ink-3">{abbr(id)}</td>
                    {g.p.map((x, i) => <td key={i}><Num>{String(x[k])}</Num></td>)}
                    {g.ot ? <td><Num>{String((k === 0 ? g.s[0] : g.s[1]) - regGoals)}</Num></td> : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div>
          <h3 className="mb-2 text-sm text-ink">Goals</h3>
          {g.goals.length === 0 ? <p className="text-xs text-ink-3">No goals.</p> : (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {g.goals.map((x, i) => {
                const tm = x[2] ? g.h : g.a;
                const assists = [x[4], x[5]].filter(Boolean);
                return (
                  <li key={i} className={cn("flex items-center gap-2 px-2.5 py-1.5 text-xs", (x[3] === highlight || assists.includes(highlight ?? -1)) && "bg-accent-soft")}>
                    <Num className="w-12 shrink-0 text-ink-3">{`P${x[0]} ${clock(x[1])}`}</Num>
                    <Crest w={w} id={tm} size={14} />
                    <span className="min-w-0 flex-1 truncate">
                      {pl(x[3], "text-ink")}
                      {assists.length ? <span className="text-ink-3"> from {assists.map((a, j) => <span key={a}>{j ? ", " : ""}{pl(a, "text-ink-2")}</span>)}</span> : <span className="text-ink-3"> unassisted</span>}
                    </span>
                    {x[6] ? <span className="shrink-0 rounded-[3px] bg-card-3 px-1 text-[9px] text-ink-2">{STRENGTH[x[6]]}</span> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div>
          <h3 className="mb-2 text-sm text-ink">Team stats</h3>
          <div className="rounded-lg border border-line px-3 py-1">
            {stats.map(([k, a, h, fmt]) => (
              <div key={k} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-1 text-xs">
                <Num className={cn("text-left", a > h ? "text-ink" : "text-ink-3")}>{fmt ? fmt(a, 1) : String(a)}</Num>
                <span className="text-[10px] text-ink-3">{k}</span>
                <Num className={cn("text-right", h > a ? "text-ink" : "text-ink-3")}>{fmt ? fmt(h, 0) : String(h)}</Num>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm text-ink">Box score</h3>
            <Segmented size="sm" value={String(side)} onChange={(s) => setSide(Number(s))} options={[g.a, g.h].map((id) => ({ value: String(id), label: abbr(id) }))} />
          </div>
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[560px] text-xs">
              <thead>
                <tr className="border-b border-line text-[10px] text-ink-3">
                  <th className="py-1.5 pl-1 text-left font-normal">Skater</th>
                  {["TOI", "G", "A", "P", "SOG", "+/-", "HIT", "BLK", "PIM", "FO"].map((h) => <th key={h} className="px-1 text-right font-normal">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {skaters.map(({ id, s }) => (
                  <tr key={id} className={cn("border-b border-line last:border-b-0", id === highlight && "bg-accent-soft")}>
                    <td className="py-1.5 pl-1"><span className="flex items-center gap-1.5"><Face w={w} id={id} size={20} />{pl(id, cn("max-w-32 truncate", id === highlight ? "text-accent" : "text-ink"))}<span className="text-[9px] text-ink-3">{POS[s.pos]}</span></span></td>
                    {[s.toi.toFixed(1), s.goals, s.assists, s.points, s.sog, s.pm > 0 ? `+${s.pm}` : s.pm, s.hits, s.blocks, s.pim, s.fow + s.fol ? `${s.fow}-${s.fol}` : "-"].map((x, k) => (
                      <td key={k} className={cn("px-1 text-right tabular-nums", k === 3 ? "text-ink" : "text-ink-2")}><Num>{String(x)}</Num></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {goalies.length > 0 && (
              <table className="mt-3 w-full min-w-[560px] text-xs">
                <thead>
                  <tr className="border-b border-line text-[10px] text-ink-3">
                    <th className="py-1.5 pl-1 text-left font-normal">Goalie</th>
                    {["TOI", "SA", "SV", "GA", "SV%", "DEC"].map((h) => <th key={h} className="px-1 text-right font-normal">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {goalies.map(({ id, s }) => (
                    <tr key={id} className={cn("border-b border-line last:border-b-0", id === highlight && "bg-accent-soft")}>
                      <td className="py-1.5 pl-1"><span className="flex items-center gap-1.5"><Face w={w} id={id} size={20} />{pl(id, cn("max-w-32 truncate", id === highlight ? "text-accent" : "text-ink"))}</span></td>
                      {[s.toi.toFixed(1), s.sa, s.saves, s.ga, s.sa ? (s.saves / s.sa).toFixed(3).replace(/^0/, "") : "-", s.dec || "-"].map((x, k) => (
                        <td key={k} className="px-1 text-right tabular-nums text-ink-2"><Num>{String(x)}</Num></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <p className="mt-1.5 text-[10px] text-ink-3">Most points first. Tap a name to open that player.</p>
        </div>
      </div>
    </Sheet>
  );
}
