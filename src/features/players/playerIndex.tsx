import type { ReactNode } from "react";
import { PlayerFace } from "@/components/media";
import { euroleagueAdapter, nbaAdapter, playerIndexFor, wnbaAdapter } from "@/data/adapters/nba";
import { nhlWorld } from "@/data/nhl/world";
import { soccerWorld } from "@/data/soccer/world";
import { Face as NhlFace } from "@/features/nhl/common";
import { Face as SoccerFace, clubName } from "@/features/soccer/common";
import { playerHref } from "@/lib/links";
import { nflAdapter } from "@/data/adapters/nfl";
import { getPlayerIndex as nflIndex } from "@/data/adapters/nfl/snapshot";

export type IndexSport = "nba" | "euroleague" | "wnba" | "nfl" | "nhl" | "soccer";
const BASKET = ["nba", "euroleague", "wnba"] as const;
export const isBasket = (s: string): s is (typeof BASKET)[number] => (BASKET as readonly string[]).includes(s);

/** One player in the list or search: enough to filter, sort and link, plus a face. */
export interface Entry {
  sport: IndexSport;
  id: string;
  name: string;
  team: string;
  teamName: string;
  pos: string;
  /** Group for the position filter. */
  group: string;
  href: string;
  gp: number;
  stats: Record<string, number>;
  inj: string | null;
  /** Soccer: competitions he's played in. */
  leagues?: number[];
  note?: string;
  face: (size: number) => ReactNode;
  key: string;
}

export interface Col { key: string; label: string; dp: number; pct?: boolean; wide?: boolean }

export const COLS: Record<string, Col[]> = {
  nba: [
    { key: "gp", label: "GP", dp: 0, wide: true }, { key: "min", label: "MIN", dp: 1, wide: true }, { key: "pts", label: "PTS", dp: 1 }, { key: "reb", label: "REB", dp: 1 },
    { key: "ast", label: "AST", dp: 1 }, { key: "pra", label: "PRA", dp: 1, wide: true }, { key: "fg3m", label: "3PM", dp: 1, wide: true }, { key: "sb", label: "STL+BLK", dp: 1, wide: true },
  ],
  nfl: [
    { key: "gp", label: "GP", dp: 0, wide: true }, { key: "min", label: "SNAP%", dp: 0, wide: true }, { key: "car", label: "CAR", dp: 1, wide: true }, { key: "ryd", label: "RUSH", dp: 1 },
    { key: "tgt", label: "TGT", dp: 1, wide: true }, { key: "rec", label: "REC", dp: 1 }, { key: "recyd", label: "REC YD", dp: 1 }, { key: "td", label: "TD", dp: 0 }, { key: "fpts", label: "FPTS", dp: 1 },
  ],
  nflQB: [
    { key: "gp", label: "GP", dp: 0, wide: true }, { key: "pyd", label: "PASS YD", dp: 1 }, { key: "ptd", label: "PASS TD", dp: 0 }, { key: "int", label: "INT", dp: 0, wide: true },
    { key: "cmp", label: "CMP%", dp: 1, pct: true, wide: true }, { key: "ryd", label: "RUSH", dp: 1 }, { key: "fpts", label: "FPTS", dp: 1 },
  ],
  nhl: [
    { key: "gp", label: "GP", dp: 0, wide: true }, { key: "toi", label: "TOI", dp: 1, wide: true }, { key: "goals", label: "G", dp: 0 }, { key: "assists", label: "A", dp: 0 },
    { key: "points", label: "PTS", dp: 0 }, { key: "sog", label: "SOG/G", dp: 1, wide: true }, { key: "hits", label: "HIT/G", dp: 1, wide: true }, { key: "pm", label: "+/-", dp: 0, wide: true },
  ],
  nhlG: [
    { key: "gp", label: "GP", dp: 0 }, { key: "starts", label: "GS", dp: 0 }, { key: "sv", label: "SV%", dp: 1, pct: true }, { key: "gaa", label: "GA/G", dp: 2 },
    { key: "saves", label: "SV/G", dp: 1, wide: true }, { key: "so", label: "SO", dp: 0, wide: true },
  ],
  soccer: [
    { key: "gp", label: "Apps", dp: 0 }, { key: "min", label: "Mins", dp: 0, wide: true }, { key: "goals", label: "G", dp: 0 }, { key: "assists", label: "A", dp: 0 },
    { key: "xg", label: "xG", dp: 1, wide: true }, { key: "shots", label: "Shots", dp: 0, wide: true }, { key: "sot", label: "SOT", dp: 0, wide: true }, { key: "tackles", label: "Tkl", dp: 0, wide: true },
  ],
};

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Matches every word of the query, ignoring accents, so "mbap" finds Mbappé and "lebron lakers" works. */
export const matches = (e: Entry, q: string) => norm(q).split(/\s+/).filter(Boolean).every((w) => e.key.includes(w));

