import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Search as SearchIcon, X } from "lucide-react";
import { Empty } from "@/components/ui";
import { PlayerFace, TeamLogo } from "@/components/media";
import { playerHref } from "@/lib/links";
import { useAdapter, useMarkets, useSlate } from "@/data/hooks";
import { useFeed } from "@/store/feed";

export function Search() {
  const { data: slate } = useSlate();
  const sport = useAdapter().sport;
  const { all } = useMarkets();
  const [q, setQ] = useState("");
  const nav = useNavigate();
  const { setMarket, setGames } = useFeed();
  const term = q.trim().toLowerCase();

  const results = useMemo(() => {
    if (!slate || !term) return null;
    const players = Object.values(slate.players)
      .filter((p) => p.name.toLowerCase().includes(term) && slate.props.some((x) => x.playerId === p.id))
      .slice(0, 12);
    const teams = Object.values(slate.teams).filter(
      (t) => `${t.city} ${t.name} ${t.abbr}`.toLowerCase().includes(term) && slate.games.some((g) => g.homeId === t.id || g.awayId === t.id),
    );
    const markets = all.filter((m) => m.label.toLowerCase().includes(term));
    return { players, teams, markets };
  }, [slate, term, all]);

  const none = results && !results.players.length && !results.teams.length && !results.markets.length;

  return (
    <div className="px-4 pt-6">
      <h1 className="text-2xl text-ink">Search</h1>
      <label className="mt-4 flex h-12 items-center gap-2.5 rounded-lg border border-line bg-card px-3.5 focus-within:border-line-2">
        <SearchIcon size={18} className="text-ink-3" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Players, teams or markets"
          className="h-full flex-1 bg-transparent text-base outline-none placeholder:text-ink-3"
        />
        {q && (
          <button onClick={() => setQ("")} aria-label="Clear search" className="text-ink-3 hover:text-ink">
            <X size={16} />
          </button>
        )}
      </label>

      {!term && (
        <div className="mt-6">
          <p className="label mb-2.5">Popular markets</p>
          <div className="flex flex-wrap gap-2">
            {all.slice(0, 8).map((m) => (
              <button
                key={m.id}
                onClick={() => { setMarket(m.id); setGames([]); nav("/props"); }}
                className="h-9 rounded-md border border-line bg-card px-3 text-sm text-ink-2 hover:border-line-2 hover:text-ink"
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {none && <Empty title={`No results for "${q}"`} body="Check the spelling, or search by team." />}

      {results && (
        <div className="mt-6 space-y-6">
          {results.players.length > 0 && (
            <section>
              <p className="label mb-2">Players</p>
              <ul className="overflow-hidden rounded-lg border border-line bg-card">
                {results.players.map((p) => (
                  <li key={p.id}>
                    <Link to={playerHref(sport, p)} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0 hover:bg-card-2">
                      <PlayerFace player={p} team={slate!.teams[p.teamId]} size={36} />
                      <span className="flex-1 text-base text-ink">{p.name}</span>
                      <span className="text-sm text-ink-3">{p.position}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {results.teams.length > 0 && (
            <section>
              <p className="label mb-2">Teams</p>
              <ul className="overflow-hidden rounded-lg border border-line bg-card">
                {results.teams.map((t) => {
                  const g = slate!.games.find((x) => x.homeId === t.id || x.awayId === t.id)!;
                  return (
                    <li key={t.id}>
                      <button
                        onClick={() => { setGames([g.id]); setMarket("multi"); nav("/props"); }}
                        className="flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left last:border-b-0 hover:bg-card-2"
                      >
                        <TeamLogo team={t} size={24} />
                        <span className="flex-1 text-base text-ink">{t.city} {t.name}</span>
                        <span className="text-sm text-ink-3">View props</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {results.markets.length > 0 && (
            <section>
              <p className="label mb-2">Markets</p>
              <div className="flex flex-wrap gap-2">
                {results.markets.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => { setMarket(m.id); setGames([]); nav("/props"); }}
                    className="h-9 rounded-md border border-line bg-card px-3 text-sm text-ink hover:border-line-2"
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
