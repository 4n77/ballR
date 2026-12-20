import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookmarkCheck, ChevronRight, Star } from "lucide-react";
import { Button, Empty, Num, Segmented, Skeleton } from "@/components/ui";
import { useAdapter, useAsync, useMarkets, useSlate } from "@/data/hooks";
import { PlayerFace } from "@/components/media";
import { playerHref } from "@/lib/links";
import { useFavourites, type Pick } from "@/store/favourites";
import { useSettings, useTimeZone } from "@/store/settings";
import { useUi } from "@/store/ui";
import { cn } from "@/lib/cn";
import { formatLine, formatOdds, relTime, tipOff } from "@/lib/format";
import { priceAt } from "@/data/pricing";
import type { PlayerDetail } from "@/data/types";

export function Favourites() {
  const { data: slate } = useSlate();
  const sport = useAdapter().sport;
  const tz = useTimeZone();
  const [tab, setTab] = useState<"picks" | "players">("picks");
  const picks = useFavourites((s) => s.picks);
  const legacy = useFavourites((s) => s.props);
  const favPlayers = useFavourites((s) => s.players);
  const togglePlayer = useFavourites((s) => s.togglePlayer);

  // Older saved props become picks at their line.
  useEffect(() => {
    if (!slate || !legacy.length) return;
    const st = useFavourites.getState();
    for (const k of legacy) {
      const [id, side] = k.split("|") as [string, "over" | "under"];
      const p = slate.props.find((x) => x.id === id);
      if (p && !st.picks.some((x) => x.playerId === p.playerId && x.marketId === p.marketId && x.line === p.line && x.side === side)) {
        st.togglePick({ sport: p.sport, playerId: p.playerId, marketId: p.marketId, line: p.line, side, odds: p[side], gameId: p.gameId });
      }
    }
    useFavourites.setState({ props: [] });
  }, [slate, legacy]);

  if (!slate) return <div className="p-4"><Skeleton className="h-64" /></div>;

  return (
    <div className="px-4 pt-6">
      <div className="flex items-end justify-between gap-3">
        <h1 className="text-2xl text-ink">Favourites</h1>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "picks", label: `Picks · ${picks.length}` },
            { value: "players", label: `Players · ${favPlayers.length}` },
          ]}
        />
      </div>

      {tab === "picks" ? (
        picks.length === 0 ? (
          <Empty
            title="No saved picks"
            body="Tap the bookmark on a prop, or Save pick on a player's chart. It keeps the line and side you chose."
            action={<Link to="/props"><Button>Browse props</Button></Link>}
          />
        ) : (
          <PickList picks={picks} />
        )
      ) : favPlayers.length === 0 ? (
        <Empty title="No followed players" body="Tap the star on a player page to follow them." />
      ) : (
        <ul className="-mx-4 mt-5 border-t border-line">
          {favPlayers.map((id) => {
            const p = slate.players[id];
            if (!p) return null;
            const game = slate.games.find((g) => g.homeId === p.teamId || g.awayId === p.teamId);
            const count = slate.props.filter((x) => x.playerId === id).length;
            return (
              <li key={id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
                <Link to={playerHref(sport, p)} className="flex min-w-0 flex-1 items-center gap-3">
                  <PlayerFace player={p} team={slate.teams[p.teamId]} size={40} />
                  <div className="min-w-0">
                    <div className="truncate text-base text-ink">{p.name}</div>
                    <div className="text-sm text-ink-3">
                      {p.position} · {game ? `${tipOff(game.startsAt, tz)} · ${count} props` : "Not playing on this slate"}
                    </div>
                  </div>
                </Link>
                <button onClick={() => togglePlayer(id)} aria-label="Unfollow" className="flex h-9 w-9 items-center justify-center text-accent">
                  <Star size={18} className="fill-accent" />
                </button>
                <ChevronRight size={18} className="text-ink-3" />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Saved picks with today's fair odds and hit rates at the saved line and side. */
function PickList({ picks }: { picks: Pick[] }) {
  const adapter = useAdapter();
  const { data: slate } = useSlate();
  const { byId } = useMarkets();
  const tz = useTimeZone();
  const fmt = useSettings((s) => s.oddsFormat);
  const remove = useFavourites((s) => s.removePick);
  const toast = useUi((s) => s.showToast);
  // One report per player and game, so a pick for later in the week is priced against that opponent.
  const ids = useMemo(() => [...new Set(picks.map((p) => `${p.playerId}|${p.gameId}`))], [picks]);
  const details = useAsync(
    async () => Object.fromEntries(await Promise.all(ids.map(async (k) => {
      const [pid, gid] = k.split("|");
      return [k, await adapter.getPlayerDetail(pid, gid || undefined)] as const;
    }))) as Record<string, PlayerDetail | null>,
    [ids.join(","), adapter.sport],
  );
  if (!slate) return null;

  return (
    <ul className="-mx-4 mt-5 border-t border-line">
      {picks.map((pk) => {
        const pl = slate.players[pk.playerId];
        const m = byId[pk.marketId];
        const d = details.data?.[`${pk.playerId}|${pk.gameId}`] ?? null;
        const game = slate.games.find((g) => g.id === pk.gameId);
        const now = d && m ? priceAt(d, m, pk.line) : null;
        const oddsNow = now?.[pk.side];
        const season = d ? d.games.filter((g) => g.season === "current") : [];
        const rate = (n?: number) => {
          const vals = (n ? season.slice(0, n) : season).map((g) => m.value(g.stats));
          return vals.length ? vals.filter((v) => (pk.side === "over" ? v > pk.line : v < pk.line)).length / vals.length : null;
        };
        const yes = m?.kind === "yesno";
        const sideLabel = pk.side === "over" ? (yes ? "Yes" : "Over") : yes ? "No" : "Under";
        if (!pl || !m) return null;
        return (
          <li key={pk.key} className="border-b border-line px-4 py-3.5 last:border-b-0">
            <div className="flex items-center gap-3">
              <Link to={playerHref(adapter.sport, pl, { market: pk.marketId, line: pk.line, game: pk.gameId })} className="flex min-w-0 flex-1 items-center gap-3">
                <PlayerFace player={pl} team={slate.teams[pl.teamId]} size={40} />
                <div className="min-w-0">
                  <div className="truncate text-base text-ink">{pl.name}</div>
                  <div className="text-sm">
                    <span className={pk.side === "over" ? "text-pos" : "text-neg"}>{sideLabel}</span>
                    {!yes && <> <Num className="text-ink">{formatLine(pk.line)}</Num></>} <span className="text-ink-2">{m.label}</span>
                  </div>
                  <div className="text-xs text-ink-3">{game ? tipOff(game.startsAt, tz) : "Game no longer on the slate"} · saved {relTime(pk.savedAt)}</div>
                </div>
              </Link>
              <div className="text-right">
                <div className={cn("text-base", pk.side === "over" ? "text-pos" : "text-neg")}><Num>{formatOdds(oddsNow ?? pk.odds, fmt)}</Num></div>
                <div className="text-[10px] text-ink-3">
                  {oddsNow !== undefined && Math.abs(oddsNow - pk.odds) >= 0.01 ? <>was <Num>{formatOdds(pk.odds, fmt)}</Num></> : "fair now"}
                </div>
              </div>
              <button
                onClick={() => { remove(pk.key); toast("Pick removed"); }}
                aria-label="Remove pick"
                className="flex h-9 w-9 shrink-0 items-center justify-center text-accent"
              >
                <BookmarkCheck size={18} />
              </button>
            </div>
            {d && (
              <div className="mt-2.5 grid grid-cols-4 gap-px overflow-hidden rounded-md border border-line bg-line text-center text-xs">
                {([["L5", rate(5)], ["L10", rate(10)], ["Season", rate()], ["Model", now ? now.probs[pk.side] : null]] as const).map(([k, r]) => (
                  <div key={k} className="bg-card py-1.5">
                    <div className="text-[10px] text-ink-3">{k}</div>
                    <div className={cn(r === null ? "text-ink-3" : r >= 0.6 ? "text-pos" : r <= 0.4 ? "text-neg" : "text-ink")}>
                      <Num>{r === null ? "-" : `${Math.round(r * 100)}%`}</Num>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
