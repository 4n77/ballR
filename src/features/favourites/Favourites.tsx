import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Star } from "lucide-react";
import { Button, Empty, Segmented, Skeleton } from "@/components/ui";
import { useAdapter, useMarkets, useSlate } from "@/data/hooks";
import { PlayerFace } from "@/components/media";
import { playerHref } from "@/lib/links";
import { useFavourites } from "@/store/favourites";
import { useTimeZone } from "@/store/settings";
import { tipOff } from "@/lib/format";
import { BoardHeader, PropCard } from "../feed/PropCard";

export function Favourites() {
  const { data: slate } = useSlate();
  const sport = useAdapter().sport;
  const { byId } = useMarkets();
  const tz = useTimeZone();
  const [tab, setTab] = useState<"props" | "players">("props");
  const favProps = useFavourites((s) => s.props);
  const favPlayers = useFavourites((s) => s.players);
  const toggleProp = useFavourites((s) => s.toggleProp);
  const togglePlayer = useFavourites((s) => s.togglePlayer);

  if (!slate) return <div className="p-4"><Skeleton className="h-64" /></div>;

  const propIds = [...new Set(favProps.map((k) => k.split("|")[0]))];
  const live = propIds.map((id) => slate.props.find((p) => p.id === id)).filter(Boolean) as typeof slate.props;
  const stale = favProps.filter((k) => !slate.props.some((p) => p.id === k.split("|")[0]));

  return (
    <div className="px-4 pt-6">
      <div className="flex items-end justify-between gap-3">
        <h1 className="text-2xl text-ink">Favourites</h1>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "props", label: `Props · ${propIds.length}` },
            { value: "players", label: `Players · ${favPlayers.length}` },
          ]}
        />
      </div>

      {tab === "props" ? (
        <div className="mt-5">
          {live.length === 0 && stale.length === 0 ? (
            <Empty
              title="No saved props"
              body="Tap the star next to an Over or Under price to keep it here."
              action={<Link to="/props"><Button>Browse props</Button></Link>}
            />
          ) : (
            <div className="-mx-4 border-t border-line">
              <BoardHeader />
              {live.map((p) => <PropCard key={p.id} prop={p} slate={slate} market={byId[p.marketId]} />)}
            </div>
          )}
          {stale.length > 0 && (
            <div className="mt-4 flex items-center justify-between rounded-md border border-dashed border-line-2 px-3 py-3 text-sm text-ink-3">
              {stale.length} saved {stale.length === 1 ? "prop is" : "props are"} no longer on the board.
              <Button size="sm" variant="ghost" onClick={() => stale.forEach((k) => { const [id, side] = k.split("|"); toggleProp(id, side as "over" | "under"); })}>
                Clear
              </Button>
            </div>
          )}
        </div>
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
