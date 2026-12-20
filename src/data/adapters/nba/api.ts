/*
 * Bzzoiro Basketball API source (https://sports.bzzoiro.com/basketball/api/v2/).
 *
 * The browser never sees the API key. Requests go to /api/bzz/..., and server/proxy.mjs
 * forwards them with the Authorization header taken from the BZZ_API_KEY environment variable.
 *
 * The API has games, players, game logs and game-level odds (winner, spread, total) but no
 * player prop lines. Until a props feed is added, lines here are model lines derived from each
 * player's recent game log, and they are labelled as such in the UI ("Model line").
 */
import type { Game, GameLogEntry, Player, PlayerDetail, Prop, Slate, Team } from "../../types";
import { NBA_MARKETS } from "./markets";
import { gradeFromRank, dvpRank } from "./mock";
import { hitRates } from "../../derive";

const BASE = "/api/bzz/basketball/api/v2";

interface Page<T> { count: number; next: string | null; previous: string | null; results: T[] }
interface ApiTeam { id: number; name: string; short_name?: string; country_code?: string }
interface ApiEvent {
  id: number; league: { id: number; name: string }; home_team: ApiTeam; away_team: ApiTeam;
  event_date: string; status: string; venue?: { name?: string } | null;
}
interface ApiPlayer { id: number; name: string; position?: string; height?: number | string | null; jersey_number?: number | null; team?: ApiTeam | number | null }
interface ApiGameLog {
  event_id: number; date: string; opponent: string; minutes?: number; points?: number; rebounds?: number;
  assists?: number; steals?: number; blocks?: number; turnovers?: number; three_pt?: string; ft?: string;
  fg?: string; fouls?: number; home?: boolean; result?: string;
}

