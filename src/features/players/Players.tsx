import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, Search as SearchIcon, X } from "lucide-react";
import { Empty, Num, PANEL, Segmented, Skeleton } from "@/components/ui";
import { useAsync } from "@/data/hooks";
import { soccerWorld } from "@/data/soccer/world";
import { useSettings } from "@/store/settings";
import { cn } from "@/lib/cn";
import { COLS, isBasket, loadIndex, matches, type Entry, type IndexSport } from "./playerIndex";

const BASKET_GROUPS = [{ value: "all", label: "All" }, { value: "G", label: "G" }, { value: "F", label: "F" }, { value: "C", label: "C" }];
const GROUPS: Record<IndexSport, { value: string; label: string }[]> = {
  nba: BASKET_GROUPS, euroleague: BASKET_GROUPS, wnba: BASKET_GROUPS,
  nfl: [{ value: "all", label: "All" }, { value: "QB", label: "QB" }, { value: "RB", label: "RB" }, { value: "WR", label: "WR" }, { value: "TE", label: "TE" }],
  nhl: [{ value: "all", label: "Skaters" }, { value: "C", label: "C" }, { value: "W", label: "W" }, { value: "D", label: "D" }, { value: "G", label: "Goalies" }],
  soccer: [{ value: "all", label: "All" }, { value: "G", label: "GK" }, { value: "D", label: "DEF" }, { value: "M", label: "MID" }, { value: "F", label: "FWD" }],
};
const DEFAULT_SORT: Record<string, string> = { nba: "pts", nfl: "fpts", nflQB: "pyd", nhl: "points", nhlG: "starts", soccer: "goals" };
const PAGE = 60;

/** Every player in the current sport: search, team, position and competition filters, sortable stat columns. */
export function Players() {
  const sport = useSettings((s) => s.sport) as IndexSport;
  if (!GROUPS[sport]) return <Empty title="No players list for this sport" body="Use the search at the top to find players in other sports." />;
  return <PlayersList key={sport} sport={sport} />;
}

