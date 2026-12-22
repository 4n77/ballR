import { useMemo, useState } from "react";
import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { NhlModel } from "@/data/nhl/model";
import type { NhlWorld } from "@/data/nhl/world";
import type { RawFixture } from "@/data/nhl/types";
import { OUTCOMES, SCENARIOS, leagueTallies, modelTallies, teamTallies, type Tally } from "@/data/nhl/scenarios";
import { useOdds } from "@/features/soccer/common";
import { AWAY_C, HOME_C, pctS } from "@/features/soccer/match/parts";
import { Crest, nick } from "../common";

const OUT_C = ["var(--pos)", "var(--yellow)", "var(--neg)"];

/** How the game plays out from each game state: the model, this team's season and the league. */
export function LiveTab({ w, f, m }: { w: NhlWorld; f: RawFixture; m: NhlModel }) {
  const [side, setSide] = useState<"h" | "a">("h");
  const team = side === "h" ? f.h : f.a;
  const col = side === "h" ? HOME_C : AWAY_C;
  const name = nick(w, team);
  const model = useMemo(() => modelTallies(w, m.lh, m.la, m.otHome, f.id), [w, m.lh, m.la, m.otHome, f.id]);
  const mine = useMemo(() => teamTallies(w, team), [w, team]);
  const league = leagueTallies(w, side === "h");
  const odds = useOdds();
  return (
    <section className="space-y-2 px-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm text-ink">How it plays out</h2>
          <p className="text-[11px] text-ink-3">What happens from each game state. Model is this game played 20,000 times. Season is every {name} game this season. League is every {side === "h" ? "home" : "road"} team.</p>
        </div>
        <div className="flex gap-1">
          {(["a", "h"] as const).map((s) => (
            <button key={s} onClick={() => setSide(s)} aria-pressed={side === s}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs", side === s ? "text-ink" : "border-line-2 text-ink-3")}
              style={side === s ? { borderColor: s === "h" ? HOME_C : AWAY_C, background: `color-mix(in srgb, ${s === "h" ? HOME_C : AWAY_C} 14%, transparent)` } : undefined}>
              <Crest w={w} id={s === "h" ? f.h : f.a} size={16} />{nick(w, s === "h" ? f.h : f.a)}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2 [&>*]:min-w-0">
        {SCENARIOS.map((s, k) => {
          const labels = OUTCOMES[s.kind];
          const rows: [string, Tally][] = [["Model", (side === "h" ? model.home : model.away)[k]], ["Season", mine[k]], ["League", league[k]]];
          const p0 = rows[0][1].n ? rows[0][1].c[0] / rows[0][1].n : null;
          return (
            <div key={s.id} className="rounded-xl border border-line bg-card p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm leading-tight text-ink">If {s.title.replace("{T}", name)}</span>
                {p0 != null && <span className="shrink-0 text-[10px] text-ink-3">fair <Num className="text-ink-2">{odds(1 / Math.max(p0, 0.001))}</Num></span>}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 text-[10px] text-ink-3">
                {labels.map((l, i) => <span key={l} className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: OUT_C[i] }} />{l}</span>)}
              </div>
              <ul className="mt-2 space-y-1.5">
                {rows.map(([label, t], i) => (
                  <li key={label} className="grid grid-cols-[52px_1fr_40px] items-center gap-2 text-[11px]">
                    <span className="truncate" style={{ color: i === 1 ? col : undefined }}>{label}</span>
                    {t.n >= 3 ? (
                      <>
                        <span className="flex h-3 overflow-hidden rounded-full bg-card-3" title={i ? `${t.c.join("-")} from ${t.n}` : undefined}>
                          {t.c.map((c, j) => c > 0 && <span key={j} style={{ width: `${(c / t.n) * 100}%`, background: OUT_C[j] }} />)}
                        </span>
                        <span className="text-right leading-none">
                          <Num className="block text-ink">{pctS(t.c[0] / t.n)}</Num>
                          {i > 0 && <Num className="block text-[9px] text-ink-3">{`${t.c[0]}/${t.n}`}</Num>}
                        </span>
                      </>
                    ) : <span className="col-span-2 text-ink-3">{t.n ? `Only ${t.n} game${t.n > 1 ? "s" : ""}` : "Hasn't happened"}</span>}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] leading-snug text-ink-3">The big number is the first outcome. Model goals are timed like this season's real goals, but it doesn't know teams pull the goalie or sit on a lead; the season and league numbers do.</p>
    </section>
  );
}
