import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Bookmark, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { Empty, Num, PANEL, Segmented } from "@/components/ui";
import { SportLogo } from "@/components/SportLogo";
import { SPORTS } from "@/data/sports";
import { useAsync } from "@/data/hooks";
import type { SportId } from "@/data/types";
import { useFavourites } from "@/store/favourites";
import { marketChances, price, racingWorld, running, settled, type RacingWorld } from "@/data/racing/data";
import { FollowedPlayers, PickList } from "@/features/favourites/Favourites";
import { cn } from "@/lib/cn";
import { relTime, tipOff } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import { useBets, type SavedBet } from "@/store/bets";
import type { SoccerWorld } from "@/data/soccer/world";
import { reg, type NhlWorld } from "@/data/nhl/world";
import { Crest as SCrest, clubName, modelFor as sModel, useOdds, useSoccer } from "@/features/soccer/common";
import { Crest as NCrest, modelFor as nModel, nick, useNhl } from "@/features/nhl/common";
import { modelFor as dModel, useDarts } from "@/features/darts/common";
import type { DartsWorld } from "@/data/darts/world";

type Result = "won" | "lost" | "void" | null;
interface Now { price: number | null; book: string | null; p: number | null; result: Result; score: string | null; started: boolean }

const SPORT_NAME: Record<string, string> = { nba: "NBA", euroleague: "EuroLeague", wnba: "WNBA", nfl: "NFL", soccer: "Soccer", nhl: "NHL", darts: "Darts", racing: "Racing" };
const ORDER = ["nba", "euroleague", "wnba", "nfl", "soccer", "nhl", "darts", "racing"];

/**
 * Every bookmark from every sport in one place: player props, game prices and racing runners.
 * The sport switch doesn't change what's here. Followed players sit in their own tab.
 */
export function Saved() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") === "players" ? "players" : "bookmarks";
  const bets = useBets((s) => s.bets);
  const picks = useFavourites((s) => s.picks);
  const followed = useFavourites((s) => s.players);
  const sports = ORDER.filter((x) => bets.some((b) => b.sport === x) || picks.some((p) => (p.sport || "nba") === x));
  const [filter, setFilter] = useState<string>("all");
  const f = sports.includes(filter) ? filter : "all";
  const total = bets.length + picks.length;
  const show = (x: string) => f === "all" || f === x;

  return (
    <div className="mx-auto max-w-3xl space-y-3 px-3 pt-3 pb-6">
      <div className="flex items-center justify-between gap-3 px-1">
        <h1 className="text-xl text-ink">Bookmarks</h1>
        <Segmented value={tab} onChange={(v) => setSp(v === "players" ? { tab: "players" } : {}, { replace: true })} size="sm"
          options={[{ value: "bookmarks", label: `Bookmarks · ${total}` }, { value: "players", label: `Players · ${followed.length}` }]} />
      </div>
      {tab === "players" ? <FollowedPlayers /> : total === 0 ? (
        <Empty title="Nothing bookmarked yet" body="Tap the bookmark on a player prop, any price on a game, or Win or Place on a racing runner. Bookmarks from every sport collect here and stay when you switch sport." />
      ) : (
        <>
          {sports.length > 1 && (
            <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
              {["all", ...sports].map((x) => {
                const n = x === "all" ? total : bets.filter((b) => b.sport === x).length + picks.filter((p) => (p.sport || "nba") === x).length;
                const meta = SPORTS.find((m) => m.id === x);
                return (
                  <button key={x} onClick={() => setFilter(x)} className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs", f === x ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>
                    {meta && <SportLogo sport={meta} size={14} />} {x === "all" ? "All" : SPORT_NAME[x]} <Num className="text-ink-3">{String(n)}</Num>
                  </button>
                );
              })}
            </div>
          )}
          {(["nba", "euroleague", "wnba", "nfl"] as SportId[]).filter((x) => show(x)).map((x) => {
            const list = picks.filter((p) => (p.sport || "nba") === x);
            return list.length ? <Group key={x} sport={x}><PickList sport={x} picks={list} /></Group> : null;
          })}
          {(["soccer", "nhl", "racing"] as const).filter((x) => show(x)).map((x) => {
            const list = bets.filter((b) => b.sport === x);
            return list.length ? <Group key={x} sport={x}><BetList bets={list} /></Group> : null;
          })}
        </>
      )}
      <p className="px-1 text-[11px] leading-snug text-ink-3">
        Saved on this device only. "Now" is the best price in the feed today: when yours is higher, you beat the market. Game results settle from final scores for match results, draw no bet, moneyline, totals and both teams to score; racing settles from the official places. Player props show today's fair price and hit rates.
      </p>
    </div>
  );
}

function Group({ sport, children }: { sport: string; children: React.ReactNode }) {
  const meta = SPORTS.find((m) => m.id === sport);
  return (
    <section>
      <h2 className="mb-1.5 flex items-center gap-2 px-1 text-xs text-ink-2">{meta && <SportLogo sport={meta} size={16} />} {SPORT_NAME[sport]}</h2>
      {children}
    </section>
  );
}

