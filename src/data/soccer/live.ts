import { shortBook } from "./markets";
import { useEffect, useState } from "react";
import type { SoccerWorld } from "./world";
import type { MatchModel, PlayerProp } from "./markets";
import { poissonPmf } from "./math";

/** The live relay (a Cloudflare Worker holding the key). Empty until it is set up. */
export const LIVE_URL: string = (import.meta.env.VITE_SOCCER_LIVE_URL as string | undefined)?.replace(/\/$/, "") ?? "";

export interface LiveState {
  id: number;
  minute: number;
  period: string;
  status: string;
  score: [number, number];
  live: boolean;
  finished: boolean;
}

const num = (x: unknown) => (typeof x === "number" ? x : Number(x) || 0);
function toState(e: Record<string, unknown>): LiveState {
  const status = String(e.status ?? "");
  const period = String(e.period ?? "");
  return {
    id: num(e.id ?? e.event_id),
    minute: num(e.current_minute ?? e.minute),
    period,
    status,
    score: [num(e.home_score), num(e.away_score)],
    live: /inprogress|live|1st|2nd|halftime/i.test(status) || /^(1H|2H|HT|ET)$/i.test(period),
    finished: /finished|ended|FT/i.test(status) || /^FT$/i.test(period),
  };
}

function usePoll<T>(url: string | null, every: number, map: (x: unknown) => T): { data: T | null; error: boolean } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!url) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const r = await fetch(url, { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json();
        if (!stop) { setData(map(j)); setError(false); }
      } catch {
        if (!stop) setError(true);
      }
      // Poll only while the tab is visible.
      if (!stop) timer = setTimeout(tick, document.hidden ? every * 4 : every);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, every]);
  return { data, error };
}

/** Every match in its live window, by id. Polls every 30 seconds. */
export function useLiveList() {
  return usePoll(LIVE_URL ? `${LIVE_URL}/live` : null, 30_000, (j) => {
    const list = ((j as { events?: unknown[]; results?: unknown[] })?.events ?? (j as { results?: unknown[] })?.results ?? []) as Record<string, unknown>[];
    return new Map(list.map((e) => { const s = toState(e); return [s.id, s] as const; }));
  });
}

export interface LiveIncident { minute: number; home: boolean; type: "goal" | "yellow" | "red" | "sub" | "pen-miss" | "var" | "other"; player: number | null; text: string }
export interface LiveOdds { market: string; outcome: string; line: number | null; best: number; by: string; move: string }
export interface LiveEvent {
  state: LiveState;
  incidents: LiveIncident[];
  reds: [number, number];
  /** Players who have come off, and on. */
  off: Set<number>;
  on: Set<number>;
  stats: { key: string; label: string; h: number; a: number; pct?: boolean }[];
  xgTimeline: { m: number; h: number; a: number }[];
  odds: Map<string, LiveOdds>;
}

const STATS: [string, string, boolean?][] = [
  ["ball_possession", "Possession", true], ["expected_goals", "xG"], ["total_shots", "Shots"], ["shots_on_target", "On target"],
  ["big_chances", "Big chances"], ["corner_kicks", "Corners"], ["touches_in_penalty_area", "Touches in the box"], ["fouls", "Fouls"], ["yellow_cards", "Yellow cards"],
];

