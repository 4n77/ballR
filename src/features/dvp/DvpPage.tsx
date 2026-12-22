import { leagueTeams, r30 } from "@/components/ui";
import { Fragment, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Empty, Num, Segmented, Skeleton } from "@/components/ui";
import { TeamLogo } from "@/components/media";
import { sportUi } from "@/data/sportUi";
import { DVP_FOR } from "@/data/adapters/nfl/markets";
import { useAdapter, useAsync, useSlate } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { ordinal } from "@/lib/format";
import type { DvpGroupBy, DvpTeamRow } from "@/data/types";
import { DvpWeb } from "./DvpWeb";
import { NflDvpFields } from "@/features/player/sections/NflZones";
import { ShotsAllowedPanel } from "@/features/player/sections/Shooting";
import { DvpGamesSheet } from "./DvpGamesSheet";
import { LONG } from "@/features/player/sections/Defense";

type Window = "szn" | "l10" | "l5";

/** Rank 1 allows the least (toughest), 30 the most (softest): red to green. */
export function heat(raw: number) {
  const rank = r30(raw);
  const t = (rank - 15.5) / 14.5; // -1 tough to +1 soft
  const tone = t >= 0 ? "var(--pos)" : "var(--neg)";
  return { background: `color-mix(in srgb, ${tone} ${Math.round(Math.abs(t) * 55)}%, transparent)` };
}

