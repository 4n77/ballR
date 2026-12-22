import { useMemo, useState } from "react";
import { Num, PANEL } from "@/components/ui";
import { cn } from "@/lib/cn";
import { LIVE_URL, liveMarkets, useLiveEvent, type LiveEvent } from "@/data/soccer/live";
import type { MatchModel } from "@/data/soccer/markets";
import { OUTCOMES, SCENARIOS, leagueTallies, modelTallies, teamTallies, type Tally } from "@/data/soccer/scenarios";
import type { SoccerWorld } from "@/data/soccer/world";
import type { RawFixture } from "@/data/soccer/types";
import { Crest, clubName, propsFor, useOdds } from "../common";
import { ChanceBar, Compare, HOME_C, AWAY_C, PanelHead, pctS } from "./parts";

/** Pulsing red dot for anything live. */
export function LiveDot({ className }: { className?: string }) {
  return (
    <span className={cn("relative inline-flex h-2 w-2", className)} aria-hidden>
      <span className="absolute inset-0 animate-ping rounded-full bg-neg opacity-70" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-neg" />
    </span>
  );
}

export function LiveTab({ w, f, m }: { w: SoccerWorld; f: RawFixture; m: MatchModel }) {
  const { data: ev, error } = useLiveEvent(f.id);
  const on = !!ev && (ev.state.live || ev.state.finished);
  const note = !LIVE_URL
    ? "Live scores and live odds aren't switched on yet. The game-state numbers below work now."
    : !ev ? (error ? "Couldn't reach the live feed. Retrying." : "Loading live data...")
    : !on ? "Not started. At kick-off this tab shows the score, live stats, live prices and chances from the current minute, refreshed every 20 seconds." : null;
  return (
    <div className="space-y-3">
      {note && <div className="px-3"><p className="rounded-xl border border-line bg-card px-3.5 py-2.5 text-xs text-ink-3">{note}</p></div>}
      {on && <LiveBody w={w} f={f} m={m} ev={ev!} />}
      <Scenarios w={w} f={f} m={m} ev={on ? ev! : null} />
    </div>
  );
}

const OUT_C = ["var(--pos)", "var(--text-3)", "var(--neg)"];