/** One match, polled every 20 seconds while open. */
export function useLiveEvent(id: number | null) {
  return usePoll(LIVE_URL && id ? `${LIVE_URL}/event/${id}` : null, 20_000, (j): LiveEvent => {
    const o = j as { event?: Record<string, unknown>; incidents?: { incidents?: Record<string, unknown>[] }; stats?: Record<string, unknown>; odds?: Record<string, unknown>[] };
    const incs = (o.incidents?.incidents ?? []) as Record<string, unknown>[];
    const off = new Set<number>(), on = new Set<number>();
    const reds: [number, number] = [0, 0];
    const incidents: LiveIncident[] = incs.map((i) => {
      const t = String(i.type ?? "");
      const card = String(i.card_type ?? i.card ?? i.incident_class ?? "").toLowerCase();
      const home = Boolean(i.is_home);
      let type: LiveIncident["type"] = "other";
      if (t === "goal") type = "goal";
      else if (t === "card") type = /red/.test(card) ? "red" : "yellow";
      else if (t === "substitution") { type = "sub"; if (i.player_in_id) on.add(num(i.player_in_id)); if (i.player_out_id ?? i.player_id) off.add(num(i.player_out_id ?? i.player_id)); }
      else if (t === "penalty_missed") type = "pen-miss";
      else if (/var/i.test(t)) type = "var";
      if (type === "red") reds[home ? 0 : 1]++;
      return { minute: num(i.minute) + num(i.added_time) / 100, home, type, player: i.player_id ? num(i.player_id) : null, text: String(i.player_name ?? i.text ?? "") };
    }).sort((a, b) => a.minute - b.minute);
    const st = (o.stats?.stats ?? {}) as { home?: Record<string, unknown>; away?: Record<string, unknown> };
    const val = (s: Record<string, unknown> | undefined, k: string) => {
      const v = s?.[k];
      return typeof v === "object" && v ? num((v as { value?: number; actual?: number }).value ?? (v as { actual?: number }).actual) : num(v);
    };
    const stats = STATS.filter(([k]) => st.home?.[k] != null).map(([k, label, pct]) => ({ key: k, label, h: val(st.home, k), a: val(st.away, k), pct }));
    const xgTimeline = ((o.stats?.xg_per_minute ?? []) as Record<string, number>[]).map((x) => ({ m: num(x.m), h: num(x.cum_home), a: num(x.cum_away) }));
    // Best live price per market, outcome and line.
    const odds = new Map<string, LiveOdds>();
    for (const r of o.odds ?? []) {
      const k = `${r.market}|${r.outcome}|${r.line ?? ""}`;
      const price = num(r.decimal_odds);
      const cur = odds.get(k);
      if (price > 1 && (!cur || price > cur.best)) odds.set(k, { market: String(r.market), outcome: String(r.outcome), line: r.line == null ? null : num(r.line), best: price, by: shortBook(String(r.bookmaker_name ?? "")), move: String(r.movement ?? "") });
    }
    return { state: toState(o.event ?? {}), incidents, reds, off, on, stats, xgTimeline, odds };
  });
}

/* ------------------------------------------------------------------ live chances */

/** Share of a match's goals still to come after each minute, from every goal this season. */
const timingCache = new WeakMap<SoccerWorld, number[]>();
export function goalsLeft(w: SoccerWorld): number[] {
  let s = timingCache.get(w);
  if (s) return s;
  const mins = w.matches.flatMap((m) => m.goals.map((g) => g[0]));
  const total = mins.length || 1;
  s = Array.from({ length: 121 }, (_, t) => mins.filter((x) => x > t).length / total);
  timingCache.set(w, s);
  return s;
}

/** Historical: among this season's matches with the same score at this minute, what happened after. */
export function sameState(w: SoccerWorld, minute: number, hs: number, as: number) {
  let n = 0, more = 0, homeNext = 0, awayNext = 0;
  const finals: number[] = [];
  for (const m of w.matches) {
    if (!m.goals.length && m.s[0] + m.s[1] > 0) continue; // no goal times
    const before = m.goals.filter((g) => g[0] <= minute);
    const h = before.filter((g) => g[1] === 1).length, a = before.length - h;
    if (h !== hs || a !== as) continue;
    n++;
    const after = m.goals.filter((g) => g[0] > minute);
    if (after.length) { more++; if (after[0][1] === 1) homeNext++; else awayNext++; }
    finals.push(m.s[0] + m.s[1]);
  }
  return { n, more, homeNext, awayNext, finals };
}

export interface LiveLine { key: string; label: string; p: number; hist?: { p: number; n: number }; odds?: LiveOdds }
export interface LiveMarket { id: string; title: string; lines: LiveLine[] }

/**
 * Chances from here: the pre-match goal expectation scaled by the share of goals still to come,
 * with red cards weighing on the side a player down, next to what happened in this season's
 * matches at the same score and minute, and the best live price where the feed has one.
 */
