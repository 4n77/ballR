import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Num, PANEL } from "@/components/ui";
import { cn } from "@/lib/cn";
import { PLAYER_STATS } from "@/data/soccer/markets";
import { isFull, type SoccerWorld } from "@/data/soccer/world";
import type { PlayerStatKey, RawFixture } from "@/data/soccer/types";
import { Face, propsFor, useOdds } from "../common";
import { ChanceBar } from "./parts";

/* ------------------------------------------------------------------ player props */

export function Players({ w, f, stat, line, onPick }: { w: SoccerWorld; f: RawFixture; stat: PlayerStatKey; line: number | null; onPick: (s: PlayerStatKey, l: number | null) => void }) {
  const odds = useOdds();
  const props = propsFor(w, f);
  const def = PLAYER_STATS.find((s) => s.key === stat) ?? PLAYER_STATS[0];
  const ln = line ?? def.lines[0];
  const rows = useMemo(() => props.filter((p) => p.stat === def.key).map((p) => ({ p, l: p.lines.find((x) => x.line === ln) }))
    .filter((r) => r.l).sort((a, b) => b.l!.p - a.l!.p).slice(0, 40), [props, def.key, ln]);
  const lineup = f.lineup ? (f.lineup.st === "confirmed" ? "Confirmed lineups" : "Predicted lineups") : "No lineups yet: minutes from recent games";
  if (!isFull(w, f.l) && !props.length) {
    return (
      <div className="px-3">
        <section className={PANEL + " p-4"}>
          <h2 className="text-sm text-ink">No player stats for {w.league.get(f.l)?.name}</h2>
          <p className="mt-1 text-xs text-ink-3">The data feed covers this competition's results, team stats, shots and odds, but not player box scores, so there are no player props here. Match markets, the overview and live all work.</p>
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
      {def.lines.length > 1 && (
        <div className="flex gap-1.5">
          {def.lines.map((x) => (
            <button key={x} onClick={() => onPick(def.key, x)}
              className={cn("h-8 rounded-md border px-3 text-xs", x === ln ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2")}>
              {x}+
            </button>
          ))}
        </div>
      )}
      <section className={PANEL}>
        <header className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2">
          <span className="text-sm text-ink">{def.label} {Math.ceil(ln)}+</span>
          <span className="text-[10px] text-ink-3">{lineup}</span>
        </header>
        <div className="grid grid-cols-[1fr_40px_44px_48px] gap-x-2 px-3.5 pt-1.5 text-[10px] text-ink-3">
          <span /><span className="text-right">L10</span><span className="text-right">Chance</span><span className="text-right">Fair</span>
        </div>
        {rows.length ? (
          <ul>
            {rows.map(({ p, l }) => {
              const pl = w.players.get(p.player);
              const hits = p.recent.filter((r) => r.value > ln).length;
              return (
                <li key={p.player} className="border-b border-line last:border-b-0">
                  <Link to={`/soccer/player/${p.player}?stat=${def.key}&line=${ln}&f=${f.id}`} className="grid grid-cols-[1fr_40px_44px_48px] items-center gap-x-2 px-3.5 py-2 hover:bg-card-2">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Face w={w} id={p.player} team={p.team} size={32} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-ink">{pl?.short ?? pl?.name}</span>
                        <span className="block text-[11px] text-ink-3"><Num>{`~${Math.round(p.expMin)}'`}</Num> · <Num>{p.mean.toFixed(2)}</Num> exp</span>
                      </span>
                    </span>
                    <span className={cn("text-right text-xs", hits / (p.recent.length || 1) >= 0.6 ? "text-pos" : hits / (p.recent.length || 1) <= 0.3 ? "text-neg" : "text-ink-2")}><Num>{`${hits}/${p.recent.length}`}</Num></span>
                    <span className="text-right leading-tight"><Num className="block text-sm text-ink">{`${Math.round(l!.p * 100)}%`}</Num><ChanceBar p={l!.p} className="mt-1 ml-auto w-9" /></span>
                    <span className="text-right text-xs text-ink-2"><Num>{odds(l!.fair)}</Num></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <p className="px-4 py-4 text-sm text-ink-3">No player has enough minutes this season for this market.</p>}
      </section>
      <p className="text-[11px] leading-snug text-ink-3">Bookmakers in this feed don't price player props, so these are the model's chances and fair odds. Compare them with your bookie's price.</p>
    </div>
  );
}

