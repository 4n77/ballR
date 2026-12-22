import { useMemo } from "react";
import { Num, PANEL } from "@/components/ui";
import { cn } from "@/lib/cn";
import { LIVE_URL, liveMarkets, useLiveEvent, type LiveEvent } from "@/data/soccer/live";
import type { MatchModel } from "@/data/soccer/markets";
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
  if (!LIVE_URL) {
    return (
      <div className="px-3">
        <section className={PANEL + " p-4"}>
          <h2 className="text-sm text-ink">Live isn't switched on yet</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-3">Live scores, live odds and in-play chances need the live feed connected. Pre-match markets work as normal.</p>
        </section>
      </div>
    );
  }
  if (!ev) {
    return <div className="px-3"><section className={PANEL + " p-4 text-sm text-ink-3"}>{error ? "Couldn't reach the live feed. Retrying." : "Loading live data..."}</section></div>;
  }
  if (!ev.state.live && !ev.state.finished) {
    return (
      <div className="px-3">
        <section className={PANEL + " p-4"}>
          <h2 className="text-sm text-ink">Not started</h2>
          <p className="mt-1 text-xs text-ink-3">This tab comes alive at kick-off with the score, live stats, live prices and chances from the current minute. It refreshes every 20 seconds.</p>
        </section>
      </div>
    );
  }
  return <LiveBody w={w} f={f} m={m} ev={ev} />;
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
