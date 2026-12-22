/**
 * Shot locations, shot types and play types, from public/data/nba-shots.json (built by scripts/build-shots.mjs
 * from NBA play-by-play). Loaded only when a screen needs it. Team keys are mapped to the site's team ids.
 */
import type { MatchupMetric, ShotCell, ShotData, TeamShots } from "@/data/types";
import { NBA_MARKET_MAP } from "./markets";
import { teamIdMap } from "./snapshot";

interface RawShots extends Partial<ShotData> {
  status?: { pbp: string; playTypes: string };
}

let shotsP: Promise<ShotData | null> | null = null;

export function getShotData(): Promise<ShotData | null> {
  shotsP ??= Promise.all([
    fetch(`${import.meta.env.BASE_URL}data/nba-shots.json`, { cache: "no-cache" }).then((r) => (r.ok ? (r.json() as Promise<RawShots>) : null)),
    teamIdMap(),
  ])
    .then(([raw, tid]) => {
      if (!raw || !raw.games || !raw.zones || !raw.league || !raw.players || !raw.teams) return null;
      const site = (k: string) => tid.get(Number(k)) ?? `t${k}`;
      return {
        season: raw.season ?? "",
        games: raw.games,
        zones: raw.zones,
        types: raw.types ?? [],
        league: raw.league,
        players: raw.players,
        teams: Object.fromEntries(Object.entries(raw.teams).map(([k, v]) => [site(k), v])),
        play: raw.play
          ? { ...raw.play, teams: Object.fromEntries(Object.entries(raw.play.teams).map(([k, v]) => [site(k), v])) }
          : null,
      };
    })
    .catch(() => null);
  return shotsP;
}

const SCORING = new Set(["pts", "fgm", "fga", "fg3m", "fg3a"]);
const RIM = [0, 1];
const THREE = [5, 6, 7, 8, 9];
const CORNER = [5, 6];

/**
 * Opponent numbers from shot locations, for scoring markets: paint points and rim defence, corner threes,
 * and how well they defend the spots this player shoots from (his shot diet).
 */
export async function shotMetrics(pos: string, marketId: string, playerId?: string): Promise<MatchupMetric[]> {
  const m = NBA_MARKET_MAP[marketId];
  if (!m || ![...SCORING].some((k) => m.value({ [k]: 1 }) > 0)) return [];
  const sd = await getShotData();
  if (!sd) return [];
  const teams = Object.entries(sd.teams).filter(([, t]) => t.n > 0);
  const sum = (cells: ShotCell[], ix: number[], j: 0 | 1) => ix.reduce((a, i) => a + (cells[i]?.[j] ?? 0), 0);
  const metric = (key: string, label: string, fmt: "dec" | "pct", scope: MatchupMetric["scope"], get: (t: TeamShots) => number | null): MatchupMetric => ({
    key, label, fmt, up: true, scope,
    values: Object.fromEntries(teams.flatMap(([id, t]) => { const x = get(t); return x == null || !Number.isFinite(x) ? [] : [[id, x]]; })),
  });
  const out: MatchupMetric[] = [];
  const three = m.value({ fg3m: 1 }) > 0 || m.value({ fg3a: 1 }) > 0;

  // His shot diet: the share of his shots from each zone, priced at what the opponent allows there.
  const p = playerId ? sd.players[playerId] : undefined;
  const att = p ? p.z.reduce((a, c) => a + c[1], 0) : 0;
  if (p && att >= 40) {
    const val = (i: number) => (THREE.includes(i) ? 3 : 2);
    out.push(metric("diet", "Pts per shot at his spots", "dec", "shots", (t) => {
      let x = 0;
      p.z.forEach((c, i) => { const a = t.z[i]?.[1] ?? 0; if (a) x += (c[1] / att) * val(i) * ((t.z[i][0]) / a); });
      return x;
    }));
  }
  if (!three) {
    out.push(metric("paintPts", "Paint points allowed", "dec", "shots", (t) => (2 * sum(t.z, RIM, 0)) / t.n));
    const g = pos in (sd.teams[teams[0]?.[0]]?.zp ?? {}) ? pos : null;
    if (g) out.push(metric("rimFgPos", `Rim FG% allowed`, "pct", "pos", (t) => { const c = t.zp[g]?.[0]; return c?.[1] ? (100 * c[0]) / c[1] : null; }));
    out.push(metric("rimFg", "Rim FG% allowed", "pct", "shots", (t) => { const a = t.z[0]?.[1]; return a ? (100 * t.z[0][0]) / a : null; }));
  }
  out.push(metric("threeFg", "3P% allowed", "pct", "shots", (t) => { const a = sum(t.z, THREE, 1); return a ? (100 * sum(t.z, THREE, 0)) / a : null; }));
  if (three) out.push(metric("cornerA", "Corner 3s allowed", "dec", "shots", (t) => sum(t.z, CORNER, 1) / t.n));
  return out;
}