export function liveMarkets(w: SoccerWorld, m: MatchModel, ev: LiveEvent, props: PlayerProp[]): { lh: number; la: number; markets: LiveMarket[] } {
  const t = Math.max(0, Math.min(120, Math.round(ev.state.minute)));
  const left = goalsLeft(w)[t] ?? 0;
  const red = (mine: number, theirs: number) => Math.pow(0.72, mine) * Math.pow(1.22, theirs);
  const lh = m.lh * left * red(ev.reds[0], ev.reds[1]);
  const la = m.la * left * red(ev.reds[1], ev.reds[0]);
  const [hs, as] = ev.state.score;
  const ph = poissonPmf(lh, 10), pa = poissonPmf(la, 10);
  const joint = (fn: (i: number, j: number) => boolean) => { let p = 0; ph.forEach((x, i) => pa.forEach((y, j) => { if (fn(i, j)) p += x * y; })); return p; };
  const hist = sameState(w, t, hs, as);
  const H = (k: number) => (hist.n >= 15 ? { p: k / hist.n, n: hist.n } : undefined);
  const odd = (market: string, outcome: string, line: number | null = null) => ev.odds.get(`${market}|${outcome}|${line ?? ""}`);
  const pAny = 1 - Math.exp(-(lh + la));
  const markets: LiveMarket[] = [];

  markets.push({ id: "next", title: "Team to score next", lines: [
    { key: "h", label: "Home", p: pAny * (lh / (lh + la || 1)), hist: H(hist.homeNext) },
    { key: "none", label: "No more goals", p: 1 - pAny, hist: H(hist.n - hist.more) },
    { key: "a", label: "Away", p: pAny * (la / (lh + la || 1)), hist: H(hist.awayNext) },
  ] });
  markets.push({ id: "1x2", title: "Result from here", lines: [
    { key: "HOME", label: "Home", p: joint((i, j) => hs + i > as + j), odds: odd("1x2", "HOME") },
    { key: "DRAW", label: "Draw", p: joint((i, j) => hs + i === as + j), odds: odd("1x2", "DRAW") },
    { key: "AWAY", label: "Away", p: joint((i, j) => hs + i < as + j), odds: odd("1x2", "AWAY") },
  ] });
  const now = hs + as;
  const lines = [now + 0.5, now + 1.5, now + 2.5].filter((x) => x <= 6.5);
  const ouKey = (x: number) => `over_under_${String(x).replace(".", "")}`;
  markets.push({ id: "ou", title: "Total goals", lines: lines.flatMap((x) => {
    const p = joint((i, j) => now + i + j > x);
    return [
      { key: `o${x}`, label: `Over ${x}`, p, hist: H(hist.finals.filter((f) => f > x).length), odds: odd(ouKey(x), "over", x) ?? odd(ouKey(x), "over") },
      { key: `u${x}`, label: `Under ${x}`, p: 1 - p, hist: H(hist.finals.filter((f) => f < x).length), odds: odd(ouKey(x), "under", x) ?? odd(ouKey(x), "under") },
    ];
  }) });
  if (!(hs > 0 && as > 0)) {
    const p = joint((i, j) => hs + i > 0 && as + j > 0);
    markets.push({ id: "btts", title: "Both teams to score", lines: [
      { key: "yes", label: "Yes", p, odds: odd("btts", "yes") }, { key: "no", label: "No", p: 1 - p, odds: odd("btts", "no") },
    ] });
  }
  // Anytime goalscorer from here: his share of his side's expected goals, if he's still on.
  const lu = m.fixture.lineup;
  const started = lu?.st === "confirmed" ? new Set([...lu.h, ...lu.a]) : null;
  const onPitch = (id: number) => !ev.off.has(id) && (!started || started.has(id) || ev.on.has(id));
  const scorers = props.filter((p) => p.stat === "goals" && onPitch(p.player)).map((p) => {
    const teamL = p.team === m.fixture.h ? m.lh : m.la;
    const nowL = p.team === m.fixture.h ? lh : la;
    const share = teamL ? (p.mean / Math.max(p.expMin, 1)) * 90 / teamL : 0;
    return { key: String(p.player), label: w.players.get(p.player)?.short ?? "", p: 1 - Math.exp(-share * nowL) };
  }).sort((a, b) => b.p - a.p).slice(0, 12);
  if (scorers.length) markets.push({ id: "scorer", title: "Anytime goalscorer from here", lines: scorers });
  return { lh, la, markets };
}
