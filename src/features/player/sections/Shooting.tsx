import { r30 } from "@/components/ui";
import { useMemo, useState, type ReactNode } from "react";
import { Card, LeanTag, Num, Segmented, Skeleton, StrengthTag, rankText, strengthFromRank } from "@/components/ui";
import { useAdapter, useAsync } from "@/data/hooks";
import { ordinal } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { GameLogEntry, PlayerDetail, ShotData } from "@/data/types";
import { Court, GROUPS, ZoneCourt, ZoneLegend, allowedRank, diffBand, dotsOf, fmtPct as pctText, groupCells, pct, rankBand, zonesOf, type GroupId, type ZoneView } from "../ShotChart";

/** Shooting splits from box scores, and how the opponent defends the player's position. */
function splits(log: GameLogEntry[]) {
  const sum = (k: string) => log.reduce((a, g) => a + (g.stats[k] ?? 0), 0);
  const n = Math.max(1, log.length);
  const fgm = sum("fgm"), fga = sum("fga"), tpm = sum("fg3m"), tpa = sum("fg3a"), ftm = sum("ftm"), fta = sum("fta"), pts = sum("pts");
  const pct = (a: number, b: number) => (b ? (a / b) * 100 : null);
  return {
    games: log.length,
    fg: pct(fgm, fga), tp: pct(tpm, tpa), ft: pct(ftm, fta),
    efg: pct(fgm + 0.5 * tpm, fga),
    ts: pct(pts, 2 * (fga + 0.44 * fta)),
    fga: fga / n, tpa: tpa / n, fta: fta / n, tpm: tpm / n,
    threeShare: fga ? tpa / fga : 0,
  };
}

const WINDOWS = [
  { key: "szn", label: "Season", n: Infinity },
  { key: "l10", label: "L10", n: 10 },
  { key: "l5", label: "L5", n: 5 },
] as const;

export function ShootingSection({ data }: { data: PlayerDetail }) {
  const adapter = useAdapter();
  const dvp = useAsync(() => adapter.getDefenseVsPosition(data.opponent.id, data.player.position), [data.opponent.id, data.player.position]);
  const rows = useMemo(() => WINDOWS.map((w) => ({ ...w, s: splits(data.log.slice(0, w.n)) })), [data.log]);
  const opp = data.opponent.abbr;
  const posName = adapter.positionNames[data.player.position] ?? `${data.player.position}s`;
  const szn = rows[0].s, l10 = rows[1].s;
  const rankOf = (stat: string) => dvp.data?.find((r) => r.stat === stat);

  const fmtPct = (v: number | null) => (v === null ? "-" : `${v.toFixed(1)}`);

  return (
    <>
      <ShotPanels data={data} />
      <Card>
        <div className="px-4 pt-3.5 pb-2.5">
          <h3 className="text-base text-ink">Shooting splits</h3>
          <p className="mt-0.5 text-xs text-ink-3">From {szn.games} box scores this season.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-line text-[11px] text-ink-3">
                <th className="px-4 py-2.5 text-left font-normal">Window</th>
                <th className="px-2 py-2.5 text-right font-normal">FG%</th>
                <th className="px-2 py-2.5 text-right font-normal">3P%</th>
                <th className="px-2 py-2.5 text-right font-normal">FT%</th>
                <th className="px-2 py-2.5 text-right font-normal">TS%</th>
                <th className="px-2 py-2.5 text-right font-normal">FGA</th>
                <th className="px-2 py-2.5 text-right font-normal">3PA</th>
                <th className="px-4 py-2.5 text-right font-normal">FTA</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ key, label, s }) => (
                <tr key={key} className="border-b border-line last:border-b-0">
                  <td className="px-4 py-3 text-ink">{label}</td>
                  <td className="px-2 py-3 text-right text-ink-2"><Num>{fmtPct(s.fg)}</Num></td>
                  <td className="px-2 py-3 text-right text-ink-2"><Num>{fmtPct(s.tp)}</Num></td>
                  <td className="px-2 py-3 text-right text-ink-2"><Num>{fmtPct(s.ft)}</Num></td>
                  <td className="px-2 py-3 text-right text-ink"><Num>{fmtPct(s.ts)}</Num></td>
                  <td className="px-2 py-3 text-right text-ink-2"><Num>{s.fga.toFixed(1)}</Num></td>
                  <td className="px-2 py-3 text-right text-ink-2"><Num>{s.tpa.toFixed(1)}</Num></td>
                  <td className="px-4 py-3 text-right text-ink-2"><Num>{s.fta.toFixed(1)}</Num></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <div className="px-4 pt-3.5 pb-2.5">
          <h3 className="text-base text-ink">Against {opp}</h3>
          <p className="mt-0.5 text-xs text-ink-3">Allowed to {posName}, league rank. 30th is softest.</p>
        </div>
        {!dvp.data ? (
          <Skeleton className="mx-4 mb-4 h-40" />
        ) : (
          <div className="divide-y divide-line border-t border-line">
            <Takeaway
              title="Threes made"
              rank={rankOf("fg3m")?.rank.szn}
              allowed={rankOf("fg3m")?.allowed}
              body={`${Math.round(szn.threeShare * 100)}% of his shots are threes (${l10.tpa.toFixed(1)} attempts a game over the last 10, ${l10.tp === null ? "no makes yet" : `${l10.tp.toFixed(0)}% made`}).`}
            />
            <Takeaway
              title="Field goals made"
              rank={rankOf("fgm")?.rank.szn}
              allowed={rankOf("fgm")?.allowed}
              body={`${szn.fga.toFixed(1)} attempts a game at ${fmtPct(szn.fg)}% this season, ${fmtPct(l10.fg)}% over the last 10.`}
            />
            <Takeaway
              title="Free throws made"
              rank={rankOf("ftm")?.rank.szn}
              allowed={rankOf("ftm")?.allowed}
              body={`${szn.fta.toFixed(1)} free throw attempts a game, ${fmtPct(szn.ft)}% made.`}
            />
          </div>
        )}
      </Card>
    </>
  );
}

