import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Empty, Num, Segmented, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ordinal } from "@/lib/format";
import { DVP_STATS, POSITIONS, dvpGames, dvpTable, type PosKey } from "@/data/nhl/analysis";
import { DvpGamesSheet } from "@/features/dvp/DvpGamesSheet";
import { heatN } from "@/features/soccer/SoccerDvp";
import { Crest, nick, useNhl } from "./common";
import { DvpWeb } from "@/features/dvp/DvpWeb";
import { Rink } from "./match/Rink";

type Win = "szn" | "10" | "5";
const NHL_LONG: Record<string, string> = { goals: "Goals", assists: "Assists", points: "Points", sog: "Shots on goal", hits: "Hits", blocks: "Blocked shots", ppp: "PP points", fow: "Faceoffs won", ppg: "PP goals", pim: "Penalty mins", saves: "Saves", ga: "Goals against", so: "Shutouts" };
const SHORT: Record<string, string> = { goals: "G", assists: "A", points: "P", sog: "SOG", hits: "HIT", blocks: "BLK", ppp: "PPP", fow: "FOW", ppg: "PPG", pim: "PIM", saves: "SV", ga: "GA", so: "SO" };

/** What each team allows opposing centres, wingers, defence and goalies, or as a team, per game. */
export function NhlDvp() {
  const { data: w, loading, error } = useNhl();
  const [pos, setPos] = useState<PosKey>("C");
  const [win, setWin] = useState<Win>("szn");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: "points", dir: -1 });
  const [onlyNext, setOnlyNext] = useState(false);
  const [webTeam, setWebTeam] = useState<number | null>(null);
  const [sheet, setSheet] = useState<{ team: number; focus: string | null } | null>(null);
  const sheetGames = useMemo(() => (w && sheet ? dvpGames(w, pos, sheet.team, win === "szn" ? null : Number(win)) : null), [w, sheet, pos, win]);
  const openSheet = (team: number, focus: string | null) => { setWebTeam(team); setSheet({ team, focus }); };
  const stats = DVP_STATS.filter((s) => s.pos.includes(pos));
  const rows = useMemo(() => (w ? dvpTable(w, pos, win === "szn" ? null : Number(win)) : []), [w, pos, win]);
  // Teams with a game in the next two days, and who they play.
  const playing = useMemo(() => {
    const m = new Map<number, { opp: number; fid: number }>();
    for (const f of w?.fixtures ?? []) {
      if (f.t > Date.now() / 1000 + 2 * 86400) continue;
      if (!m.has(f.h)) m.set(f.h, { opp: f.a, fid: f.id });
      if (!m.has(f.a)) m.set(f.a, { opp: f.h, fid: f.id });
    }
    return m;
  }, [w]);
  const sortKey = stats.some((s) => s.key === sort.key) || sort.key === "team" ? sort.key : stats[0].key;
  const sorted = useMemo(() => {
    const list = rows.filter((r) => !onlyNext || playing.has(r.team));
    if (sortKey === "team") return list.slice().sort((a, b) => (w?.teams.get(a.team)?.common ?? "").localeCompare(w?.teams.get(b.team)?.common ?? "") * -sort.dir);
    return list.slice().sort((a, b) => ((a.stats[sortKey]?.allowed ?? 0) - (b.stats[sortKey]?.allowed ?? 0)) * sort.dir);
  }, [rows, sortKey, sort.dir, onlyNext, playing, w]);

  if (error) return <Empty title="Couldn't load the NHL" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-4"><Skeleton className="h-10" /><Skeleton className="h-96" /></div>;
  const n = rows.length;
  const wt = webTeam != null && rows.some((r) => r.team === webTeam) ? webTeam : sorted[0]?.team;
  const posLabel = POSITIONS.find((p) => p.key === pos)!;
  const head = (key: string, text: string) => (
    <th key={key} className="px-1.5 py-2.5 text-right font-normal whitespace-nowrap">
      <button onClick={() => setSort({ key, dir: sortKey === key ? (-sort.dir as 1 | -1) : -1 })} className={cn("inline-flex items-center gap-0.5", sortKey === key ? "text-ink" : "hover:text-ink-2")}>
        {text}{sortKey === key && (sort.dir === -1 ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}
      </button>
    </th>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <header className="px-4 pt-6 pb-3">
        <h1 className="text-3xl text-ink">Defence vs position</h1>
        <p className="mt-1.5 max-w-2xl text-sm text-ink-3">
          {pos === "T" ? "What each team gives up as a team per game: goals, shots on goal, hits and blocks by the opponent, power-play goals and the opponent's penalty minutes."
            : pos === "G" ? "What opposing goalies do against each team per game: saves made, goals let in and how often they get a shutout."
            : `What each team allows opposing ${posLabel.plural} per game, added up across every one who dressed.`}{" "}
          Rank 1 allows the least. Green is easier to score on, red is tougher. Tap a column to sort.
        </p>
      </header>
      <div className="flex flex-wrap items-center gap-2 px-4 pb-4">
        <Segmented size="sm" value={pos} onChange={setPos} options={POSITIONS.map((p) => ({ value: p.key, label: p.label }))} />
        <Segmented size="sm" value={win} onChange={setWin} options={[{ value: "szn", label: "Season" }, { value: "10", label: "L10" }, { value: "5", label: "L5" }]} />
        <button onClick={() => setOnlyNext(!onlyNext)} aria-pressed={onlyNext} className={cn("h-8 rounded-[6px] border px-2.5 text-xs", onlyNext ? "border-accent text-accent" : "border-line-2 text-ink-2 hover:text-ink")}>Playing soon</button>
      </div>
      {!n ? <Empty title="Not enough games yet" /> : (
        <>
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line text-[11px] text-ink-3">
                  <th className="sticky left-0 z-10 bg-bg py-2.5 pr-2 pl-4 text-left font-normal">
                    <button onClick={() => setSort({ key: "team", dir: sortKey === "team" ? (-sort.dir as 1 | -1) : -1 })} className={sortKey === "team" ? "text-ink" : ""}>TEAM</button>
                  </th>
                  <th className="px-1.5 text-left font-normal">Next</th>
                  <th className="px-1.5 text-right font-normal">GP</th>
                  {stats.map((s) => head(s.key, SHORT[s.key]))}
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => {
                  const nx = playing.get(r.team);
                  return (
                    <tr key={r.team} onClick={() => openSheet(r.team, null)} className={cn("cursor-pointer border-b border-line hover:bg-card", wt === r.team && "bg-card")}>
                      <td className="sticky left-0 z-10 bg-bg py-1.5 pr-2 pl-4">
                        <span className="flex items-center gap-2"><Crest w={w} id={r.team} size={22} /><span className="max-w-[110px] truncate text-sm text-ink sm:max-w-none">{nick(w, r.team)}</span></span>
                      </td>
                      <td className="px-1.5">{nx ? <Link to={`/nhl/match/${nx.fid}`} className="inline-flex items-center gap-1 text-ink-3 hover:text-ink"><Crest w={w} id={nx.opp} size={16} />{w.teams.get(nx.opp)?.abbr}</Link> : <span className="text-ink-3">-</span>}</td>
                      <td className="px-1.5 text-right text-ink-3"><Num>{String(r.games)}</Num></td>
                      {stats.map((s) => {
                        const c = r.stats[s.key];
                        return (
                          <td key={s.key} className="px-1 py-1 text-right" onClick={(e) => { e.stopPropagation(); openSheet(r.team, s.key); }}>
                            <span className="block rounded-[4px] px-1.5 py-1 text-ink" style={c ? heatN(c.rank, n) : undefined} title={c ? `${ordinal(c.rank)} of ${n}` : ""}>
                              <Num>{c ? c.allowed.toFixed(c.allowed < 10 ? 2 : 1) : "-"}</Num>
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
          <p className="px-4 pt-2 pb-6 text-xs text-ink-3">
            G goals, A assists, P points, SOG shots on goal, HIT hits, BLK blocked shots, PPP power-play points, FOW faceoffs won, PPG power-play goals, PIM penalty minutes, SV saves, GA goals against, SO shutouts, all by the opponents. Wingers are left and right wings together. Regular season only. Tap a row or number for the games behind it.
          </p>
          {sheet && (
            <DvpGamesSheet
              open onClose={() => setSheet(null)}
              title={<span className="flex items-center gap-2"><Crest w={w} id={sheet.team} size={22} /> {nick(w, sheet.team)} v {pos === "T" ? "opponents" : posLabel.plural}</span>}
              subtitle={`Every game behind the averages, ${win === "szn" ? "this season" : `last ${win}`}: the total, then each player.`}
              cols={stats.map((s) => ({ key: s.key, label: SHORT[s.key] ?? s.key }))} focus={sheet.focus}
              avg={Object.fromEntries(stats.map((s) => [s.key, rows.find((r) => r.team === sheet.team)?.stats[s.key]?.allowed]))}
              games={(sheetGames ?? []).map((x) => ({
                key: String(x.id), date: new Date(x.t * 1000).toLocaleDateString("en-AU", { day: "numeric", month: "short" }),
                opp: <><span className="text-ink-3">{x.home ? "v" : "@"}</span><Crest w={w} id={x.opp} size={16} /><span>{w.teams.get(x.opp)?.abbr}</span></>, score: x.score,
                total: x.total, players: x.players.map((p) => ({ id: String(p.id), name: p.name, href: `/nhl/player/${p.id}`, stats: p.stats })),
              }))}
            />
          )}
          {wt != null && (
            <DvpWeb
              title={<><Crest w={w} id={wt} size={24} /> {nick(w, wt)} v {pos === "T" ? "opponents" : posLabel.plural}</>}
              rows={rows.map((r) => ({ team: String(r.team), stats: r.stats }))}
              team={String(wt)} onTeam={(id) => setWebTeam(Number(id))}
              teams={rows.map((r) => ({ id: String(r.team), label: nick(w, r.team) })).sort((a, b) => a.label.localeCompare(b.label))}
              stats={stats.map((s) => ({ key: s.key, label: SHORT[s.key] ?? s.key, long: NHL_LONG[s.key] }))}
              defaults={stats.slice(0, 6).map((s) => s.key)}
            />
          )}
          {/* The rink for the team on the web: where it lets this position shoot from. */}
          {wt != null && <div className="mt-3"><Rink w={w} dvp={{ team: wt, pos, plural: pos === "T" || pos === "G" ? "opponents" : posLabel.plural, teams: rows.map((r) => ({ id: r.team, label: nick(w, r.team) })).sort((a, b) => a.label.localeCompare(b.label)), onTeam: setWebTeam }} /></div>}
        </>
      )}
    </div>
  );
}