/** Defence vs position for every team, by position or play style. */
export function DvpPage() {
  const adapter = useAdapter();
  const { data: slate } = useSlate();
  const [by, setBy] = useState<DvpGroupBy>("pos");
  const groups = adapter.dvpGroups[by];
  const [group, setGroup] = useState(groups[0].key);
  const g = groups.some((x) => x.key === group) ? group : groups[0].key;
  const [win, setWin] = useState<Window>("szn");
  const nfl = adapter.sport === "nfl";
  const ui = sportUi(adapter.sport);
  const cols = nfl ? adapter.dvpStats.filter((s) => DVP_FOR[g]?.includes(s.key)) : adapter.dvpStats;
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: adapter.dvpStats[0].key === "fpts" ? "fpts" : "pts", dir: -1 });
  const rows = useAsync(() => adapter.getDvpTable(by, g, win), [by, g, win, adapter.sport]);
  const tonight = useMemo(() => new Set(slate?.games.flatMap((x) => [x.homeId, x.awayId]) ?? []), [slate]);
  const [onlyTonight, setOnlyTonight] = useState(false);

  const sorted = useMemo(() => {
    const list = (rows.data ?? []).filter((r) => !onlyTonight || tonight.has(r.teamId));
    const val = (r: DvpTeamRow) => (sort.key === "pace" ? r.pace : sort.key === "team" ? 0 : r.stats[sort.key]?.allowed ?? 0);
    if (sort.key === "team") return list.slice().sort((a, b) => (slate?.teams[a.teamId]?.abbr ?? "").localeCompare(slate?.teams[b.teamId]?.abbr ?? "") * -sort.dir);
    return list.slice().sort((a, b) => (val(a) - val(b)) * sort.dir);
  }, [rows.data, sort, onlyTonight, tonight, slate]);

  const [radarTeam, setRadarTeam] = useState<string | null>(null);
  // The games behind a row, in a popup: which team, and the column tapped.
  const [sheet, setSheet] = useState<{ team: string; focus: string | null } | null>(null);
  const sheetGames = useAsync(() => (sheet && adapter.getDvpGames ? adapter.getDvpGames(by, g, sheet.team, win) : Promise.resolve(null)), [sheet?.team, by, g, win, adapter.sport]);
  const openSheet = (team: string, focus: string | null) => { setRadarTeam(team); setSheet({ team, focus }); };
  const rt = radarTeam && rows.data?.some((r) => r.teamId === radarTeam) ? radarTeam : sorted[0]?.teamId;
  const radarRow = rows.data?.find((r) => r.teamId === rt);
  const label = groups.find((x) => x.key === g)?.label ?? g;

  const head = (key: string, text: string, left?: boolean) => (
    <th className={cn("px-2 py-2.5 font-normal whitespace-nowrap", left ? "text-left" : "text-right")}>
      <button
        onClick={() => setSort({ key, dir: sort.key === key ? (-sort.dir as 1 | -1) : -1 })}
        className={cn("inline-flex items-center gap-0.5", sort.key === key ? "text-ink" : "hover:text-ink-2")}
      >
        {text}
        {sort.key === key && (sort.dir === -1 ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}
      </button>
    </th>
  );

  return (
    <div>
      <header className="px-4 pt-6 pb-3">
        <h1 className="text-3xl text-ink">Defence vs position</h1>
        <p className="mt-1.5 max-w-xl text-sm text-ink-3">
          What each team allows per game to opposing {label.toLowerCase()}, from every box score this season.{nfl ? " PA/G is points allowed a game." : ""} Rank 1 allows the least. Green is soft, red is tough. Tap a column to sort.
        </p>
      </header>

      <div className="space-y-2.5 px-4 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented size="sm" value={by} onChange={(v: DvpGroupBy) => { setBy(v); setGroup(adapter.dvpGroups[v][0].key); }} options={[{ value: "pos", label: "Position" }, { value: "style", label: nfl ? "Role" : "Play style" }]} />
          <Segmented size="sm" value={win} onChange={setWin} options={[{ value: "szn", label: "Season" }, { value: "l10", label: "L10" }, { value: "l5", label: "L5" }]} />
          <button
            onClick={() => setOnlyTonight(!onlyTonight)}
            aria-pressed={onlyTonight}
            className={cn("h-8 rounded-[6px] border px-2.5 text-xs", onlyTonight ? "border-accent text-accent" : "border-line-2 text-ink-2 hover:text-ink")}
          >
            Playing next
          </button>
        </div>
        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
          {groups.map((x) => (
            <button
              key={x.key}
              onClick={() => setGroup(x.key)}
              className={cn("h-8 shrink-0 rounded-[6px] border px-2.5 text-xs", g === x.key ? "border-accent text-accent" : "border-line-2 text-ink-2 hover:text-ink")}
            >
              {x.label}
            </button>
          ))}
        </div>
        {by === "style" && nfl && (
          <p className="text-xs text-ink-3">Roles come from this season's usage within each team: the lead back by carries, the WR1 by targets, the lead tight end by snaps. Fantasy points are PPR.</p>
        )}
        {by === "style" && !nfl && (
          <p className="text-xs text-ink-3">Play styles come from this season's averages: high-usage guards use 24%+ of possessions; stretch bigs are forwards or centres with 6+ rebounds who take 3+ threes.</p>
        )}
      </div>

      {rows.loading ? <Skeleton className="mx-4 h-96" /> : rows.error ? <Empty title="Could not load the data" body={rows.error.message} /> : (
        <>
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line text-[11px] text-ink-3">
                  <th className="sticky left-0 z-10 bg-bg py-2.5 pr-2 pl-4 text-left font-normal">
                    <button onClick={() => setSort({ key: "team", dir: sort.key === "team" ? (-sort.dir as 1 | -1) : -1 })} className={sort.key === "team" ? "text-ink" : ""}>TEAM</button>
                  </th>
                  <th className="px-2 text-right font-normal">GP</th>
                  {head("pace", ui.dvpPace.head)}
                  {cols.map((s) => <Fragment key={s.key}>{head(s.key, s.label)}</Fragment>)}
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => {
                  const t = slate?.teams[r.teamId];
                  return (
                    <tr key={r.teamId} onClick={() => openSheet(r.teamId, null)} className={cn("cursor-pointer border-b border-line hover:bg-card", rt === r.teamId && "bg-card")}>
                      <td className="sticky left-0 z-10 bg-bg py-2 pr-2 pl-4">
                        <span className="flex items-center gap-2">
                          <TeamLogo team={t} size={20} />
                          <span className="text-sm text-ink">{t?.abbr}</span>
                          {tonight.has(r.teamId) && <span className="h-1.5 w-1.5 rounded-full bg-accent" title="Plays next" />}
                        </span>
                      </td>
                      <td className="px-2 text-right text-ink-3"><Num>{String(r.games)}</Num></td>
                      <td className="px-2 text-right whitespace-nowrap text-ink-2"><Num>{r.pace.toFixed(1)}</Num> <span className="text-[10px] text-ink-3">{ordinal(r.paceRank)}</span></td>
                      {cols.map((s) => {
                        const c = r.stats[s.key];
                        return (
                          <td key={s.key} className="px-1 py-1 text-right" onClick={(e) => { e.stopPropagation(); openSheet(r.teamId, s.key); }}>
                            <span className="block rounded-[4px] px-1.5 py-1 text-ink" style={heat(c.rank)} title={`${ordinal(c.rank)} of ${leagueTeams}`}>
                              <Num>{c.allowed.toFixed(1)}</Num>
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="px-4 pt-2 text-xs text-ink-3">{nfl ? "PA/G: points the defence allows a game, 1st allows the most." : "Pace: estimated possessions per game over the last 20 games, 1st is fastest. Positions come as G, F or C in this data; there is no PG/SG/SF/PF split."} Tap a row or number for the games behind it.</p>

          {radarRow && (
            <DvpWeb
              title={<><TeamLogo team={slate?.teams[radarRow.teamId]} size={24} /> {slate?.teams[radarRow.teamId]?.abbr} v {label.toLowerCase()}</>}
              rows={(rows.data ?? []).map((r) => ({ team: r.teamId, stats: r.stats }))}
              team={radarRow.teamId} onTeam={setRadarTeam}
              teams={(rows.data ?? []).map((r) => ({ id: r.teamId, label: slate?.teams[r.teamId]?.abbr ?? r.teamId })).sort((a, b) => a.label.localeCompare(b.label))}
              stats={cols.map((s) => ({ key: s.key, label: s.label, long: LONG[s.key] }))}
              defaults={cols.slice(0, 6).map((s) => s.key)}
            />
          )}
          {/* The chart for the team on the web: shots allowed by zone, or for the NFL the target and run maps. */}
          {radarRow && (() => {
            // Same team list as the web, so the chart can switch teams on its own.
            const picker = (
              <select aria-label="Team" value={radarRow.teamId} onChange={(e) => setRadarTeam(e.target.value)}
                className="h-8 shrink-0 rounded-[6px] border border-line-2 bg-card px-2 text-xs text-ink outline-none">
                {(rows.data ?? []).map((r) => ({ id: r.teamId, label: slate?.teams[r.teamId]?.abbr ?? r.teamId })).sort((a, b) => a.label.localeCompare(b.label))
                  .map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            );
            return (
            <div className="px-4 pt-3">
              {nfl ? (
                <NflDvpFields teamId={radarRow.teamId} abbr={slate?.teams[radarRow.teamId]?.abbr ?? ""} group={g.slice(0, 2).toUpperCase()}
                  posName={adapter.positionNames[g.slice(0, 2).toUpperCase()] ?? label.toLowerCase()} last={win === "szn" ? null : win === "l10" ? 10 : 5} picker={picker} />
              ) : by === "pos" && (
                <ShotsAllowedPanel teamId={radarRow.teamId} teamAbbr={slate?.teams[radarRow.teamId]?.abbr ?? ""} pos={g} picker={picker} />
              )}
            </div>
            );
          })()}
          {sheet && (() => {
            const row = rows.data?.find((r) => r.teamId === sheet.team);
            const t = slate?.teams[sheet.team];
            return (
              <DvpGamesSheet
                open onClose={() => setSheet(null)}
                title={<span className="flex items-center gap-2"><TeamLogo team={t} size={22} /> {t?.abbr} v {label.toLowerCase()}</span>}
                subtitle={`Every game behind the averages, ${win === "szn" ? "this season" : `last ${win === "l10" ? 10 : 5}`}: the group's total, then each player.`}
                cols={cols.map((c) => ({ key: c.key, label: c.label }))} focus={sheet.focus}
                avg={Object.fromEntries(cols.map((c) => [c.key, row?.stats[c.key]?.allowed]))}
                loading={sheetGames.loading}
                games={sheetGames.data?.map((x) => {
                  const o = slate?.teams[x.oppId];
                  return {
                    key: x.gameId, date: new Date(x.date).toLocaleDateString("en-AU", { day: "numeric", month: "short" }),
                    opp: <><span className="text-ink-3">{x.home ? "v" : "@"}</span><TeamLogo team={o} size={16} /><span>{o?.abbr}</span></>, score: x.score,
                    total: x.total, players: x.players.map((p) => ({ id: p.id, name: p.name, href: `/${adapter.sport}/player/${p.slug ?? p.id}`, stats: p.stats })),
                  };
                }) ?? null}
              />
            );
          })()}
          <div className="px-4 pt-6 text-sm">
            <Link to="/props" className="text-accent hover:underline">Back to props</Link>
          </div>
        </>
      )}
    </div>
  );
}