function Takeaway({ title, rank, allowed, body }: { title: string; rank?: number; allowed?: number; body: string }) {
  const lean = rank === undefined ? "none" : r30(rank) >= 21 ? "over" : r30(rank) <= 10 ? "under" : "none";
  return (
    <div className="px-4 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-base text-ink">{title}</span>
        <LeanTag lean={lean} />
      </div>
      {rank !== undefined && (
        <div className="mt-1 text-sm">
          <span className={rankText(rank)}>{ordinal(rank)}</span>
          <span className="text-ink-3"> · <Num>{String(allowed ?? "-")}</Num> allowed per game</span>
        </div>
      )}
      <p className="mt-1.5 text-sm text-ink-2">{body}</p>
    </div>
  );
}

/* ---------------------------------------------------------------- shot chart, shot types, play types */

function useShots() {
  const adapter = useAdapter();
  return useAsync(() => adapter.getShotData(), [adapter.sport]);
}

function ShotPanels({ data }: { data: PlayerDetail }) {
  const shots = useShots();
  if (shots.loading) return <Card><Skeleton className="m-4 h-64" /></Card>;
  if (!shots.data) return <Card><p className="px-4 py-3.5 text-sm text-ink-3">Shot locations are not in this data build yet.</p></Card>;
  return (
    <>
      <ShotChartPanel data={data} shots={shots.data} />
      <ShotTypesPanel data={data} shots={shots.data} />
      <PlayTypesPanel data={data} shots={shots.data} />
    </>
  );
}

type ChartMode = "matchup" | "fg" | "shots";

/** League rank of a defence in one chart group, against one position (1 = lowest FG% allowed, toughest). */
function groupRank(shots: ShotData, teamId: string, pos: string, gi: number) {
  return allowedRank(shots, teamId, (t) => groupCells(shots.zones, t.zp[pos])[gi]);
}