async function get<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) qs.set(k, String(v));
  const res = await fetch(`${BASE}${path}${qs.size ? `?${qs}` : ""}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`${res.status} ${(body as { error?: string }).error ?? res.statusText}`);
  }
  return res.json() as Promise<T>;
}

/** Runs async jobs with a cap on how many are in flight. */
async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}

const made = (s?: string) => Number((s ?? "0-0").split("-")[0]) || 0;
const att = (s?: string) => Number((s ?? "0-0").split("-")[1]) || 0;
const abbr = (t: ApiTeam) => (t.short_name ?? t.name.slice(0, 3)).toUpperCase().slice(0, 3);
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

export function createNbaApiSource() {
  let nbaLeagueId: number | null = null;
  const cache: { slate?: Slate; logs: Map<string, GameLogEntry[]>; teamByName: Map<string, string> } = {
    logs: new Map(), teamByName: new Map(),
  };

  async function leagueId() {
    if (nbaLeagueId) return nbaLeagueId;
    const leagues = await get<Page<{ id: number; name: string }>>("/leagues/", { limit: 200 });
    const nba = leagues.results.find((l) => l.name.trim().toUpperCase() === "NBA");
    if (!nba) throw new Error("NBA league not found in API");
    nbaLeagueId = nba.id;
    return nba.id;
  }

  async function playerLog(pid: string): Promise<GameLogEntry[]> {
    const hit = cache.logs.get(pid);
    if (hit) return hit;
    const res = await get<{ games: ApiGameLog[] }>(`/players/${pid}/games/`, { limit: 20 });
    const log = res.games.map<GameLogEntry>((g) => ({
      date: g.date, opponentId: cache.teamByName.get(g.opponent) ?? g.opponent, home: g.home ?? false,
      result: g.result === "W" ? "W" : "L", teamScore: 0, oppScore: 0, minutes: g.minutes ?? 0,
      stats: {
        min: g.minutes ?? 0, pts: g.points ?? 0, reb: g.rebounds ?? 0, ast: g.assists ?? 0, stl: g.steals ?? 0,
        blk: g.blocks ?? 0, tov: g.turnovers ?? 0, pf: g.fouls ?? 0, fg3m: made(g.three_pt), fgm: made(g.fg),
        ftm: made(g.ft), fta: att(g.ft),
      },
    }));
    cache.logs.set(pid, log);
    return log;
  }

  async function getSlate(): Promise<Slate> {
    if (cache.slate) return cache.slate;
    const league = await leagueId();
    const events = await get<Page<ApiEvent>>("/events/", { league, status: "scheduled", date_from: day(0), date_to: day(2), limit: 50 });

    const teams: Record<string, Team> = {};
    const games: Game[] = events.results.map((e) => {
      for (const t of [e.home_team, e.away_team]) {
        teams[String(t.id)] = { id: String(t.id), name: t.name, city: "", abbr: abbr(t) };
        cache.teamByName.set(t.name, String(t.id));
      }
      return {
        id: String(e.id), sport: "nba", startsAt: e.event_date, homeId: String(e.home_team.id),
        awayId: String(e.away_team.id), venue: e.venue?.name ?? "",
      };
    });

    const players: Record<string, Player> = {};
    await pool(Object.keys(teams), 4, async (teamId) => {
      const res = await get<Page<ApiPlayer>>("/players/", { team: teamId, limit: 30 });
      res.results.forEach((p, i) => {
        players[String(p.id)] = {
          id: String(p.id), name: p.name, teamId, position: (p.position ?? "G").toUpperCase(),
          height: p.height ? String(p.height) : "", number: p.jersey_number ?? 0, role: i < 5 ? "starter" : "bench",
        };
      });
    });

    const props: Prop[] = [];
    const ids = Object.keys(players);
    await pool(ids, 6, async (pid) => {
      const log = await playerLog(pid).catch(() => []);
      if (log.length < 5) return;
      const pl = players[pid];
      const game = games.find((g) => g.homeId === pl.teamId || g.awayId === pl.teamId);
      if (!game) return;
      const opp = game.homeId === pl.teamId ? game.awayId : game.homeId;
      for (const m of NBA_MARKETS.filter((x) => ["pts", "reb", "ast", "fg3m", "pa", "pr", "ra", "pra"].includes(x.id))) {
        const vals = log.map((g) => m.value(g.stats));
        const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
        if (mean < 1.5) continue;
        const line = Math.floor(mean) + 0.5;
        const l10 = log.slice(0, 10).reverse().map((g) => ({
          value: m.value(g.stats), hit: m.value(g.stats) > line, date: g.date, opp: teams[g.opponentId]?.abbr ?? g.opponentId.slice(0, 3),
        }));
        const hitRate = l10.filter((x) => x.hit).length / Math.max(1, l10.length);
        const fair = (p: number) => Math.round((1 / Math.min(0.95, Math.max(0.05, p))) * 100) / 100;
        const now = new Date().toISOString();
        // Defence ranks come from the sample model (matched by team abbreviation) until a DvP source is added.
        const rank = dvpRank(teams[opp].abbr.toLowerCase(), pl.position, m.primaryStat);
        props.push({
          id: `${game.id}:${pid}:${m.id}`, sport: "nba", playerId: pid, gameId: game.id, marketId: m.id,
          line, book: "model", over: fair(hitRate), under: fair(1 - hitRate),
          prices: [{ book: "model", line, over: fair(hitRate), under: fair(1 - hitRate), openLine: line, openOver: fair(hitRate), openUnder: fair(1 - hitRate), openedAt: now, updatedAt: now }],
          l10, hits: l10.filter((x) => x.hit).length, grade: gradeFromRank(rank), oppRank: rank,
          rates: hitRates(vals, line),
          recent: log.slice(0, 20).reverse().map((g) => ({ value: m.value(g.stats), date: g.date, opp: teams[g.opponentId]?.abbr ?? g.opponentId.slice(0, 3), home: g.home })),
          projection: Math.round(mean * 10) / 10, edge: 0, lean: "none",
        });
      }
    });

    cache.slate = { sport: "nba", games, teams, players, props, generatedAt: new Date().toISOString(), source: "api" };
    return cache.slate;
  }

  async function getPlayerDetail(playerId: string): Promise<PlayerDetail | null> {
    const slate = await getSlate();
    const player = slate.players[playerId];
    if (!player) return null;
    const game = slate.games.find((g) => g.homeId === player.teamId || g.awayId === player.teamId);
    if (!game) return null;
    const log = await playerLog(playerId);
    const keys = Object.keys(log[0]?.stats ?? {});
    const stats = Object.fromEntries(keys.map((k) => [k, log.reduce((a, g) => a + g.stats[k], 0) / Math.max(1, log.length)]));
    const oppId = game.homeId === player.teamId ? game.awayId : game.homeId;
    return {
      player, team: slate.teams[player.teamId], game, opponent: slate.teams[oppId],
      props: slate.props.filter((p) => p.playerId === playerId),
      averages: { "2026": { games: log.length, stats }, "2025": { games: 0, stats: {} } },
      log,
    };
  }

  return { getSlate, getPlayerDetail };
}
