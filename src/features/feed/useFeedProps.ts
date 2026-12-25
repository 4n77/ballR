import { useMemo } from "react";
import { weatherKinds, type WeatherKind } from "@/lib/weather";
import { gradeOf, gradeScore } from "@/stats/grade";
import { useFeed, type FeedFilters, type SortKey } from "@/store/feed";
import { useAdapter, useAsync, useInjuries, useMarkets } from "@/data/hooks";
import type { Prop, Slate } from "@/data/types";
import { sideRate, useSide, type Side } from "@/store/side";
import { useSchedule } from "./useSchedule";

export const gradeGroup = (g: string) => (g.startsWith("A") ? "A" : g.startsWith("B") ? "B" : g.startsWith("C") ? "C" : "D/F");

export const SORTS: { value: SortKey; label: string; short: string; hint: string; group: string }[] = [
  { value: "grade", label: "Grade", short: "Grade", hint: "Best grade first: model chance, form, matchup and minutes on your side", group: "Matchup" },
  { value: "l5", label: "L5", short: "L5", hint: "Best record on your side (over or under) in the last 5", group: "Hit rate" },
  { value: "l10", label: "L10", short: "L10", hint: "Best record on your side in the last 10", group: "Hit rate" },
  { value: "l20", label: "L20", short: "L20", hint: "Best record on your side in the last 20", group: "Hit rate" },
  { value: "szn", label: "Season", short: "Season", hint: "Best record on your side this season", group: "Hit rate" },
  { value: "h2h", label: "H2H", short: "H2H", hint: "Best record on your side against this opponent, two seasons", group: "Hit rate" },
  { value: "edge", label: "Strongest lean", short: "Lean", hint: "Projection furthest from the season hit rate", group: "Model" },
  { value: "diff", label: "L10 avg v line", short: "Avg v line", hint: "Biggest gap between recent average and the line", group: "Model" },
  { value: "streak", label: "Streak", short: "Streak", hint: "Longest current run on your side", group: "Model" },
  { value: "odds", label: "Odds", short: "Odds", hint: "Longest fair price on your side first", group: "Other" },
  { value: "time", label: "Start time", short: "Start", hint: "Earliest game first", group: "Other" },
  { value: "name", label: "Player name", short: "Name", hint: "A to Z", group: "Other" },
];

export function sortProps(list: Prop[], sort: SortKey, slate: Slate, side: Side = "over") {
  const r = (x: number) => sideRate(x, side);
  const sign = side === "over" ? 1 : -1;
  const start = Object.fromEntries(slate.games.map((g) => [g.id, g.startsAt]));
  const arr = list.slice();
  switch (sort) {
    case "edge": return arr.sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge));
    case "l5": case "l10": case "l20": case "szn":
      return arr.sort((a, b) => r(b.rates[sort]) - r(a.rates[sort]) || r(b.rates.szn) - r(a.rates.szn));
    case "h2h": return arr.sort((a, b) => (b.h2h.n ? r(b.h2h.rate) : -1) - (a.h2h.n ? r(a.h2h.rate) : -1) || b.h2h.n - a.h2h.n);
    case "grade": return arr.sort((a, b) => gradeScore(b, side) - gradeScore(a, side) || sign * (b.oppRank - a.oppRank));
    case "diff": return arr.sort((a, b) => sign * (b.diff / Math.max(1, b.line) - a.diff / Math.max(1, a.line)));
    case "streak": return arr.sort((a, b) => sign * (b.streak - a.streak));
    case "odds": return arr.sort((a, b) => b[side] - a[side]);
    case "time": return arr.sort((a, b) => start[a.gameId].localeCompare(start[b.gameId]));
    case "name": return arr.sort((a, b) => slate.players[a.playerId].name.localeCompare(slate.players[b.playerId].name));
  }
}

const absenceCache = new Map<string, Promise<Record<string, string[]>>>();

/** Rotation players missing from each slate team's latest box scores, by team. */
export function useTeamAbsences(slate: Slate | null) {
  const adapter = useAdapter();
  return useAsync(async () => {
    if (!slate) return {};
    const key = `${adapter.sport}|${slate.generatedAt}`;
    let p = absenceCache.get(key);
    if (!p) {
      const teams = [...new Set(slate.games.flatMap((g) => [g.homeId, g.awayId]))];
      p = Promise.all(teams.map(async (t) => [t, (await adapter.getAbsences(t)).map((a) => a.playerId)] as const)).then(Object.fromEntries);
      absenceCache.set(key, p);
    }
    return p;
  }, [slate, adapter.sport]);
}

export function matchesFeed(p: Prop, f: FeedFilters, slate: Slate, out: Record<string, string[]>, side: Side = "over") {
  const pl = slate.players[p.playerId];
  if (f.teams.length && !f.teams.includes(pl.teamId)) return false;
  if (f.positions.length && !f.positions.includes(pl.position)) return false;
  if (f.oddsMin !== null && p[side] < f.oddsMin) return false;
  if (f.oddsMax !== null && p[side] > f.oddsMax) return false;
  if (f.minRate && sideRate(p.rates[f.rateWindow], side) < f.minRate) return false;
  if (f.grades.length && !f.grades.includes(gradeGroup(gradeOf(p, side)))) return false;
  if (f.lean !== "any" && p.lean !== f.lean) return false;
  if (f.teammateOut && !(out[pl.teamId] ?? []).some((id) => id !== pl.id)) return false;
  if (f.weather?.length) {
    const kinds = weatherKinds(slate.games.find((g) => g.id === p.gameId)?.weather);
    if (!f.weather.some((k) => kinds.includes(k as WeatherKind))) return false;
  }
  return true;
}

export function useFeedProps(slate: Slate | null) {
  const state = useFeed();
  const { market, sort } = state;
  const { gameIds } = useSchedule(slate);
  const side = useSide((s) => s.side);
  const { visible, byId } = useMarkets();
  const absences = useTeamAbsences(slate);
  const out = absences.data;
  // Players ruled out or doubtful drop off the board until the report clears them.
  const injuries = useInjuries();
  const f: FeedFilters = useMemo(
    () => ({ teams: state.teams, positions: state.positions, oddsMin: state.oddsMin, oddsMax: state.oddsMax, minRate: state.minRate, rateWindow: state.rateWindow, grades: state.grades, lean: state.lean, teammateOut: state.teammateOut, weather: state.weather ?? [] }),
    [state.teams, state.positions, state.oddsMin, state.oddsMax, state.minRate, state.rateWindow, state.grades, state.lean, state.teammateOut, state.weather],
  );
  return useMemo(() => {
    if (!slate) return [];
    const allowed = new Set(market === "multi" ? visible.map((m) => m.id) : [market]);
    const injured = (id: string) => ["Out", "Doubtful"].includes(injuries?.players[id]?.status ?? "");
    // Lines below what books post (a 1.5 PRA for a bench player) stay off the board.
    const real = (p: (typeof slate.props)[number]) => p.line >= (byId[p.marketId]?.minLine ?? 0);
    const list = slate.props.filter((p) => allowed.has(p.marketId) && gameIds.has(p.gameId) && real(p) && !injured(p.playerId) && matchesFeed(p, f, slate, out ?? {}, side));
    return sortProps(list, sort, slate, side);
  }, [slate, market, gameIds, sort, f, visible, byId, out, side, injuries]);
}