/** How the match plays out from each game state: the model, this team's season and the league. */
function Scenarios({ w, f, m, ev }: { w: SoccerWorld; f: RawFixture; m: MatchModel; ev: LiveEvent | null }) {
  const [side, setSide] = useState<"h" | "a">("h");
  const team = side === "h" ? f.h : f.a;
  const col = side === "h" ? HOME_C : AWAY_C;
  const name = clubName(w.teams.get(team)?.name ?? "");
  const model = useMemo(() => modelTallies(w, m.lh, m.la, f.id), [w, m.lh, m.la, f.id]);
  const mine = useMemo(() => teamTallies(w, team), [w, team]);
  const league = leagueTallies(w, f.l, side === "h");
  const lname = w.league.get(f.l)?.name ?? "League";
  const odds = useOdds();
  // Where the match stands now, from this side's view.
  const now = ev ? ev.incidents.filter((i) => i.type === "goal").map((i) => ({ t: i.minute, me: i.home === (side === "h") })) : null;
  const minute = ev ? (ev.state.finished ? 999 : ev.state.minute) : 0;
  return (
    <section className="space-y-2 px-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm text-ink">How it plays out</h2>
          <p className="text-[11px] text-ink-3">What happens from each game state. Model is this match played 20,000 times. Season is every {name} game this season. League is every {side === "h" ? "home" : "away"} side in the {lname}.</p>
        </div>
        <div className="flex gap-1">
          {(["h", "a"] as const).map((s) => (
            <button key={s} onClick={() => setSide(s)} aria-pressed={side === s}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs", side === s ? "text-ink" : "border-line-2 text-ink-3")}
              style={side === s ? { borderColor: s === "h" ? HOME_C : AWAY_C, background: `color-mix(in srgb, ${s === "h" ? HOME_C : AWAY_C} 14%, transparent)` } : undefined}>
              <Crest w={w} id={s === "h" ? f.h : f.a} size={16} />{clubName(w.teams.get(s === "h" ? f.h : f.a)?.name ?? "")}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2 [&>*]:min-w-0">
        {SCENARIOS.map((s, k) => {
          const live = now && s.at(now, minute) >= 0;
          const labels = OUTCOMES[s.kind];
          const rows: [string, Tally][] = [["Model", (side === "h" ? model.home : model.away)[k]], ["Season", mine[k]], ["League", league[k]]];
          const p0 = rows[0][1].n ? rows[0][1].c[0] / rows[0][1].n : null;
          return (
            <div key={s.id} className={cn("rounded-xl border bg-card p-3", live ? "border-neg/60" : "border-line")}>
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm leading-tight text-ink">If {s.title.replace("{T}", name)}</span>
                {live ? <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-neg-soft px-2 py-0.5 text-[10px] text-neg"><LiveDot /> Now</span>
                  : p0 != null && <span className="shrink-0 text-[10px] text-ink-3">fair <Num className="text-ink-2">{odds(1 / Math.max(p0, 0.001))}</Num></span>}
              </div>
              <div className="mt-1 flex gap-3 text-[10px] text-ink-3">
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
      <p className="text-[11px] leading-snug text-ink-3">The big number is the first outcome ({"win, score next or 2+ more"}). Model goals are timed like this season's real goals, but it doesn't know teams sit back when ahead or chase when behind; the season and league numbers do.</p>
    </section>
  );
}

function LiveBody({ w, f, m, ev }: { w: SoccerWorld; f: RawFixture; m: MatchModel; ev: LiveEvent }) {
  const props = propsFor(w, f);
  const live = useMemo(() => liveMarkets(w, m, ev, props), [w, m, ev, props]);
  const odds = useOdds();
  const name = (id: number) => clubName(w.teams.get(id)?.name ?? "");
  const goals = ev.incidents.filter((i) => i.type === "goal" || i.type === "red");
  return (
    <div className="space-y-3 px-3">
      <section className="overflow-hidden rounded-xl border border-neg/50 bg-card">
        <div className="flex items-center justify-center gap-2 bg-neg-soft py-1.5 text-xs text-neg">
          {ev.state.finished ? "Full time" : <><LiveDot /> Live · <Num>{`${ev.state.minute}'`}</Num> {ev.state.period === "HT" ? "· Half-time" : ""}</>}
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-4">
          <div className="flex flex-col items-center gap-1.5 text-center"><Crest w={w} id={f.h} size={40} /><span className="text-sm text-ink">{name(f.h)}</span>{ev.reds[0] > 0 && <span className="h-3.5 w-2.5 rounded-[2px] bg-neg" title="Red card" />}</div>
          <Num className="text-4xl text-ink">{`${ev.state.score[0]} - ${ev.state.score[1]}`}</Num>
          <div className="flex flex-col items-center gap-1.5 text-center"><Crest w={w} id={f.a} size={40} /><span className="text-sm text-ink">{name(f.a)}</span>{ev.reds[1] > 0 && <span className="h-3.5 w-2.5 rounded-[2px] bg-neg" title="Red card" />}</div>
        </div>
        {goals.length > 0 && (
          <ul className="grid grid-cols-2 gap-x-4 border-t border-line px-4 py-2 text-xs">
            {goals.map((g, i) => (
              <li key={i} className={cn("flex items-center gap-1.5", g.home ? "col-start-1" : "col-start-2 justify-end")}>
                {g.type === "goal" ? <span aria-hidden>⚽</span> : <span className="h-3 w-2 rounded-[1px] bg-neg" />}
                <span className="truncate text-ink-2">{g.player ? w.players.get(g.player)?.short ?? g.text : g.text}</span>
                <Num className="text-ink-3">{`${Math.floor(g.minute)}'`}</Num>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t border-line px-4 py-2 text-center text-[11px] text-ink-3">
          Expected goals from here: <Num className="text-ink">{live.lh.toFixed(2)}</Num> - <Num className="text-ink">{live.la.toFixed(2)}</Num>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 [&>*]:min-w-0">
        {live.markets.map((mk) => (
          <section key={mk.id} className={PANEL}>
            <PanelHead title={mk.title} />
            <div className="grid grid-cols-[minmax(0,1fr)_48px_44px_64px] gap-x-2 px-3.5 pt-1.5 text-[10px] text-ink-3">
              <span /><span className="text-right">Chance</span><span className="text-right">Hist</span><span className="text-right">Live odds</span>
            </div>
            <ul className="px-3.5 pb-1.5">
              {mk.lines.map((l) => {
                const label = l.label === "Home" ? name(f.h) : l.label === "Away" ? name(f.a) : l.label;
                const beat = l.odds && l.odds.best * l.p > 1;
                return (
                  <li key={l.key} className="grid min-h-10 grid-cols-[minmax(0,1fr)_48px_44px_64px] items-center gap-x-2 py-1">
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-ink-2">{label}</span>
                      <ChanceBar p={l.p} className="mt-1 max-w-[120px]" />
                    </span>
                    <span className="text-right leading-tight"><Num className="block text-sm text-ink">{pctS(l.p)}</Num><Num className="block text-[10px] text-ink-3">{odds(1 / Math.max(l.p, 0.001))}</Num></span>
                    <span className={cn("text-right text-xs", !l.hist ? "text-ink-3" : "text-ink-2")} title={l.hist ? `${Math.round(l.hist.p * l.hist.n)} of ${l.hist.n} matches` : undefined}><Num>{l.hist ? pctS(l.hist.p) : "-"}</Num></span>
                    <span className="text-right leading-tight">
                      {l.odds ? <><Num className={cn("block text-sm", beat ? "text-pos" : "text-ink")}>{odds(l.odds.best)}</Num><span className="block truncate text-[9px] text-ink-3">{l.odds.by}</span></> : <span className="text-xs text-ink-3">-</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      {ev.stats.length > 0 && (
        <section className={PANEL}>
          <PanelHead title="Live stats" />
          <div className="px-3.5 py-2">
            {ev.stats.map((s) => <Compare key={s.key} label={s.label} a={s.pct ? s.h / 100 : s.h} b={s.pct ? s.a / 100 : s.a} fmt={s.pct ? "pct" : s.key === "expected_goals" ? "dec" : "int"} better={s.key === "fouls" || s.key === "yellow_cards" ? "low" : "high"} />)}
          </div>
        </section>
      )}
      {ev.xgTimeline.length > 1 && <XgRace ev={ev} />}
      <p className="text-[11px] leading-snug text-ink-3">
        Chance: the pre-match expected goals scaled by the share of goals still to come at this minute, less for a side down to ten. Hist: what happened from this score at this minute in this season's matches (shown with 15 or more). Live odds: best price across bookmakers in play, green when above fair. Refreshes every 20 seconds.
      </p>
    </div>
  );
}

/** Cumulative xG for each side through the match. */
function XgRace({ ev }: { ev: LiveEvent }) {
  const pts = ev.xgTimeline;
  const maxM = Math.max(90, ...pts.map((p) => p.m));
  const maxX = Math.max(0.5, ...pts.map((p) => Math.max(p.h, p.a)));
  const path = (k: "h" | "a") => `M0,100 ${pts.map((p) => `L${(p.m / maxM) * 100},${100 - (p[k] / maxX) * 100}`).join(" ")} L100,${100 - (pts[pts.length - 1][k] / maxX) * 100}`;
  return (
    <section className={PANEL}>
      <PanelHead title="xG race" note="Expected goals piling up through the match." />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="block h-36 w-full px-3.5 py-3">
        <line x1="50" y1="0" x2="50" y2="100" style={{ stroke: "var(--line-2)" }} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
        <path d={path("h")} fill="none" style={{ stroke: HOME_C }} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d={path("a")} fill="none" style={{ stroke: AWAY_C }} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    </section>
  );
}
