import { useMemo } from "react";
import { PlayerFace, TeamLogo } from "@/components/media";
import { useAdapter, useAsync } from "@/data/hooks";
import { formatOdds } from "@/lib/format";
import { playerHref } from "@/lib/links";
import { useSettings } from "@/store/settings";
import { PlayerSwitch, type SwitchPlayer } from "@/features/common/PlayerSwitch";
import { useView } from "./view";

/**
 * The other players in this game priced on the same stat (NBA, EuroLeague, WNBA, NFL). Lines only exist
 * for players who can get the stat (no quarterbacks on receiving yards), so the list is the slate's props.
 */
export function GameSwitch() {
  const v = useView();
  const adapter = useAdapter();
  const fmt = useSettings((s) => s.oddsFormat);
  const { data: slate } = useAsync(() => adapter.getSlate(), [adapter.sport]);
  const game = v.data.game;
  const market = v.market;
  const players = useMemo<SwitchPlayer[]>(() => {
    if (!slate) return [];
    const inGame = [...slate.props, ...(slate.cardProps ?? [])].filter((p) => p.gameId === game.id);
    let props = inGame.filter((p) => p.marketId === market.id);
    // Fallback when a quarter or half has no lines: list who has the full-game line.
    const lined = props.length > 0;
    if (!lined && market.parent) props = inGame.filter((p) => p.marketId === market.parent);
    const out: SwitchPlayer[] = [];
    for (const p of props) {
      const pl = slate.players[p.playerId];
      if (!pl) continue;
      const price = lined ? (v.side === "over" ? p.over : p.under) : 0;
      out.push({
        id: pl.id, name: pl.name, team: pl.teamId, line: lined ? p.line : null, rank: p.line,
        price: price > 1 ? formatOdds(price, fmt) : undefined,
        href: playerHref(adapter.sport, pl, { market: market.id, game: game.id }),
        face: <PlayerFace player={pl} team={slate.teams[pl.teamId] ?? v.teams[pl.teamId]} size={40} />,
      });
    }
    // He always shows, even if his own line is missing from the slate.
    if (!out.some((x) => x.id === v.data.player.id)) {
      const pl = v.data.player;
      out.push({ id: pl.id, name: pl.name, team: pl.teamId, line: v.prop?.line ?? null, rank: v.prop?.line ?? v.line, href: playerHref(adapter.sport, pl, { market: market.id, game: game.id }), face: <PlayerFace player={pl} team={v.data.team} size={40} /> });
    }
    return out;
  }, [slate, game.id, market.id, market.parent, v.side, v.data.player, v.data.team, v.prop, v.line, v.teams, fmt, adapter.sport]);
  const teams = [game.awayId, game.homeId].map((id) => {
    const t = slate?.teams[id] ?? v.teams[id];
    return { key: id, label: t?.abbr ?? id, logo: <><TeamLogo team={t} size={16} /><span>{t?.abbr}</span></> };
  });
  return <PlayerSwitch players={players} teams={teams} current={v.data.player.id} stat={market.short} />;
}