function ShotChartPanel({ data, shots }: { data: PlayerDetail; shots: ShotData }) {
  const [mode, setMode] = useState<ChartMode>("matchup");
  const [win, setWin] = useState<"szn" | "l10">("szn");
  const p = shots.players[data.player.id];
  const opp = data.opponent;
  const pos = data.player.position;
  const posName = useAdapter().positionNames[pos] ?? `${pos}s`;

  const dots = useMemo(() => (p ? dotsOf(p, win === "l10" ? 10 : Infinity) : []), [p, win]);
  const g = useMemo(() => (p ? groupCells(shots.zones, win === "szn" ? p.z : zonesOf(shots.zones, dots)) : []), [p, win, dots, shots.zones]);
  const lg = useMemo(() => groupCells(shots.zones, shots.league.z), [shots]);
  const ranks = useMemo(() => GROUPS.map((_, i) => groupRank(shots, opp.id, pos, i)), [shots, opp.id, pos]);
  const total = g.reduce((a, c) => a + c[1], 0);

  if (!p) return <Card><p className="px-4 py-3.5 text-sm text-ink-3">No shots recorded for him this season.</p></Card>;

  const min = win === "szn" ? 5 : 3;
  const values = Object.fromEntries(GROUPS.map((grp, i) => {
    const c = g[i];
    const share = total ? `${Math.round((c[1] / total) * 100)}%` : "-";
    if (mode === "matchup") {
      const r = ranks[i];
      return [grp.id, { band: r ? rankBand(r.rank) : null, main: share, pill: r ? `#${r.rank}` : "-" }];
    }
    const mine = pct(c), avg = pct(lg[i]);
    return [grp.id, { band: c[1] >= min && mine !== null && avg !== null ? diffBand(mine, avg) : null, main: pctText(mine), pill: `${c[0]}/${c[1]}` }];
  })) as Record<GroupId, ZoneView>;
  // His three most-used areas, with how the opponent defends them.
  const top = GROUPS.map((grp, i) => ({ grp, i, share: total ? g[i][1] / total : 0 })).sort((a, b) => b.share - a.share).slice(0, 3);

  return (
    <Card>
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
        <h3 className="text-base text-ink">Shot chart</h3>
        <Segmented size="sm" value={win} onChange={setWin} options={[{ value: "szn", label: "Season" }, { value: "l10", label: "L10" }]} />
      </div>
      <div className="flex items-center gap-2 px-4 pt-2.5">
        <Segmented size="sm" value={mode} onChange={setMode} options={[{ value: "matchup", label: `v ${opp.abbr}` }, { value: "fg", label: "His FG%" }, { value: "shots", label: "Shots" }]} />
        <span className="ml-auto text-xs text-ink-3"><Num>{`${total} FGA`}</Num></span>
      </div>
      <div className="px-4 pt-3">
        <div className="overflow-hidden rounded-xl border border-line">
          {mode === "shots" ? <Court dots={dots} /> : <ZoneCourt values={values} />}
        </div>
        <div className="pt-2.5 pb-1">
          {mode === "shots" ? (
            <div className="flex items-center gap-4 text-xs text-ink-3">
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-pos" /> Made</span>
              <span className="inline-flex items-center gap-1.5"><span className="text-neg">×</span> Missed</span>
            </div>
          ) : mode === "matchup" ? (
            <ZoneLegend main="Share of his shots" pill={`${opp.abbr} rank v ${posName}`} ends={["Tough", "Soft"]} />
          ) : (
            <ZoneLegend main="His FG%" pill="Made / attempted" ends={["Below league", "Above"]} />
          )}
        </div>
      </div>
      <ul className="mt-2 border-t border-line">
        {top.map(({ grp, i, share }) => {
          const r = ranks[i];
          return (
            <li key={grp.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-sm last:border-b-0">
              <span className="min-w-0 flex-1 truncate text-ink">{grp.label}</span>
              <span className="text-xs text-ink-3"><Num>{`${Math.round(share * 100)}% of shots`}</Num></span>
              {r ? <span className={cn("w-10 text-right text-xs", rankText(r.rank))}>{ordinal(r.rank)}</span> : <span className="w-10" />}
              {r ? <StrengthTag value={strengthFromRank(r.rank)} /> : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function ShotTypesPanel({ data, shots }: { data: PlayerDetail; shots: ShotData }) {
  const p = shots.players[data.player.id];
  const opp = data.opponent;
  const rows = useMemo(() => {
    if (!p) return [];
    return shots.types
      .map((label, i) => ({ label, i, c: p.t[i], perGame: p.t[i][1] / Math.max(1, p.g), rank: allowedRank(shots, opp.id, (t) => t.t[i]) }))
      .filter((r) => r.perGame >= 0.4)
      .sort((a, b) => b.perGame - a.perGame);
  }, [p, shots, opp.id]);
  if (!p || !rows.length) return null;
  const assisted = p.ast[1] ? p.ast[0] / p.ast[1] : null;
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3 px-4 pt-3.5 pb-2.5">
        <h3 className="text-base text-ink">Shot types</h3>
        {assisted !== null && <span className="text-xs text-ink-3"><Num>{`${Math.round(assisted * 100)}%`}</Num> of makes assisted</span>}
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-y border-line text-[11px] text-ink-3">
            <th className="py-2 pl-4 text-left font-normal">Type</th>
            <th className="px-2 text-right font-normal">FGA/g</th>
            <th className="px-2 text-right font-normal">FG%</th>
            <th className="px-2 text-right font-normal">Lg</th>
            <th className="pr-4 pl-2 text-right font-normal">v {opp.abbr}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const mine = pct(r.c), lg = pct(shots.league.t[r.i]);
            const d = mine !== null && lg !== null ? mine - lg : 0;
            return (
              <tr key={r.label} className="border-b border-line last:border-b-0">
                <td className="py-2.5 pl-4 text-ink">{r.label}</td>
                <td className="px-2 text-right text-ink-2"><Num>{r.perGame.toFixed(1)}</Num></td>
                <td className={cn("px-2 text-right", d >= 0.03 ? "text-pos" : d <= -0.03 ? "text-neg" : "text-ink")}><Num>{pctText(mine)}</Num></td>
                <td className="px-2 text-right text-ink-3"><Num>{pctText(lg)}</Num></td>
                <td className={cn("pr-4 pl-2 text-right", r.rank ? rankText(r.rank.rank) : "text-ink-3")}>{r.rank ? ordinal(r.rank.rank) : "-"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="border-t border-line px-4 py-2.5 text-[11px] text-ink-3">v {opp.abbr}: FG% allowed on that shot type, 1st = toughest.</p>
    </Card>
  );
}

function PlayTypesPanel({ data, shots }: { data: PlayerDetail; shots: ShotData }) {
  const opp = data.opponent;
  const play = shots.play;
  const rows = useMemo(() => {
    const mine = play?.players[data.player.id];
    if (!play || !mine) return [];
    return play.types
      .map((label, i) => {
        const r = mine[i];
        const teams = Object.entries(play.teams).map(([id, t]) => [id, t[i]?.[1] ?? null] as const).filter(([, v]) => v !== null) as [string, number][];
        const theirs = teams.find(([id]) => id === opp.id)?.[1];
        const rank = theirs === undefined ? null : teams.filter(([, v]) => v < theirs).length + 1;
        return r ? { label, freq: r[0], ppp: r[1], fg: r[2], poss: r[3], pctile: r[4] ?? null, rank, oppPpp: theirs ?? null } : null;
      })
      .filter((r): r is NonNullable<typeof r> => !!r && r.freq >= 0.03)
      .sort((a, b) => b.freq - a.freq);
  }, [play, data.player.id, opp.id]);

  if (!play) {
    return <Card><p className="px-4 py-3.5 text-sm text-ink-3">Play types (spot up, pick and roll) are not available in this data build.</p></Card>;
  }
  if (!rows.length) return null;
  return (
    <Card>
      <div className="px-4 pt-3.5 pb-2.5">
        <h3 className="text-base text-ink">Play types</h3>
        <p className="mt-0.5 text-xs text-ink-3">Share of his plays, points per play. v {opp.abbr}: points allowed per play, 1st = toughest.</p>
      </div>
      <ul className="border-t border-line">
        {rows.map((r) => (
          <li key={r.label} className="border-b border-line px-4 py-2.5 last:border-b-0">
            <div className="flex items-center gap-3 text-sm">
              <span className="min-w-0 flex-1 truncate text-ink">{r.label}</span>
              <span className="w-11 text-right text-ink-2"><Num>{`${Math.round(r.freq * 100)}%`}</Num></span>
              <span className="w-10 text-right text-ink"><Num>{r.ppp.toFixed(2)}</Num></span>
              {r.rank ? <StrengthTag value={strengthFromRank(r.rank)} /> : <span className="w-14" />}
            </div>
            <div className="mt-1.5 flex items-center gap-3">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-card-3">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.min(100, r.freq * 250)}%` }} />
              </span>
              <span className="text-[11px] text-ink-3">
                {r.pctile !== null && <><Num>{ordinal(Math.max(1, Math.round(r.pctile * 100)))}</Num> pctl · </>}
                FG <Num>{pctText(r.fg)}</Num>
                {r.rank ? <> · {opp.abbr} <span className={rankText(r.rank)}>{ordinal(r.rank)}</span></> : null}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The opponent's shots allowed by zone, for the Defence tab. */
export function ShotsAllowedPanel({ teamId, teamAbbr, pos, picker }: { teamId: string; teamAbbr: string; pos: string; picker?: ReactNode }) {
  const shots = useShots();
  const s = shots.data;
  const posName = useAdapter().positionNames[pos] ?? `${pos}s`;
  const values = useMemo(() => {
    if (!s || !s.teams[teamId]) return null;
    return Object.fromEntries(GROUPS.map((grp, i) => {
      const r = groupRank(s, teamId, pos, i);
      return [grp.id, r ? { band: rankBand(r.rank), main: pctText(r.value), pill: `#${r.rank}` } : { band: null, main: "-", pill: "-" }];
    })) as Record<GroupId, ZoneView>;
  }, [s, teamId, pos]);
  if (shots.loading) return <Card><Skeleton className="m-4 h-56" /></Card>;
  if (!s || !values) return null;
  return (
    <Card>
      <div className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2.5">
        <div className="min-w-0">
          <h3 className="text-base text-ink">Shots allowed by {teamAbbr}</h3>
          <p className="mt-0.5 text-xs text-ink-3">To {posName}, by zone.</p>
        </div>
        {picker}
      </div>
      <div className="px-4 pb-3.5">
        <div className="overflow-hidden rounded-xl border border-line"><ZoneCourt values={values} /></div>
        <div className="pt-2.5"><ZoneLegend main="FG% allowed" pill="League rank, 1st = toughest" ends={["Tough", "Soft"]} /></div>
      </div>
    </Card>
  );
}
