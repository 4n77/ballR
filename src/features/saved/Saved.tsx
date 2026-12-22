import { useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { Empty, Num, PANEL, Segmented } from "@/components/ui";
import { cn } from "@/lib/cn";
import { relTime, tipOff } from "@/lib/format";
import { useSettings, useTimeZone } from "@/store/settings";
import { useBets, type SavedBet } from "@/store/bets";
import type { SoccerWorld } from "@/data/soccer/world";
import { reg, type NhlWorld } from "@/data/nhl/world";
import { Crest as SCrest, clubName, modelFor as sModel, useOdds, useSoccer } from "@/features/soccer/common";
import { Crest as NCrest, modelFor as nModel, nick, useNhl } from "@/features/nhl/common";

type Result = "won" | "lost" | "void" | null;
interface Now { price: number | null; book: string | null; p: number | null; result: Result; score: string | null; started: boolean }

/** Saved prices, checked against the market now and settled where the result is known. */
export function Saved() {
  const bets = useBets((s) => s.bets);
  const remove = useBets((s) => s.remove);
  const sport = useSettings((s) => s.sport);
  const [filter, setFilter] = useState<"all" | "soccer" | "nhl">(sport === "nhl" ? "nhl" : sport === "soccer" ? "soccer" : "all");
  const { data: sw } = useSoccer();
  const { data: nw } = useNhl();
  const odds = useOdds();
  const tz = useTimeZone();

  const list = bets.filter((b) => filter === "all" || b.sport === filter);
  const rows = list.map((b) => ({ b, now: lookup(b, sw ?? null, nw ?? null) }));
  const settled = rows.filter((r) => r.now.result === "won" || r.now.result === "lost");
  const profit = settled.reduce((a, r) => a + (r.now.result === "won" ? r.b.price - 1 : -1), 0);
  const clv = rows.filter((r) => r.now.price && !r.now.started);
  const beat = clv.filter((r) => r.b.price >= r.now.price!).length;

  return (
    <div className="mx-auto max-w-3xl space-y-3 px-3 pt-3 pb-6">
      <div className="flex items-center justify-between gap-3 px-1">
        <h1 className="text-xl text-ink">Saved bets</h1>
        <Segmented value={filter} onChange={setFilter} size="sm" options={[{ value: "all", label: "All" }, { value: "soccer", label: "Soccer" }, { value: "nhl", label: "NHL" }]} />
      </div>
      {list.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          <Tile k="Saved" v={String(list.length)} />
          <Tile k="Settled" v={settled.length ? `${settled.filter((r) => r.now.result === "won").length}-${settled.filter((r) => r.now.result === "lost").length}` : "-"} sub={settled.length ? `${profit >= 0 ? "+" : ""}${profit.toFixed(2)} units` : "1 unit each"} tone={settled.length ? (profit >= 0 ? "text-pos" : "text-neg") : ""} />
          <Tile k="Beat or matched" v={clv.length ? `${beat}/${clv.length}` : "-"} sub="Your price v best now" tone={clv.length && beat / clv.length >= 0.5 ? "text-pos" : ""} />
        </div>
      )}
      {!list.length ? (
        <Empty title="Nothing saved yet" body="Tap any price on the home page, a game's markets or the edges list to save it here. You'll see how the market has moved since, and the result once the game is done." />
      ) : (
        <ul className="space-y-2">
          {rows.map(({ b, now }) => {
            const moved = now.price && !now.started ? b.price / now.price - 1 : null;
            const ev = now.p != null ? now.p * b.price - 1 : null;
            const href = b.sport === "soccer" ? `/soccer/match/${b.game}?tab=markets` : `/nhl/match/${b.game}?tab=markets`;
            return (
              <li key={b.key} className={cn(PANEL, "overflow-hidden")}>
                <Link to={href} className="flex items-start gap-3 px-3.5 py-3 hover:bg-card-2">
                  <span className="flex shrink-0 -space-x-1.5 pt-0.5">
                    {b.sport === "soccer" && sw ? <><SCrest w={sw} id={b.h} size={22} /><SCrest w={sw} id={b.a} size={22} /></>
                      : b.sport === "nhl" && nw ? <><NCrest w={nw} id={b.a} size={22} /><NCrest w={nw} id={b.h} size={22} /></> : <Bookmark size={18} className="text-accent" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink">{b.label}</span>
                    <span className="block truncate text-[11px] text-ink-3">{b.marketTitle} · {teams(b, sw ?? null, nw ?? null)}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                      <span className="text-ink-3">{tipOff(new Date(b.t * 1000).toISOString(), tz)}</span>
                      {now.score && <Num className="text-ink-2">{now.score}</Num>}
                      {ev != null && !now.result && <span className={cn("rounded-[3px] px-1", ev > 0 ? "bg-pos-soft text-pos" : "bg-card-3 text-ink-3")}>Edge at your price <Num>{`${ev > 0 ? "+" : ""}${(ev * 100).toFixed(1)}%`}</Num></span>}
                      {moved != null && Math.abs(moved) >= 0.005 && (
                        <span className={cn("inline-flex items-center gap-0.5", moved > 0 ? "text-pos" : "text-neg")}>
                          {moved > 0 ? <TrendingDown size={11} /> : <TrendingUp size={11} />}
                          Now <Num>{odds(now.price!)}</Num> {now.book}
                        </span>
                      )}
                      <span className="text-ink-3">saved {relTime(b.savedAt)}</span>
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-right leading-tight">
                      <Num className="block text-base text-ink">{odds(b.price)}</Num>
                      <span className="block text-[10px] text-ink-3">{b.book}</span>
                    </span>
                    {now.result ? (
                      <span className={cn("rounded-[4px] px-1.5 py-0.5 text-[10px] tracking-wider", now.result === "won" ? "bg-pos-soft text-pos" : now.result === "lost" ? "bg-neg-soft text-neg" : "bg-card-3 text-ink-2")}>{now.result.toUpperCase()}</span>
                    ) : now.started ? <span className="text-[10px] text-warn">In play or done</span> : null}
                  </span>
                </Link>
                <button onClick={() => remove(b.key)} className="flex w-full items-center justify-center gap-1 border-t border-line py-1.5 text-[11px] text-ink-3 hover:text-neg">
                  <Trash2 size={12} /> Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="px-1 text-[11px] leading-snug text-ink-3">
        Saved on this device only. "Now" is the best price in the feed today: when yours is higher, you beat the market. Results settle from the final scores for match results, draw no bet, moneyline, totals and both teams to score; other markets show the score only.
      </p>
    </div>
  );
}

function Tile({ k, v, sub, tone }: { k: string; v: string; sub?: string; tone?: string }) {
  return (
    <div className={cn(PANEL, "px-3 py-2")}>
      <div className="text-[10px] text-ink-3">{k}</div>
      <Num className={cn("block text-lg text-ink", tone)}>{v}</Num>
      {sub && <div className="truncate text-[10px] text-ink-3">{sub}</div>}
    </div>
  );
}

function teams(b: SavedBet, sw: SoccerWorld | null, nw: NhlWorld | null) {
  if (b.sport === "soccer" && sw) return `${clubName(sw.teams.get(b.h)?.name ?? "")} v ${clubName(sw.teams.get(b.a)?.name ?? "")}`;
  if (b.sport === "nhl" && nw) return `${nick(nw, b.a)} @ ${nick(nw, b.h)}`;
  return "";
}

/** The outcome's price and chance now, and its result if the game is in the results. */
function lookup(b: SavedBet, sw: SoccerWorld | null, nw: NhlWorld | null): Now {
  const started = b.t * 1000 < Date.now();
  const none: Now = { price: null, book: null, p: null, result: null, score: null, started };
  if (b.sport === "soccer" && sw) {
    const f = sw.fixture.get(b.game);
    if (f && !started) {
      const o = sModel(sw, f).markets.find((m) => m.id === b.market)?.outcomes.find((x) => x.key === b.outcome);
      return { ...none, price: o?.book?.best ?? null, book: o?.book?.by ?? null, p: o?.p ?? null };
    }
    const m = sw.match.get(b.game);
    if (!m) return none;
    const [h, a] = m.s;
    return { ...none, score: `${h}-${a}`, result: settleSoccer(b, h, a) };
  }
  if (b.sport === "nhl" && nw) {
    const f = nw.fixture.get(b.game);
    if (f && !started) {
      const o = nModel(nw, f).markets.find((m) => m.id === b.market)?.outcomes.find((x) => x.key === b.outcome);
      return { ...none, price: o?.book?.best ?? null, book: o?.book?.by ?? null, p: o?.p ?? null };
    }
    const g = nw.game.get(b.game);
    if (!g) return none;
    const [rh, ra] = reg(g);
    return { ...none, score: `${g.s[1]}-${g.s[0]}${g.ot ? (g.ot === 2 ? " SO" : " OT") : ""}`, result: settleNhl(b, g.s[0], g.s[1], rh, ra) };
  }
  return none;
}

function settleSoccer(b: SavedBet, h: number, a: number): Result {
  const k = b.outcome;
  if (b.market === "1x2") return (k === "HOME" ? h > a : k === "AWAY" ? a > h : h === a) ? "won" : "lost";
  if (b.market === "btts") return ((h > 0 && a > 0) === (k === "yes")) ? "won" : "lost";
  if (b.market === "goals") { const [side, x] = k.split("@"); const t = h + a, l = Number(x); return t === l ? "void" : (side === "over" ? t > l : t < l) ? "won" : "lost"; }
  return null;
}
function settleNhl(b: SavedBet, h: number, a: number, rh: number, ra: number): Result {
  const k = b.outcome;
  if (b.market === "ml") return (k === "HOME" ? h > a : a > h) ? "won" : "lost";
  if (b.market === "1x2") return (k === "HOME" ? rh > ra : k === "AWAY" ? ra > rh : rh === ra) ? "won" : "lost";
  if (b.market === "dnb") return rh === ra ? "void" : (k === "HOME" ? rh > ra : ra > rh) ? "won" : "lost";
  return null;
}