const cache: Partial<Record<IndexSport, Promise<Entry[]>>> = {};
export function loadIndex(sport: IndexSport): Promise<Entry[]> {
  cache[sport] ??= (isBasket(sport) ? basket(sport) : sport === "nfl" ? nfl() : sport === "nhl" ? nhl() : soccer()).catch((e) => { delete cache[sport]; throw e; });
  return cache[sport]!;
}

async function basket(league: "nba" | "euroleague" | "wnba"): Promise<Entry[]> {
  const ad = { nba: nbaAdapter, euroleague: euroleagueAdapter, wnba: wnbaAdapter }[league];
  const [slate, idx] = await Promise.all([ad.getSlate(), playerIndexFor(league)()]);
  const inj = await ad.getInjuryReport?.().catch(() => null);
  return idx.flatMap((r) => {
    const p = slate.players[r.id];
    if (!p) return [];
    const t = slate.teams[p.teamId];
    const i = inj?.players[p.id];
    const g = p.position.includes("C") ? "C" : p.position.includes("G") ? "G" : "F";
    return [{
      sport: league, id: p.id, name: p.name, team: p.teamId, teamName: t ? `${t.city} ${t.name}` : "", pos: p.position, group: g,
      href: playerHref(league, p), gp: r.gp, inj: i ? `${i.status}${i.short ? ` · ${i.short}` : ""}` : null, note: r.last ? "Last season" : undefined,
      stats: { gp: r.gp, min: r.min, pts: r.pts, reb: r.reb, ast: r.ast, pra: r.pts + r.reb + r.ast, fg3m: r.fg3m, sb: r.stl + r.blk },
      face: (size: number) => <PlayerFace player={p} team={t} size={size} />,
      key: norm(`${p.name} ${t?.abbr ?? ""} ${t?.city ?? ""} ${t?.name ?? ""}`),
    }];
  });
}

/** Per game for yards and volume; season totals for touchdowns and interceptions; completion rate for QBs. */
async function nfl(): Promise<Entry[]> {
  const [slate, idx, inj] = await Promise.all([nflAdapter.getSlate(), nflIndex(), nflAdapter.getInjuryReport?.().catch(() => null)]);
  return idx.flatMap((r) => {
    const p = slate.players[r.id];
    if (!p) return [];
    const t = slate.teams[p.teamId];
    const i = inj?.players[p.id];
    const a = r.stats;
    return [{
      sport: "nfl" as const, id: p.id, name: p.name, team: p.teamId, teamName: t ? `${t.city} ${t.name}` : "", pos: p.position, group: p.position,
      href: playerHref("nfl", p), gp: r.gp, inj: i ? `${i.status}${i.short ? ` · ${i.short}` : ""}` : null, note: r.last ? "Last season" : undefined,
      stats: {
        gp: r.gp, min: a.min, car: a.car, ryd: a.ryd, tgt: a.tgt, rec: a.rec, recyd: a.recyd, td: Math.round(a.td * r.gp), fpts: a.fpts,
        pyd: a.pyd, ptd: Math.round(a.ptd * r.gp), int: Math.round(a.int * r.gp), cmp: a.att ? (a.cmp / a.att) * 100 : 0,
      },
      face: (size: number) => <PlayerFace player={p} team={t} size={size} />,
      key: norm(`${p.name} ${t?.abbr ?? ""} ${t?.city ?? ""} ${t?.name ?? ""}`),
    }];
  });
}

