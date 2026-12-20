import { useMemo } from "react";
import { Card, LeanTag, Num, Skeleton, rankText } from "@/components/ui";
import { useAdapter, useAsync } from "@/data/hooks";
import { ordinal } from "@/lib/format";
import type { GameLogEntry, PlayerDetail } from "@/data/types";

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
      <Card>
        <div className="px-4 pt-4 pb-3">
          <h3 className="text-base text-ink">Shooting splits</h3>
          <p className="mt-1 text-sm text-ink-3">From {szn.games} box scores this season.</p>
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
        <p className="border-t border-line px-4 py-3 text-xs text-ink-3">TS% counts threes and free throws: points / (2 × (FGA + 0.44 × FTA)). Attempts are per game.</p>
      </Card>

      <Card>
        <div className="px-4 pt-4 pb-3">
          <h3 className="text-base text-ink">Against {opp}</h3>
          <p className="mt-1 text-sm text-ink-3">What {opp} allows to opposing {posName}, ranked across the league. 30th is the softest.</p>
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
  const lean = rank === undefined ? "none" : rank >= 21 ? "over" : rank <= 10 ? "under" : "none";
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
