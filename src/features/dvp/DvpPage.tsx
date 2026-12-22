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
  const [radarStats, setRadarStats] = useState<string[]>(() => (nfl ? adapter.radarStats : ["pts", "reb", "ast", ...adapter.radarStats]).filter((k, i, a) => a.indexOf(k) === i).slice(0, 6));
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
                    <tr key={r.teamId} onClick={() => setRadarTeam(r.teamId)} className={cn("cursor-pointer border-b border-line hover:bg-card", rt === r.teamId && "bg-card")}>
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
                          <td key={s.key} className="px-1 py-1 text-right">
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
          <p className="px-4 pt-2 text-xs text-ink-3">Pace: estimated possessions per game over the last 20 games, 1st is fastest. Positions come as G, F or C in this data; there is no PG/SG/SF/PF split.</p>

          {radarRow && (
            <section className="mt-8 border-t border-line px-4 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-lg text-ink">
                  <TeamLogo team={slate?.teams[radarRow.teamId]} size={24} /> {slate?.teams[radarRow.teamId]?.abbr} v {label.toLowerCase()}
                </h2>
                <select
                  aria-label="Team"
                  value={radarRow.teamId}
                  onChange={(e) => setRadarTeam(e.target.value)}
                  className="h-8 rounded-[6px] border border-line-2 bg-card px-2 text-xs text-ink outline-none"
                >
                  {(rows.data ?? []).map((r) => <option key={r.teamId} value={r.teamId}>{slate?.teams[r.teamId]?.abbr}</option>)}
                </select>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {adapter.dvpStats.map((s) => {
                  const on = radarStats.includes(s.key);
                  return (
                    <button
                      key={s.key}
                      onClick={() => setRadarStats(on ? (radarStats.length > 3 ? radarStats.filter((k) => k !== s.key) : radarStats) : [...radarStats, s.key])}
                      aria-pressed={on}
                      className={cn("h-7 rounded-[6px] border px-2 text-[11px]", on ? "border-line-2 bg-card-3 text-ink" : "border-line text-ink-3 hover:text-ink-2")}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
              <Radar row={radarRow} stats={radarStats} labels={Object.fromEntries(adapter.dvpStats.map((s) => [s.key, s.label]))} />
              <p className="text-center text-xs text-ink-3">Further out allows more. The ring is the league middle. Pick 3 or more stats.</p>
            </section>
          )}
          <div className="px-4 pt-6 text-sm">
            <Link to="/props" className="text-accent hover:underline">Back to props</Link>
          </div>
        </>
      )}
    </div>
  );
}

function Radar({ row, stats, labels }: { row: DvpTeamRow; stats: string[]; labels: Record<string, string> }) {
  const size = 340, c = size / 2, R = 110;
  const pt = (i: number, r: number) => {
    const a = (Math.PI * 2 * i) / stats.length - Math.PI / 2;
    return [c + Math.cos(a) * r, c + Math.sin(a) * r];
  };
  const val = (k: string) => 0.1 + 0.9 * ((row.stats[k]?.rank ?? 15) - 1) / 29;
  const poly = stats.map((k, i) => pt(i, val(k) * R).join(",")).join(" ");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto my-2 block w-full max-w-[360px]" role="img" aria-label="Defence radar">
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={stats.map((_, i) => pt(i, f * R).join(",")).join(" ")} fill="none" style={{ stroke: "var(--line-2)" }} strokeDasharray={f === 0.5 ? "3 3" : undefined} />
      ))}
      {stats.map((_, i) => <line key={i} x1={c} y1={c} x2={pt(i, R)[0]} y2={pt(i, R)[1]} style={{ stroke: "var(--line)" }} />)}
      <polygon points={poly} style={{ fill: "color-mix(in srgb, var(--accent) 22%, transparent)", stroke: "var(--accent)" }} strokeWidth="1.5" />
      {stats.map((k, i) => {
        const [x, y] = pt(i, R + 20);
        return (
          <text key={k} x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize="10" style={{ fill: "var(--text-2)" }}>
            {labels[k]} {ordinal(row.stats[k]?.rank ?? 0)}
          </text>
        );
      })}
    </svg>
  );
}
