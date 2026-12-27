import { Num, leagueTeams } from "@/components/ui";
import { TeamLogo } from "@/components/media";
import { useAdapter, useAsync } from "@/data/hooks";
import { sportUi } from "@/data/sportUi";
import { DVP_FOR } from "@/data/adapters/nfl/markets";
import { cn } from "@/lib/cn";
import { formatLine, oneOf, shortDate, shortName } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import { summarise } from "@/stats/engine";
import { useView } from "./view";
import type { MatchupScope } from "@/data/types";

/** Rank 1 allows the least. Green when soft for this player, red when tough. */
function RankChip({ rank, n }: { rank: number; n: number }) {
  const r = (rank * 30) / n;
  const cls = r >= 24 ? "bg-pos text-bg" : r >= 19 ? "bg-pos-soft text-pos" : r <= 6 ? "bg-neg text-bg" : r <= 11 ? "bg-neg-soft text-neg" : "bg-card-3 text-ink-2";
  return <span className={cn("inline-flex min-w-9 justify-center rounded-[4px] px-1 text-[11px] leading-5", cls)}><Num>{`#${rank}`}</Num></span>;
}

/** Everything about the coming game for the stat on screen: the pick, the game's lines and how the opponent defends. */
export function NextGameCard() {
  const v = useView();
  const adapter = useAdapter();
  const tz = useTimeZone();
  const { data, market, line, side } = v;
  const opp = data.opponent;
  const ui = sportUi(v.sport);
  const nfl = v.sport === "nfl";
  const pos = data.player.position;
  const atHome = data.game.homeId === data.team.id;
  const n = leagueTeams;

  const dvp = useAsync(() => adapter.getDefenseVsPosition(opp.id, pos), [opp.id, pos, adapter.sport]);
  const rel = useAsync(() => adapter.getMatchupStats?.(opp.id, pos, market.id, data.player.id) ?? Promise.resolve(null), [opp.id, pos, market.id, data.player.id, adapter.sport]);
  const ctx = useAsync(() => adapter.getTeamContext(opp.id, data.game.startsAt), [opp.id, adapter.sport]);
  const odds = useAsync(() => adapter.getGameOdds(data.game.id), [data.game.id, adapter.sport]);
  const own = useAsync(() => adapter.getTeamContext(data.team.id, data.game.startsAt), [data.team.id, adapter.sport]);

  // Which defence stats feed this market: any stat that moves its value, else its main stat.
  const rows = dvp.data ?? [];
  const feeds = rows.filter((r) => market.value({ [r.stat]: 1 }) > 0).map((r) => r.stat);
  const focus = new Set(feeds.length ? feeds : [market.primaryStat]);
  const allowed = nfl ? DVP_FOR[pos] ?? rows.map((r) => r.stat) : rows.map((r) => r.stat);
  const ordered = [...rows.filter((r) => focus.has(r.stat)), ...rows.filter((r) => !focus.has(r.stat) && allowed.includes(r.stat))];
  const label = (k: string) => adapter.dvpStats?.find((s) => s.key === k)?.label ?? v.statLabel(k);

  const o = odds.data;
  const spread = o?.spread ? (atHome ? o.spread.line : -o.spread.line) : null;
  const total = o?.total?.line ?? null;
  const vsOpp = data.games.filter((g) => g.opp === opp.id).map((g) => market.value(g.stats));
  const l10 = summarise(v.pool.slice(0, 10).map((g) => market.value(g.stats)), line);
  const yes = market.kind === "yesno";
  const chance = side === "over" ? v.probs.over : v.probs.under;
  const posName = adapter.positionNames[pos] ?? `${pos}s`;
  const styleName = adapter.dvpGroups?.style?.find((g) => rel.data?.some((r) => r.scope === "style" && r.label.toLowerCase().endsWith(g.label.toLowerCase().replace(/s$/, ""))))?.label;
  // One overall read: the average spot across every ranked number, 0 toughest to 1 softest.
  const relRows = rel.data ?? [];
  const grade = relRows.length ? relRows.reduce((a, r) => a + (r.rank - 1) / Math.max(1, r.n - 1), 0) / relRows.length : null;
  const last5 = (ctx.data?.last ?? []).slice(0, 5);
  const form = last5.length ? `${last5.filter((g) => g.result === "W").length}-${last5.filter((g) => g.result === "L").length}` : "";
  const restText = (c: { backToBack: boolean; restDays: number } | null | undefined) => (!c ? "-" : c.backToBack ? "B2B" : nfl && c.restDays >= 10 ? "Bye" : `${c.restDays}d`);
  const teamTotal = total != null && spread != null ? total / 2 - spread / 2 : null;
  const SECTIONS: [MatchupScope, string, number][] = [
    ["pos", `Allowed per ${oneOf(posName)}`, 5],
    ["style", `Allowed per ${styleName ? oneOf(styleName.toLowerCase()) : "player of his type"}`, 4],
    ["shots", "At the spots he shoots from", 4],
    ["team", "Allowed to everyone", 3],
    ["them", `${opp.abbr}'s own game`, 2],
  ];

  return (
    <div className="text-xs">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <TeamLogo team={opp} size={18} />
        <span className="min-w-0 flex-1 truncate text-ink">{atHome ? "v" : "@"} {opp.name}</span>
        <span className="shrink-0 text-[10px] text-ink-3"><Num>{shortDate(data.game.startsAt, tz)}</Num></span>
      </div>

      <div className="border-b border-line px-3 py-2">
        <div className="text-[10px] text-ink-3 uppercase">{shortName(data.player.name)} · {market.label}</div>
        <div className="mt-1 grid grid-cols-3 gap-2">
          <Cell k={yes ? "Market" : `${side === "over" ? "Over" : "Under"} ${formatLine(line)}`} v={`${Math.round(chance * 100)}%`} tone={chance >= 0.55 ? "text-pos" : chance <= 0.45 ? "text-neg" : "text-ink"} />
          <Cell k="Fair odds" v={v.price[side] ? v.price[side].toFixed(2) : "-"} />
          <Cell k="Last 10" v={`${side === "over" ? l10.hits : l10.n - l10.hits - l10.pushes}/${l10.n}`} />
          <Cell k="Season avg" v={l10.n ? (v.pool.reduce((a, g) => a + market.value(g.stats), 0) / Math.max(1, v.pool.length)).toFixed(1) : "-"} />
          <Cell k={`v ${opp.abbr}`} v={vsOpp.length ? (vsOpp.reduce((a, b) => a + b, 0) / vsOpp.length).toFixed(1) : "-"} sub={vsOpp.length ? `${vsOpp.length} gm` : "no games"} />
          <Cell k={ui.min.short} v={v.pool.length ? `${Math.round(v.pool.slice(0, 5).reduce((a, g) => a + g.minutes, 0) / Math.min(5, v.pool.length))}${ui.min.unit}` : "-"} sub="last 5" />
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 border-b border-line px-3 py-2">
        {spread != null && total != null ? (
          <>
            <Cell k="Spread" v={`${spread > 0 ? "+" : ""}${formatLine(spread)}`} />
            <Cell k="Total" v={formatLine(total)} />
            <Cell k="Team total" v={teamTotal == null ? "-" : teamTotal.toFixed(1)} />
          </>
        ) : (
          // No betting lines for this game: show what we do know about the two teams.
          <>
            <Cell k={`${opp.abbr} record`} v={ctx.data?.record ?? "-"} sub={form ? `L5 ${form}` : undefined} />
            {nfl
              ? <Cell k={`${opp.abbr} defence`} v={ctx.data ? `#${ctx.data.defRank}` : "-"} sub="pts allowed" />
              : <Cell k={`${opp.abbr} pace`} v={ctx.data ? `#${ctx.data.paceRank}` : "-"} sub={ctx.data ? (ctx.data.paceRank <= n / 3 ? "fast" : ctx.data.paceRank > (2 * n) / 3 ? "slow" : "average") : undefined} tone={ctx.data && ctx.data.paceRank <= n / 3 ? "text-pos" : undefined} />}
            <Cell k={`${data.team.abbr} rest`} v={restText(own.data)} tone={own.data?.backToBack ? "text-neg" : undefined} />
          </>
        )}
        <Cell k={`${opp.abbr} rest`} v={restText(ctx.data)} tone={ctx.data?.backToBack ? "text-pos" : undefined} />
      </div>

      <div className="px-3 py-2">
        <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-ink-3 uppercase">
          <span className="truncate">{opp.abbr} and {market.label.toLowerCase()}</span>
          <span className="shrink-0 normal-case">#1 = toughest</span>
        </div>
        {grade != null && (
          <div className="mb-1.5 rounded-[4px] bg-card-2 px-2 py-1.5">
            <div className="flex items-baseline justify-between">
              <span className="text-[10px] text-ink-3 uppercase">Matchup</span>
              <span className={cn("text-[11px] font-medium", grade >= 0.62 ? "text-pos" : grade <= 0.38 ? "text-neg" : "text-ink-2")}>
                {grade >= 0.75 ? "Very soft" : grade >= 0.62 ? "Soft" : grade <= 0.25 ? "Very tough" : grade <= 0.38 ? "Tough" : "Neutral"}
              </span>
            </div>
            <div className="relative mt-1 h-1.5 rounded-full" style={{ background: "linear-gradient(90deg, var(--neg), var(--card-3) 50%, var(--pos))" }}>
              <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-ink" style={{ left: `${grade * 100}%` }} />
            </div>
            <div className="mt-0.5 text-[9px] text-ink-3">Average spot across {relRows.length} numbers below.</div>
          </div>
        )}
        {!rel.data && !dvp.data ? <div className="h-24 animate-pulse rounded bg-card-2" /> : rel.data?.length ? (
          <>
            {SECTIONS.map(([sc, title, max]) => {
              const list = rel.data!.filter((r) => r.scope === sc).slice(0, max);
              if (!list.length) return null;
              return (
                <div key={sc} className="mt-1 first:mt-0">
                  <div className="px-1 text-[9px] tracking-wide text-ink-3 uppercase">{title}</div>
                  <ul>
                    {list.map((r, i) => {
                      const diff = r.avg ? (r.value - r.avg) / Math.abs(r.avg) : 0;
                      const good = (r.up ?? true) ? diff > 0 : diff < 0;
                      return (
                        <li key={r.key} className={cn("flex items-center gap-2 rounded px-1 py-px", sc === "pos" && i === 0 && "bg-card-2")}>
                          <span className={cn("min-w-0 flex-1 truncate", sc === "pos" && i === 0 ? "text-ink" : "text-ink-2")}>{r.label.replace(" to his position", "").replace(/ against them$/, "").replace(/ allowed (to|per) .*$/, "").replace(/ allowed( |$)/, "$1").replace("Defensive rating (pts per 100)", "Def rating (per 100)").replace(/^Def rebounds/, "Def rebounds").replace("Pts per shot at his spots", "Pts per shot")}</span>
                          <Num className="w-10 text-right text-ink-2">{r.fmt === "pct" ? `${r.value.toFixed(1)}%` : r.value.toFixed(1)}</Num>
                          <Num className={cn("w-9 text-right text-[10px]", Math.abs(diff) < 0.03 ? "text-ink-3" : good ? "text-pos" : "text-neg")}>{r.avg ? `${diff > 0 ? "+" : ""}${Math.round(diff * 100)}%` : ""}</Num>
                          <RankChip rank={r.rank} n={r.n} />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
            {!nfl && ctx.data && (
              <div className="mt-1 flex items-center gap-2 border-t border-line px-1 pt-1">
                <span className="min-w-0 flex-1 truncate text-ink-2">Pace</span>
                <RankChip rank={n + 1 - ctx.data.paceRank} n={n} />
              </div>
            )}
          </>
        ) : (
          <ul>
            {ordered.map((r) => (
              <li key={r.stat} className={cn("flex items-center gap-2 rounded px-1 py-px", focus.has(r.stat) && "bg-card-2")}>
                <span className={cn("min-w-0 flex-1 truncate", focus.has(r.stat) ? "text-ink" : "text-ink-2")}>{label(r.stat)} allowed</span>
                <Num className="w-10 text-right text-ink-2">{r.allowed.toFixed(1)}</Num>
                <RankChip rank={r.rank.szn} n={n} />
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-[10px] leading-snug text-ink-3">This season, next to league average. Green helps the over, red hurts it.</p>
      </div>
    </div>
  );
}

function Cell({ k, v, sub, tone }: { k: string; v: string; sub?: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[10px] text-ink-3">{k}</div>
      <div className={cn("truncate text-sm", tone ?? "text-ink")}><Num>{v}</Num></div>
      {sub && <div className="truncate text-[9px] leading-tight text-ink-3">{sub}</div>}
    </div>
  );
}
