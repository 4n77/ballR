import { Num, leagueTeams } from "@/components/ui";
import { TeamLogo } from "@/components/media";
import { useAdapter, useAsync } from "@/data/hooks";
import { sportUi } from "@/data/sportUi";
import { DVP_FOR } from "@/data/adapters/nfl/markets";
import { cn } from "@/lib/cn";
import { formatLine, shortDate, shortName } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import { summarise } from "@/stats/engine";
import { useView } from "./view";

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
  const rel = useAsync(() => adapter.getMatchupStats?.(opp.id, pos, market.id) ?? Promise.resolve(null), [opp.id, pos, market.id, adapter.sport]);
  const ctx = useAsync(() => adapter.getTeamContext(opp.id, data.game.startsAt), [opp.id, adapter.sport]);
  const odds = useAsync(() => adapter.getGameOdds(data.game.id), [data.game.id, adapter.sport]);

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

      <div className="grid grid-cols-2 gap-2 border-b border-line px-3 py-2">
        <Cell k={`${data.team.abbr} spread`} v={spread == null ? "-" : `${spread > 0 ? "+" : ""}${formatLine(spread)}`} />
        <Cell k="Game total" v={total == null ? "-" : formatLine(total)} />
      </div>

      <div className="px-3 py-2">
        <div className="mb-1 flex items-center justify-between text-[10px] text-ink-3 uppercase">
          <span>{opp.abbr} and {market.label.toLowerCase()}</span>
          <span className="shrink-0 normal-case">#1 toughest</span>
        </div>
        {!rel.data && !dvp.data ? <div className="h-24 animate-pulse rounded bg-card-2" /> : rel.data?.length ? (
          <>
            {(["pos", "team", "them"] as const).map((sc) => {
              const list = rel.data!.filter((r) => r.scope === sc);
              if (!list.length) return null;
              return (
                <div key={sc} className="mt-1 first:mt-0">
                  <div className="px-1 text-[9px] tracking-wide text-ink-3 uppercase">{sc === "pos" ? `Against ${posName}` : sc === "team" ? "Against everyone" : `${opp.abbr}'s own game`}</div>
                  <ul className="space-y-0.5">
                    {list.map((r, i) => (
                      <li key={r.key} className={cn("flex items-center gap-2 rounded px-1 py-0.5", sc === "pos" && i === 0 && "bg-card-2")}>
                        <span className={cn("min-w-0 flex-1 truncate", sc === "pos" && i === 0 ? "text-ink" : "text-ink-2")}>{r.label.replace(" to his position", "").replace(/ against them$/, "")}</span>
                        <Num className="w-11 text-right text-ink-2">{r.fmt === "pct" ? `${r.value.toFixed(1)}%` : r.value.toFixed(1)}</Num>
                        <RankChip rank={r.rank} n={r.n} />
                      </li>
                    ))}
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
          <ul className="space-y-0.5">
            {ordered.map((r) => (
              <li key={r.stat} className={cn("flex items-center gap-2 rounded px-1 py-0.5", focus.has(r.stat) && "bg-card-2")}>
                <span className={cn("min-w-0 flex-1 truncate", focus.has(r.stat) ? "text-ink" : "text-ink-2")}>{label(r.stat)} allowed</span>
                <Num className="w-10 text-right text-ink-2">{r.allowed.toFixed(1)}</Num>
                <RankChip rank={r.rank.szn} n={n} />
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1.5 text-[10px] text-ink-3">Per game this season. Ranks are from the over's side: green helps the over, red hurts it{nfl ? "" : ", so a team that grabs lots of its own rebounds ranks red for a rebounds over"}.</p>
      </div>
    </div>
  );
}

function Cell({ k, v, sub, tone }: { k: string; v: string; sub?: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[10px] text-ink-3">{k}</div>
      <div className={cn("text-sm", tone ?? "text-ink")}><Num>{v}</Num>{sub && <span className="ml-1 text-[9px] text-ink-3">{sub}</span>}</div>
    </div>
  );
}