function BetList({ bets }: { bets: SavedBet[] }) {
  const remove = useBets((s) => s.remove);
  const need = new Set(bets.map((b) => b.sport));
  const { data: sw } = useSoccer(need.has("soccer"));
  const { data: nw } = useNhl(need.has("nhl"));
  const { data: dw } = useDarts(need.has("darts"));
  const { data: rw } = useAsync(() => (need.has("racing") ? racingWorld() : Promise.resolve(null)), [need.has("racing")]);
  const odds = useOdds();
  const tz = useTimeZone();
  const rows = bets.map((b) => ({ b, now: lookup(b, sw ?? null, nw ?? null, rw ?? null, dw ?? null) }));
  const settled = rows.filter((r) => r.now.result === "won" || r.now.result === "lost");
  const profit = settled.reduce((a, r) => a + (r.now.result === "won" ? r.b.price - 1 : -1), 0);
  const clv = rows.filter((r) => r.now.price && !r.now.started);
  const beat = clv.filter((r) => r.b.price >= r.now.price!).length;
  return (
    <div className="space-y-2">
      {bets.length > 1 && (
        <div className="grid grid-cols-3 gap-2">
          <Tile k="Saved" v={String(bets.length)} />
          <Tile k="Settled" v={settled.length ? `${settled.filter((r) => r.now.result === "won").length}-${settled.filter((r) => r.now.result === "lost").length}` : "-"} sub={settled.length ? `${profit >= 0 ? "+" : ""}${profit.toFixed(2)} units` : "1 unit each"} tone={settled.length ? (profit >= 0 ? "text-pos" : "text-neg") : ""} />
          <Tile k="Beat or matched" v={clv.length ? `${beat}/${clv.length}` : "-"} sub="Your price v best now" tone={clv.length && beat / clv.length >= 0.5 ? "text-pos" : ""} />
        </div>
      )}
      <ul className="space-y-2">
          {rows.map(({ b, now }) => {
            const moved = now.price && !now.started ? b.price / now.price - 1 : null;
            const ev = now.p != null ? now.p * b.price - 1 : null;
            const href = b.href ?? (b.sport === "soccer" ? `/soccer/match/${b.game}?tab=markets` : `/nhl/match/${b.game}?tab=markets`);
            return (
              <li key={b.key} className={cn(PANEL, "overflow-hidden")}>
                <Link to={href} className="flex items-start gap-3 px-3.5 py-3 hover:bg-card-2">
                  <span className="flex shrink-0 -space-x-1.5 pt-0.5">
                    {b.sport === "soccer" && sw ? <><SCrest w={sw} id={b.h} size={22} /><SCrest w={sw} id={b.a} size={22} /></>
                      : b.sport === "nhl" && nw ? <><NCrest w={nw} id={b.a} size={22} /><NCrest w={nw} id={b.h} size={22} /></>
                      : b.sport === "racing" ? <span className="text-xl leading-none">🏇</span> : b.sport === "darts" ? <span className="text-xl leading-none">🎯</span> : <Bookmark size={18} className="text-accent" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink">{b.label}</span>
                    <span className="block truncate text-[11px] text-ink-3">{b.marketTitle} · {b.sub ?? teams(b, sw ?? null, nw ?? null)}</span>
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
function lookup(b: SavedBet, sw: SoccerWorld | null, nw: NhlWorld | null, rw: RacingWorld | null, dw: DartsWorld | null = null): Now {
  const started = b.t * 1000 < Date.now();
  const none: Now = { price: null, book: null, p: null, result: null, score: null, started };
  if (b.sport === "racing") {
    const race = rw?.race.get(b.game);
    const r = race?.runners.find((x) => String(x.id) === b.outcome);
    if (!race || !r) return none;
    if (!running(r)) return { ...none, result: "void", score: "Non-runner" };
    if (settled(race)) {
      const won = r.pos != null && r.pos <= (b.market === "place" ? 3 : 1);
      return { ...none, started: true, result: won ? "won" : "lost", score: r.pos != null ? `Finished ${r.pos}` : "Did not finish" };
    }
    if (b.market === "win" && !started) return { ...none, price: price(r), book: r.best?.by ?? null, p: marketChances(race).get(r.id) ?? null };
    return none;
  }
  // Player props are priced by the model on the player's page, not re-priced here.
  if (b.market.startsWith("prop:")) return none;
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
  if (b.sport === "darts" && dw) {
    const f = dw.fixture.get(b.game);
    if (!f) return none;
    if (f.st === "finished" && f.sc) {
      // Only the match winner settles here; other darts markets show the score.
      const res: Result = b.market === "ml" && f.win ? ((b.outcome === "p1") === (f.win === f.p[0]) ? "won" : "lost") : null;
      return { ...none, started: true, score: `${f.sc[0]}-${f.sc[1]}`, result: res };
    }
    if (!started) {
      const o = dModel(dw, f).markets.find((m) => m.id === b.market)?.outcomes.find((x) => x.key === b.outcome);
      return { ...none, price: o?.book?.best ?? null, book: o?.book?.by ?? null, p: o?.p ?? null };
    }
    return { ...none, score: f.sc ? `${f.sc[0]}-${f.sc[1]}` : null };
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