async function nhl(): Promise<Entry[]> {
  const w = await nhlWorld();
  const d = new Date();
  const start = Date.UTC(d.getUTCMonth() >= 8 ? d.getUTCFullYear() : d.getUTCFullYear() - 1, 8, 1) / 1000;
  const out: Entry[] = [];
  for (const p of w.players.values()) {
    const t = w.teams.get(p.team);
    const base = { sport: "nhl" as const, id: String(p.id), name: p.name, team: String(p.team), teamName: t?.name ?? "", pos: p.pos, href: `/nhl/player/${p.id}`,
      inj: p.inj ? p.inj[0] : null, face: (size: number) => <NhlFace w={w} id={p.id} size={size} team={p.team} />, key: norm(`${p.name} ${t?.abbr ?? ""} ${t?.name ?? ""}`) };
    if (p.pos === "G") {
      const all = w.goalieGames.get(p.id) ?? [];
      const gs = all.some((x) => x.t >= start) ? all.filter((x) => x.t >= start) : all;
      if (!gs.length) continue;
      const sa = sum(gs.map((x) => x.sa));
      const st = gs.filter((x) => x.started);
      out.push({ ...base, group: "G", gp: gs.length, stats: { gp: gs.length, starts: st.length, sv: sa ? (sum(gs.map((x) => x.saves)) / sa) * 100 : 0, gaa: avg(st.map((x) => x.ga)), saves: avg(gs.map((x) => x.saves)), so: st.filter((x) => x.ga === 0 && x.toi >= 58).length } });
    } else {
      const all = w.skates.get(p.id) ?? [];
      const gs = all.some((x) => x.t >= start) ? all.filter((x) => x.t >= start) : all;
      if (!gs.length) continue;
      out.push({ ...base, group: p.pos === "D" ? "D" : p.pos === "C" ? "C" : "W", gp: gs.length,
        stats: { gp: gs.length, toi: avg(gs.map((x) => x.toi)), goals: sum(gs.map((x) => x.goals)), assists: sum(gs.map((x) => x.assists)), points: sum(gs.map((x) => x.points)), sog: avg(gs.map((x) => x.sog)), hits: avg(gs.map((x) => x.hits)), pm: sum(gs.map((x) => x.pm)) } });
    }
  }
  return out;
}

async function soccer(): Promise<Entry[]> {
  const w = await soccerWorld();
  const out: Entry[] = [];
  for (const p of w.players.values()) {
    const apps = w.apps.get(p.id) ?? [];
    if (!apps.length || p.team == null) continue;
    const t = w.teams.get(p.team);
    const club = apps.filter((a) => a.team === p.team);
    const s = (k: "goals" | "assists" | "shots" | "sot" | "tackles") => sum(apps.map((a) => a.stats[k]));
    const g = p.pos.startsWith("G") ? "G" : p.pos.startsWith("D") ? "D" : p.pos.startsWith("M") ? "M" : "F";
    out.push({
      sport: "soccer", id: String(p.id), name: p.name, team: String(p.team), teamName: t ? clubName(t.name) : "", pos: p.pos, group: g,
      href: `/soccer/player/${p.id}`, gp: apps.length, inj: p.inj ? p.inj[0] : null,
      leagues: [...new Set(apps.map((a) => w.match.get(a.match)?.l).filter((x): x is number => x != null))],
      note: club.length < apps.length ? `${apps.length - club.length} for another team` : undefined,
      stats: { gp: apps.length, min: sum(apps.map((a) => a.min)), goals: s("goals"), assists: s("assists"), xg: sum(apps.map((a) => a.stats.xg)), shots: s("shots"), sot: s("sot"), tackles: s("tackles") },
      face: (size: number) => <SoccerFace w={w} id={p.id} size={size} team={p.team!} />,
      key: norm(`${p.name} ${p.short} ${t?.name ?? ""}`),
    });
  }
  return out;
}
