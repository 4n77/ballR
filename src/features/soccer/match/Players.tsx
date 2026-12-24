import { useMemo } from "react";
import { StreakFlame, sideStreak } from "@/components/StreakFlame";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { Num, PANEL } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useSide } from "@/store/side";
import { PLAYER_STATS } from "@/data/soccer/markets";
import { over } from "@/data/soccer/math";
import { isFull, type SoccerWorld } from "@/data/soccer/world";
import type { PlayerStatKey, RawFixture } from "@/data/soccer/types";
import { Face, clubName, propsFor, useOdds } from "../common";
import { SoccerPlayerView } from "../SoccerPlayer";

/* ------------------------------------------------------------------ player props */

/** The line the player page opens on for a stat, so the list and the chart agree before either is changed. */
const firstLine = (k: PlayerStatKey, lines: number[]) => lines[Math.min(k === "shots" || k === "tackles" ? 1 : 0, lines.length - 1)];

/**
 * Player props for a match: every player's chance down the side, and the chosen one's chart beside it,
 * the same chart as his player page. Stat and line sit in the URL, so the chips, the list and the chart's
 * line stepper all move together.
 */
export function Players({ w, f, stat, line, sel, onPick, onSel }: {
  w: SoccerWorld; f: RawFixture; stat: PlayerStatKey; line: number | null; sel: number | null;
  onPick: (s: PlayerStatKey, l: number | null) => void; onSel: (pid: number) => void;
}) {
  const odds = useOdds();
  const { side } = useSide();
  const props = propsFor(w, f);
  const def = PLAYER_STATS.find((s) => s.key === stat) ?? PLAYER_STATS[0];
  const ln = line ?? firstLine(def.key, def.lines);
  const rows = useMemo(() => props.filter((p) => p.stat === def.key)
    .map((p) => { const o = over(p.pmf, ln); const pr = side === "over" ? o : 1 - o; return { p, pr, fair: pr > 0 ? 1 / pr : Infinity, streak: sideStreak(p.recent.map((r) => r.value), ln, side) }; })
    .sort((a, b) => b.pr - a.pr).slice(0, 40), [props, def.key, ln, side]);
  const pid = sel != null && rows.some((r) => r.p.player === sel) ? sel : rows[0]?.p.player ?? null;
  const cur = rows.find((r) => r.p.player === pid);
  const lineup = f.lineup ? (f.lineup.st === "confirmed" ? "Confirmed lineups" : "Predicted lineups") : "No lineups yet";

  if (!isFull(w, f.l) && !props.length) {
    return (
      <div className="px-3">
        <section className={PANEL + " p-4"}>
          <h2 className="text-sm text-ink">No player stats for {w.league.get(f.l)?.name}</h2>
          <p className="mt-1 text-xs text-ink-3">There are results, team stats, shots and odds for this competition, but not player box scores, so there are no player props here. Match markets, the overview and live all work.</p>
        </section>
      </div>
    );
  }
  return (
    <div className="space-y-3 px-3">
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {PLAYER_STATS.map((s) => (
          <button key={s.key} onClick={() => onPick(s.key, null)}
            className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", s.key === def.key ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2 hover:text-ink")}>
            {s.label}
          </button>
        ))}
      </div>

      {!rows.length ? (
        <section className={PANEL}><p className="px-4 py-4 text-sm text-ink-3">No player has enough minutes this season for this market.</p></section>
      ) : (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[248px_minmax(0,1fr)]">
          {/* Players: a strip on phones, a list down the side from lg up. */}
          <aside className={cn(PANEL, "min-w-0 lg:sticky lg:top-[4.5rem] lg:flex lg:max-h-[calc(100vh-5.5rem)] lg:flex-col")}>
            <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
              <span className="truncate text-xs text-ink">{side === "over" ? "Over" : "Under"} <Num>{String(ln)}</Num> {def.label.toLowerCase()}</span>
              <span className="shrink-0 text-[10px] text-ink-3">{lineup}</span>
            </header>
            <ul className="no-scrollbar flex gap-1 overflow-x-auto p-1.5 lg:block lg:min-h-0 lg:flex-1 lg:space-y-0.5 lg:overflow-y-auto lg:p-1">
              {rows.map(({ p, pr, fair, streak }) => {
                const pl = w.players.get(p.player);
                const on = p.player === pid;
                return (
                  <li key={p.player} className="shrink-0">
                    <button onClick={() => onSel(p.player)} aria-pressed={on}
                      className={cn("relative flex w-[72px] flex-col items-center gap-1 rounded-md px-1 py-1.5 text-center lg:w-full lg:flex-row lg:gap-2 lg:px-2 lg:text-left",
                        on ? "bg-accent-soft ring-1 ring-accent" : "hover:bg-card-2")}>
                      <Face w={w} id={p.player} team={p.team} size={28} />
                      <span className="w-full min-w-0 lg:flex-1">
                        <span className={cn("block truncate text-[11px] lg:text-[13px]", on ? "text-accent" : "text-ink")}>{pl?.short ?? pl?.name}</span>
                        <span className="hidden text-[10px] text-ink-3 lg:block"><Num>{`~${Math.round(p.expMin)}'`}</Num> · fair <Num>{odds(fair)}</Num></span>
                      </span>
                      {streak >= 3 && <span className="absolute top-0.5 right-0.5 scale-[.85] lg:static lg:scale-100"><StreakFlame n={streak} side={side} /></span>}
                      <Num className={cn("text-xs lg:text-sm", pr >= 0.6 ? "text-pos" : pr <= 0.25 ? "text-ink-3" : "text-ink")}>{`${Math.round(pr * 100)}%`}</Num>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          {pid != null && (
            <div className="min-w-0 space-y-3">
              <div className="flex items-center gap-2.5 px-1">
                <Face w={w} id={pid} team={cur?.p.team} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-ink">{w.players.get(pid)?.name}</div>
                  <div className="truncate text-[11px] text-ink-3">{clubName(w.teams.get(cur?.p.team ?? -1)?.name ?? "")} · expected <Num>{`~${Math.round(cur?.p.expMin ?? 0)}'`}</Num> · <Num>{(cur?.p.mean ?? 0).toFixed(2)}</Num> {def.label.toLowerCase()}</div>
                </div>
                <Link to={`/soccer/player/${pid}?stat=${def.key}&line=${ln}&f=${f.id}`} className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-[6px] border border-line-2 px-2.5 text-xs text-ink-2 hover:text-ink">
                  Full page <ChevronRight size={14} />
                </Link>
              </div>
              <SoccerPlayerView key={pid} w={w} pid={pid} fixture={f} />
            </div>
          )}
        </div>
      )}
      <p className="text-[11px] leading-snug text-ink-3">Bookmakers don't price player props here, so these are the model's chances and fair odds. Compare them with your bookie's price.</p>
    </div>
  );
}
