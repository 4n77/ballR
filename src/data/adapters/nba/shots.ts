/**
 * Shot locations, shot types and play types, from public/data/nba-shots.json (built by scripts/build-shots.mjs
 * from NBA play-by-play). Loaded only when a screen needs it. Team keys are mapped to the site's team ids.
 */
import type { ShotData } from "@/data/types";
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
