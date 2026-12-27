import { setLeagueTeams } from "@/components/ui";
import { useEffect, useMemo, useState } from "react";
import { getAdapter } from "./adapters";
import { useSettings } from "@/store/settings";
import { useMarketPrefs } from "@/store/markets";
import type { BookPrice, MarketDef, Prop, Returning, Slate, SportId } from "./types";

export function useAdapter() {
  const sport = useSettings((s) => s.sport);
  return getAdapter(sport);
}

/** Tiny async hook: re-runs when deps change, ignores stale results. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: Error | null; loading: boolean }>({
    data: null, error: null, loading: true,
  });
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    fn().then(
      (data) => live && setState({ data, error: null, loading: false }),
      (error: Error) => live && setState({ data: null, error, loading: false }),
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

const slateCache = new Map<string, Promise<Slate>>();
/** One sport's slate, shared with useSlate, so a page can show several sports at once. */
export function slateFor(sport: SportId) {
  let p = slateCache.get(sport);
  if (!p) {
    p = getAdapter(sport).getSlate();
    slateCache.set(sport, p);
    p.catch(() => slateCache.delete(sport));
  }
  return p;
}
export function useSlate() {
  const adapter = useAdapter();
  return useAsync(() => {
    let p = slateCache.get(adapter.sport);
    p?.then((sl) => setLeagueTeams(Object.keys(sl.teams).length));
    if (!p) {
      p = adapter.getSlate();
      p.then((sl) => setLeagueTeams(Object.keys(sl.teams).length));
      slateCache.set(adapter.sport, p);
      p.catch(() => slateCache.delete(adapter.sport));
    }
    return p;
  }, [adapter.sport]);
}

/** Markets in the user's saved order, split into visible and hidden. */
export function useMarkets() {
  const adapter = useAdapter();
  const order = useMarketPrefs((s) => s.order[adapter.sport]);
  const hidden = useMarketPrefs((s) => s.hidden[adapter.sport]);
  return useMemo(() => {
    const byId = Object.fromEntries(adapter.markets.map((m) => [m.id, m]));
    const ids = order?.length ? [...order, ...adapter.markets.map((m) => m.id).filter((id) => !order.includes(id))] : adapter.markets.map((m) => m.id);
    // Card-only markets (fouls, first basket, quarters) stay off the props board and its settings.
    const all: MarketDef[] = ids.map((id) => byId[id]).filter((m) => m && !m.cardOnly);
    const hiddenSet = new Set(hidden ?? []);
    return { all, visible: all.filter((m) => m.locked || !hiddenSet.has(m.id)), hidden: hiddenSet, byId };
  }, [adapter, order, hidden]);
}

/** Best price among the user's enabled books; falls back to the prop headline. */
export function useHeadline() {
  const books = useSettings((s) => s.books);
  return (prop: Prop): BookPrice => {
    const pool = books.length ? prop.prices.filter((p) => books.includes(p.book)) : prop.prices;
    const list = pool.length ? pool : prop.prices;
    const atLine = list.filter((p) => p.line === prop.line);
    const pick = (atLine.length ? atLine : list).slice().sort((a, b) => b.over - a.over)[0];
    return pick;
  };
}

/** The official injury report for the current sport, or null when there is none. */
/** Players back for the next game after an absence, by id (sports with an injury report). */
export function useReturning() {
  const adapter = useAdapter();
  return useAsync<Record<string, Returning>>(() => adapter.getReturning?.() ?? Promise.resolve({}), [adapter.sport]).data;
}

export function useInjuries() {
  const adapter = useAdapter();
  return useAsync(() => adapter.getInjuryReport?.() ?? Promise.resolve(null), [adapter.sport]).data;
}