function PlayersList({ sport }: { sport: IndexSport }) {
  const { data, error } = useAsync(() => loadIndex(sport), [sport]);
  const leagues = useAsync(() => (sport === "soccer" ? soccerWorld().then((w) => w.leagues) : Promise.resolve([])), [sport]).data ?? [];
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("all");
  const [team, setTeam] = useState("");
  const [league, setLeague] = useState(0);
  const [sort, setSort] = useState<{ key: string; asc: boolean } | null>(null);
  const [minGp, setMinGp] = useState(true);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => { setGroup("all"); setTeam(""); setLeague(0); setSort(null); setShown(PAGE); }, [sport]);
  useEffect(() => setShown(PAGE), [q, group, team, league, sort, minGp]);

  const colSet = sport === "nhl" && group === "G" ? "nhlG" : sport === "nfl" && group === "QB" ? "nflQB" : isBasket(sport) ? "nba" : sport;
  const cols = COLS[colSet];
  const sk = sort?.key ?? DEFAULT_SORT[colSet];

  const teams = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of data ?? []) if (e.teamName && (!league || e.leagues?.includes(league))) m.set(e.team, e.teamName);
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data, league]);

  const rows = useMemo(() => {
    if (!data) return [];
    const maxGp = Math.max(1, ...data.map((e) => e.gp));
    let r = data.filter((e) =>
      (group === "all" ? !(sport === "nhl" && e.group === "G") : e.group === group) &&
      (!team || e.team === team) && (!league || e.leagues?.includes(league)) && (!q.trim() || matches(e, q)));
    // Hide one-game cameos unless searching or the list is short.
    if (minGp && !q.trim() && !team) r = r.filter((e) => e.gp >= Math.min(5, Math.ceil(maxGp * 0.2)));
    const dir = sort?.asc ? 1 : -1;
    return r.sort((a, b) => dir * ((a.stats[sk] ?? 0) - (b.stats[sk] ?? 0)) || a.name.localeCompare(b.name));
  }, [data, group, team, league, q, sk, sort, minGp, sport]);

  return (
    <div className="space-y-3 px-4 pt-5">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-2xl text-ink">Players</h1>
        <span className="text-xs text-ink-3">{data ? <><Num>{String(rows.length)}</Num> of <Num>{String(data.length)}</Num></> : null}{isBasket(sport) ? " · per game" : sport === "nfl" ? " · per game, TDs and INTs for the season" : sport === "nhl" ? " · season totals" : " · season totals"}</span>
      </div>

      <label className="flex h-11 items-center gap-2.5 rounded-lg border border-line bg-card px-3.5 focus-within:border-line-2">
        <SearchIcon size={16} className="text-ink-3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or team" className="h-full flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3" />
        {q && <button onClick={() => setQ("")} aria-label="Clear search" className="text-ink-3 hover:text-ink"><X size={15} /></button>}
      </label>

      {sport === "soccer" && leagues.length > 0 && (
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]">
          {[{ id: 0, name: "All competitions" }, ...leagues].map((l) => (
            <button key={l.id} onClick={() => { setLeague(l.id); setTeam(""); }}
              className={cn("h-8 shrink-0 rounded-md border px-2.5 text-xs", league === l.id ? "border-ink-3 bg-card-2 text-ink" : "border-line bg-card text-ink-2 hover:text-ink")}>
              {l.name}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Segmented size="sm" value={group} onChange={(v) => { setGroup(v); setSort(null); }} options={GROUPS[sport]} />
        <select value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Team"
          className="h-8 max-w-[180px] rounded-md border border-line bg-card px-2 text-xs text-ink-2 outline-none hover:text-ink">
          <option value="">All teams</option>
          {teams.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </select>
        <button onClick={() => setMinGp((v) => !v)} className={cn("h-8 rounded-md border px-2.5 text-xs", minGp ? "border-ink-3 bg-card-2 text-ink" : "border-line bg-card text-ink-3")}>
          Regulars only
        </button>
      </div>

      {error ? <Empty title="Couldn't load players" body={String((error as Error).message ?? error)} /> : !data ? <Skeleton className="h-96" /> : rows.length === 0 ? (
        <Empty title={q ? `No players match "${q}"` : "No players"} body="Try another spelling, team or position." />
      ) : (
        <section className={cn(PANEL, "overflow-hidden")}>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-line text-[10px] text-ink-3">
                <th className="py-2 pl-3 text-left font-normal">Player</th>
                {cols.map((c) => (
                  <th key={c.key} className={cn("px-1 py-2 text-right font-normal last:pr-3", c.wide && "hidden sm:table-cell")}>
                    <button onClick={() => setSort({ key: c.key, asc: sk === c.key ? !(sort?.asc ?? false) : false })}
                      className={cn("inline-flex items-center gap-0.5 uppercase hover:text-ink", sk === c.key && "text-accent")}>
                      {c.label}{sk === c.key && <ArrowDown size={10} className={cn(sort?.asc && "rotate-180")} />}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, shown).map((e, i) => <Row key={e.id} e={e} i={i} cols={cols} sk={sk} />)}
            </tbody>
          </table>
          {rows.length > shown && (
            <button onClick={() => setShown((n) => n + PAGE)} className="w-full border-t border-line py-2.5 text-xs text-ink-2 hover:bg-card-2 hover:text-ink">
              Show more ({rows.length - shown} left)
            </button>
          )}
        </section>
      )}
    </div>
  );
}

function Row({ e, i, cols, sk }: { e: Entry; i: number; cols: typeof COLS[string]; sk: string }) {
  return (
    <tr className="border-b border-line last:border-b-0 hover:bg-card-2">
      <td className="max-w-0 py-2 pl-3">
        <Link to={e.href} className="flex min-w-0 items-center gap-2.5">
          <span className="w-5 shrink-0 text-right text-[10px] text-ink-3"><Num>{String(i + 1)}</Num></span>
          {e.face(30)}
          <span className="min-w-0">
            <span className="block truncate text-sm text-ink">{e.name}</span>
            <span className="block truncate text-[10px] text-ink-3">
              {e.pos} · {e.teamName}
              {e.inj && <span className="text-neg"> · {e.inj}</span>}
              {e.note && <span> · {e.note}</span>}
            </span>
          </span>
        </Link>
      </td>
      {cols.map((c) => {
        const v = e.stats[c.key] ?? 0;
        return (
          <td key={c.key} className={cn("w-11 px-1 text-right last:pr-3", c.wide && "hidden sm:table-cell", sk === c.key ? "text-ink" : "text-ink-2")}>
            <Num>{c.key === "pm" && v > 0 ? `+${v}` : v.toFixed(c.dp)}</Num>
          </td>
        );
      })}
    </tr>
  );
}
