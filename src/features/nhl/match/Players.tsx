import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { Num, PANEL } from "@/components/ui";
import { cn } from "@/lib/cn";
import { NHL_STATS } from "@/data/nhl/model";
import type { NhlWorld } from "@/data/nhl/world";
import type { NhlStat, RawFixture } from "@/data/nhl/types";
import { useOdds } from "@/features/soccer/common";
import { AWAY_C, ChanceBar, HOME_C } from "@/features/soccer/match/parts";
import { Crest, Face, nick, propsFor } from "../common";

export function Players({ w, f, stat, line, onPick }: { w: NhlWorld; f: RawFixture; stat: NhlStat; line: number | null; onPick: (s: NhlStat, l: number | null) => void }) {
  const odds = useOdds();
  const props = propsFor(w, f);
  const [team, setTeam] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const TOP = 12;
  const def = NHL_STATS.find((s) => s.key === stat) ?? NHL_STATS[0];
  const ln = line ?? def.lines[0];
  const rows = useMemo(() => props.filter((p) => p.stat === def.key && (team == null || p.team === team))
    .map((p) => {
      const exact = p.lines.find((x) => x.line === ln);
      if (exact) return { p, l: exact };
      // Lines off the preset list come from the distribution.
      const pr = p.pmf.reduce((s, x, k) => (k > ln ? s + x : s), 0);
      return { p, l: { line: ln, p: pr, fair: pr > 0 ? 1 / pr : Infinity } };
    })
    .sort((a, b) => b.l.p - a.l.p).slice(0, 40), [props, def.key, ln, team]);
  return (
    <div className="space-y-3 px-3">
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {NHL_STATS.map((s) => (
          <button key={s.key} onClick={() => onPick(s.key, null)}
            className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", s.key === def.key ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2 hover:text-ink")}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {!def.yes && def.lines.map((x) => (
          <button key={x} onClick={() => onPick(def.key, x)}
            className={cn("h-8 rounded-md border px-3 text-xs", x === ln ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2")}>
            {def.key === "toi" ? `${x}+ min` : `${Math.ceil(x)}+`}
          </button>
        ))}
        <span className="ml-auto flex gap-1">
          {[null, f.a, f.h].map((t) => (
            <button key={t ?? "all"} onClick={() => setTeam(t)} aria-pressed={team === t}
              className={cn("inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs", team === t ? "text-ink" : "border-line-2 text-ink-3")}
              style={team === t && t != null ? { borderColor: t === f.h ? HOME_C : AWAY_C } : team === t ? { borderColor: "var(--accent)" } : undefined}>
              {t == null ? "Both" : <><Crest w={w} id={t} size={16} />{w.teams.get(t)?.abbr}</>}
            </button>
          ))}
        </span>
      </div>
      <section className={PANEL}>
        <header className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2">
          <span className="text-sm text-ink">{def.label}{def.yes ? "" : def.key === "toi" ? ` ${ln}+ min` : ` ${Math.ceil(ln)}+`}</span>
          <span className="text-[10px] text-ink-3">{def.goalie ? "Likely starter: most starts in the last 5" : "Healthy skaters with a recent game"}</span>
        </header>
        <div className="grid grid-cols-[1fr_44px_44px_48px] gap-x-2 px-3.5 pt-1.5 text-[10px] text-ink-3">
          <span /><span className="text-right">L10</span><span className="text-right">Chance</span><span className="text-right">Fair</span>
        </div>
        {rows.length ? (
          <ul>
            {(all ? rows : rows.slice(0, TOP)).map(({ p, l }) => {
              const pl = w.players.get(p.player);
              const hits = p.recent.filter((r) => r > ln).length;
              const hr = hits / (p.recent.length || 1);
              return (
                <li key={p.player} className="border-b border-line last:border-b-0">
                  <Link to={`/nhl/player/${p.player}?stat=${def.key}&line=${ln}&f=${f.id}`} className="grid grid-cols-[1fr_44px_44px_48px] items-center gap-x-2 px-3.5 py-2 hover:bg-card-2">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Face w={w} id={p.player} team={p.team} size={34} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-ink">{pl?.short ?? pl?.name} <span className="text-[10px] text-ink-3">{pl?.pos}</span></span>
                        <span className="block text-[11px] text-ink-3">
                          {def.goalie ? <>v {nick(w, p.team === f.h ? f.a : f.h)}</> : <><Num>{`${p.expToi.toFixed(1)} min`}</Num></>} {def.yes ? null : <> · <Num>{p.mean.toFixed(def.key === "toi" || def.key === "saves" ? 1 : 2)}</Num> exp</>}
                        </span>
                      </span>
                    </span>
                    <span className={cn("text-right text-xs", def.yes ? (hits ? "text-pos" : "text-ink-3") : hr >= 0.6 ? "text-pos" : hr <= 0.3 ? "text-neg" : "text-ink-2")}><Num>{`${hits}/${p.recent.length}`}</Num></span>
                    <span className="text-right leading-tight"><Num className="block text-sm text-ink">{`${Math.round(l.p * 100)}%`}</Num><ChanceBar p={l.p} className="mt-1 ml-auto w-9" /></span>
                    <span className="text-right text-xs text-ink-2"><Num>{odds(l.fair)}</Num></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
        {rows.length > TOP ? (
          <button onClick={() => setAll(!all)} className="flex w-full items-center justify-center gap-1 border-t border-line py-2 text-xs text-ink-2 hover:text-accent">
            {all ? `Show top ${TOP}` : `Show all ${rows.length} players`}<ChevronDown size={13} className={cn("transition-transform", all && "rotate-180")} />
          </button>
        ) : null}
        {!rows.length && <p className="px-4 py-4 text-sm text-ink-3">No player qualifies for this market.</p>}
      </section>
      <p className="text-[11px] leading-snug text-ink-3">
        Each player's rate per minute over his last 20 games (recent ones count more) times his expected ice time, scaled by the team's expected goals and what the opponent allows. Bookmakers in this feed don't price player props, so these are fair prices to compare with your bookie's.
      </p>
    </div>
  );
}
