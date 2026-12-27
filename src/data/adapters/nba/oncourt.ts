/**
 * Shared floor time between opponents, from the play-by-play (scripts/build-shots.mjs writes
 * public/data/nba-oncourt.json). NBA only. Loaded on first use, as only the Likely defenders card needs it.
 */

/** [a, b, seconds together, aFgm, aFga, aPts, bFgm, bFga, bPts]: each side's shooting while the other was on. */
type Row = [number, number, number, number, number, number, number, number, number];

let p: Promise<Map<string, Row[]> | null> | null = null;

function load() {
  p ??= fetch(`${import.meta.env.BASE_URL}data/nba-oncourt.json`, { cache: "no-cache" })
    .then((r) => (r.ok ? (r.json() as Promise<{ games: Record<string, Row[]> }>) : null))
    .then((j) => (j?.games ? new Map(Object.entries(j.games)) : null))
    .catch(() => null);
  return p;
}

/** One game: minutes the two shared the floor, and the player's shooting while the defender was on. */
export interface Together { gameId: string; min: number; fgm: number; fga: number; pts: number }

/** For each of the given games, the player against the defender. Games with no shared minute are left out. */
export async function together(playerId: string, defId: string, gameIds: string[]): Promise<Together[] | null> {
  const games = await load();
  if (!games) return null;
  const me = Number(playerId), him = Number(defId);
  const out: Together[] = [];
  for (const id of gameIds) {
    const rows = games.get(id);
    if (!rows) continue;
    for (const r of rows) {
      if (r[0] === me && r[1] === him) { out.push({ gameId: id, min: r[2] / 60, fgm: r[3], fga: r[4], pts: r[5] }); break; }
      if (r[0] === him && r[1] === me) { out.push({ gameId: id, min: r[2] / 60, fgm: r[6], fga: r[7], pts: r[8] }); break; }
    }
  }
  return out;
}

/** True once the file has loaded and holds the game, so a missing pair means they never shared the floor. */
export async function hasGame(gameId: string) {
  return !!(await load())?.has(gameId);
}
