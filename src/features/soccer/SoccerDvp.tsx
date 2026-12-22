import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Empty, Num, Segmented, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ordinal } from "@/lib/format";
import { DVP_STATS, POSITIONS, TEAM_STATS, dvpTable, type Pos } from "@/data/soccer/analysis";
import { leagueLogo } from "@/data/soccer/world";
import { Crest, clubName, useSoccer } from "./common";

type Win = "szn" | "10" | "5";

/** Rank 1 allows the least (toughest): red, through to green at the softest. */
export function heatN(rank: number, n: number) {
  const mid = (n + 1) / 2;
  const t = (rank - mid) / (mid - 1 || 1);
  return { background: `color-mix(in srgb, ${t >= 0 ? "var(--pos)" : "var(--neg)"} ${Math.round(Math.abs(t) * 55)}%, transparent)` };
}

/** What each team allows opposing forwards, midfielders, defenders or keepers, or as a side, per match. */
export function SoccerDvp() {
  const { data: w, loading, error } = useSoccer();
  const [league, setLeague] = useState(1);
  const [pos, setPos] = useState<Pos | "T">("F");
  const [win, setWin] = useState<Win>("szn");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: "shots", dir: -1 });
  const [onlyNext, setOnlyNext] = useState(false);
  const stats = pos === "T" ? TEAM_STATS.map((s) => ({ key: s.key, label: s.label })) : DVP_STATS.filter((s) => (pos === "G" ? ["goals", "xg", "shots", "sot", "saves"].includes(s.key) : !s.pos));
  const rows = useMemo(() => (w ? dvpTable(w, league, pos, win === "szn" ? null : Number(win)) : []), [w, league, pos, win]);
  const playing = useMemo(() => new Set(w?.fixtures.filter((f) => f.l === league).flatMap((f) => [f.h, f.a]) ?? []), [w, league]);
  const sortKey = stats.some((s) => s.key === sort.key) || sort.key === "team" ? sort.key : stats[0].key;
  const sorted = useMemo(() => {
    const list = rows.filter((r) => !onlyNext || playing.has(r.team));
    if (sortKey === "team") return list.slice().sort((a, b) => (w?.teams.get(a.team)?.name ?? "").localeCompare(w?.teams.get(b.team)?.name ?? "") * -sort.dir);
    return list.slice().sort((a, b) => ((a.stats[sortKey]?.allowed ?? 0) - (b.stats[sortKey]?.allowed ?? 0)) * sort.dir);
  }, [rows, sortKey, sort.dir, onlyNext, playing, w]);

  if (error) return <Empty title="Couldn't load soccer" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-4"><Skeleton className="h-10" /><Skeleton className="h-96" /></div>;
  const n = rows.length;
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
          {pos === "T"
            ? "What each team gives up as a side per match: goals, xG, shots, shots on target, corners, the opponent's yellow cards, fouls and penalties."
            : `What each team allows opposing ${posLabel.plural} per match, added up across every one who played, from this season's box scores.`}{" "}
          Rank 1 allows the least. Green is soft, red is tough. Tap a column to sort.
        </p>
      </header>

      <div className="space-y-2.5 px-4 pb-4">
        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
          {w.leagues.filter((l) => (l.full ?? 1) === 1).map((l) => (
            <button key={l.id} onClick={() => setLeague(l.id)}
              className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border pr-3 pl-1.5 text-xs", league === l.id ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2 hover:text-ink")}>
              <img src={leagueLogo(l.id)} alt="" className="h-5 w-5 rounded-full bg-white object-contain p-0.5" /> {l.name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented size="sm" value={pos} onChange={setPos} options={POSITIONS.map((p) => ({ value: p.key, label: p.key === "T" ? "Team" : p.label }))} />
          <Segmented size="sm" value={win} onChange={setWin} options={[{ value: "szn", label: "Season" }, { value: "10", label: "L10" }, { value: "5", label: "L5" }]} />
          <button onClick={() => setOnlyNext(!onlyNext)} aria-pressed={onlyNext}
            className={cn("h-8 rounded-[6px] border px-2.5 text-xs", onlyNext ? "border-accent text-accent" : "border-line-2 text-ink-2 hover:text-ink")}>
            Playing this week
          </button>
        </div>
      </div>

      {!n ? <Empty title="Not enough games yet" body="Teams need three matches in this competition to be ranked." /> : (
        <>
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line text-[11px] text-ink-3">
                  <th className="sticky left-0 z-10 bg-bg py-2.5 pr-2 pl-4 text-left font-normal">
                    <button onClick={() => setSort({ key: "team", dir: sortKey === "team" ? (-sort.dir as 1 | -1) : -1 })} className={sortKey === "team" ? "text-ink" : ""}>TEAM</button>
                  </th>
                  <th className="px-1.5 text-right font-normal">GP</th>
                  {stats.map((s) => head(s.key, s.label))}
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.team} className="border-b border-line hover:bg-card">
                    <td className="sticky left-0 z-10 bg-bg py-1.5 pr-2 pl-4">
                      <span className="flex items-center gap-2">
                        <Crest w={w} id={r.team} size={20} />
                        <span className="max-w-[120px] truncate text-sm text-ink sm:max-w-none">{clubName(w.teams.get(r.team)?.name ?? "")}</span>
                        {playing.has(r.team) && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" title="Plays this week" />}
                      </span>
                    </td>
                    <td className="px-1.5 text-right text-ink-3"><Num>{String(r.games)}</Num></td>
                    {stats.map((s) => {
                      const c = r.stats[s.key];
                      return (
                        <td key={s.key} className="px-1 py-1 text-right">
                          <span className="block rounded-[4px] px-1.5 py-1 text-ink" style={c ? heatN(c.rank, n) : undefined} title={c ? `${ordinal(c.rank)} of ${n}` : ""}>
                            <Num>{c ? c.allowed.toFixed(c.allowed < 10 ? 2 : 1) : "-"}</Num>
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-4 pt-2 pb-6 text-xs text-ink-3">
            {pos === "T"
              ? "GA goals against, xGA expected goals against, SH and SOT shots and shots on target faced, CRN corners conceded, YC yellow cards the opponents got, FLS fouls the opponents committed, PEN penalties conceded."
              : "G goals, A assists, xG expected goals, SH shots, SOT shots on target, FLD times fouled, FLS fouls committed, TKL tackles, YC yellow cards, SV saves, all by the opposing players in that position."}
            {" "}Positions are as the data lists them: goalkeeper, defender, midfielder or forward.
          </p>
        </>
      )}
    </div>
  );
}
