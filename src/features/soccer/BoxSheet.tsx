import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Num, Segmented } from "@/components/ui";
import { Sheet } from "@/components/Sheet";
import { cn } from "@/lib/cn";
import { dayMonth } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import type { SoccerWorld } from "@/data/soccer/world";
import type { App } from "@/data/soccer/types";
import { Crest, Face, clubName } from "./common";

const ORDER: Record<string, number> = { G: 0, D: 1, M: 2, F: 3 };
const minute = (m: number) => { const base = Math.floor(m), extra = Math.round((m - base) * 100); return extra ? `${base}+${extra}'` : `${base}'`; };

/** Find a played match by its teams and kick-off, for lists that carry no match id. */
export function findMatch(w: SoccerWorld, t: number, h: number, a: number) {
  return (w.byTeam.get(h) ?? []).find((m) => m.h === h && m.a === a && Math.abs(m.t - t) < 2 * 86400);
}

/** A past match: score, goals, team stats and both line-ups with each player's numbers. */
export function SoccerBoxSheet({ w, matchId, team, highlight, onClose }: { w: SoccerWorld; matchId: number; team?: number; highlight?: number; onClose: () => void }) {
  const tz = useTimeZone();
  const m = w.match.get(matchId);
  const [side, setSide] = useState<number>(team ?? m?.h ?? 0);
  const lineups = useMemo(() => {
    const by: Record<number, { id: number; a: App }[]> = {};
    for (const [id, list] of w.apps) for (const a of list) if (a.match === matchId) (by[a.team] ??= []).push({ id, a });
    for (const l of Object.values(by)) l.sort((x, y) => Number(y.a.started) - Number(x.a.started) || (ORDER[w.players.get(x.id)?.pos ?? ""] ?? 9) - (ORDER[w.players.get(y.id)?.pos ?? ""] ?? 9) || y.a.min - x.a.min);
    return by;
  }, [w, matchId]);
  if (!m) return null;
  const name = (id: number) => clubName(w.teams.get(id)?.name ?? "");
  const pl = (id: number, cls?: string) => w.players.has(id)
    ? <Link to={`/soccer/player/${id}`} onClick={onClose} className={cn("hover:underline", cls)}>{w.players.get(id)!.short}</Link>
    : <span className={cls}>Unknown</span>;
  const stats: [string, number, number, number?][] = m.sh && m.sa ? [
    ["xG", m.sh[6], m.sa[6], 2], ["Shots", m.sh[3], m.sa[3]], ["On target", m.sh[4], m.sa[4]], ["Corners", m.sh[0], m.sa[0]],
    ["Fouls", m.sh[5], m.sa[5]], ["Yellow cards", m.sh[1], m.sa[1]], ["Red cards", m.sh[2], m.sa[2]], ["Offsides", m.sh[7], m.sa[7]],
  ] : [];
  const rows = lineups[side] ?? [];
  const lg = w.league.get(m.l);
  return (
    <Sheet open onClose={onClose} size="lg"
      title={<span className="flex items-center gap-2"><Crest w={w} id={m.h} size={20} />{name(m.h)} v {name(m.a)}<Crest w={w} id={m.a} size={20} /></span>}
      subtitle={`${dayMonth(new Date(m.t * 1000).toISOString(), tz)}${lg ? ` · ${lg.name}` : ""}`}>
      <div className="space-y-4 pb-2">
        <div className="rounded-lg bg-card-2 px-3 py-3">
          <div className="flex items-center justify-center gap-4">
            {[m.h, m.a].map((id, i) => (
              <div key={id} className={cn("flex items-center gap-2", i === 1 && "flex-row-reverse")}>
                <Crest w={w} id={id} size={30} />
                <span className={cn("text-center", i === 1 && "text-right")}>
                  <span className="block max-w-28 truncate text-[11px] text-ink-3">{name(id)}</span>
                  <Num className={cn("block text-2xl", m.s[i] >= m.s[1 - i] ? "text-ink" : "text-ink-3")}>{String(m.s[i])}</Num>
                </span>
              </div>
            ))}
          </div>
          {(m.s1[0] != null || m.pens[0] + m.pens[1] > 0) && (
            <p className="mt-1 text-center text-[11px] text-ink-3">
              {m.s1[0] != null && <>Half time <Num>{`${m.s1[0]}-${m.s1[1]}`}</Num></>}
              {m.pens[0] + m.pens[1] > 0 && <> · pens <Num>{`${m.pens[0]}-${m.pens[1]}`}</Num></>}
            </p>
          )}
        </div>

        <div>
          <h3 className="mb-2 text-sm text-ink">Goals</h3>
          {m.goals.length === 0 ? <p className="text-xs text-ink-3">{m.s[0] + m.s[1] ? "No scorer details for this match." : "No goals."}</p> : (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {m.goals.map((g, i) => (
                <li key={i} className={cn("flex items-center gap-2 px-2.5 py-1.5 text-xs", g[2] === highlight && "bg-accent-soft", !g[1] && "flex-row-reverse text-right")}>
                  <Num className="w-10 shrink-0 text-ink-3">{minute(g[0])}</Num>
                  <Crest w={w} id={g[1] ? m.h : m.a} size={14} />
                  <span className="min-w-0 flex-1 truncate">{pl(g[2], "text-ink")}{g[3] === 1 ? <span className="text-ink-3"> (pen)</span> : g[3] === 2 ? <span className="text-ink-3"> (og)</span> : null}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {stats.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm text-ink">Match stats</h3>
            <div className="rounded-lg border border-line px-3 py-1">
              {stats.map(([k, h, a, d]) => (
                <div key={k} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-1 text-xs">
                  <Num className={cn("text-left", h > a ? "text-ink" : "text-ink-3")}>{d ? h.toFixed(d) : String(h)}</Num>
                  <span className="text-[10px] text-ink-3">{k}</span>
                  <Num className={cn("text-right", a > h ? "text-ink" : "text-ink-3")}>{d ? a.toFixed(d) : String(a)}</Num>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm text-ink">Players</h3>
            <Segmented size="sm" value={String(side)} onChange={(s) => setSide(Number(s))} options={[m.h, m.a].map((id) => ({ value: String(id), label: name(id) }))} />
          </div>
          {rows.length === 0 ? <p className="text-xs text-ink-3">No player stats for this match in the data.</p> : (
            <div className="-mx-1 overflow-x-auto">
              <table className="w-full min-w-[580px] text-xs">
                <thead>
                  <tr className="border-b border-line text-[10px] text-ink-3">
                    <th className="py-1.5 pl-1 text-left font-normal">Player</th>
                    {["MIN", "G", "A", "SH", "SOT", "xG", "PAS", "TKL", "FLS", "CARD"].map((h) => <th key={h} className="px-1 text-right font-normal">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ id, a }, i) => {
                    const s = a.stats;
                    return (
                      <tr key={id} className={cn("border-b border-line last:border-b-0", id === highlight && "bg-accent-soft", i > 0 && rows[i - 1].a.started && !a.started && "border-t-2 border-t-line-2")}>
                        <td className="py-1.5 pl-1"><span className="flex items-center gap-1.5"><Face w={w} id={id} size={20} />{pl(id, cn("max-w-32 truncate", id === highlight ? "text-accent" : "text-ink"))}<span className="text-[9px] text-ink-3">{w.players.get(id)?.pos}</span></span></td>
                        {[a.min, s.goals, s.assists, s.shots, s.sot, s.xg.toFixed(2), s.passes, s.tackles, s.fouls].map((x, k) => (
                          <td key={k} className={cn("px-1 text-right tabular-nums", (k === 1 || k === 2) && Number(x) > 0 ? "text-ink" : "text-ink-2")}><Num>{String(x)}</Num></td>
                        ))}
                        <td className="px-1 text-right">{s.red ? <span className="inline-block h-3 w-2 rounded-[1px] bg-neg" /> : s.yellow ? <span className="inline-block h-3 w-2 rounded-[1px] bg-yellow" /> : <span className="text-ink-3">-</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-1.5 text-[10px] text-ink-3">Starters first, then subs. Tap a name to open that player.</p>
        </div>
      </div>
    </Sheet>
  );
}
