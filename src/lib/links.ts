import type { Player } from "@/data/types";

/** Deep link to a player page, with the market, line and tab preselected. */
export function playerHref(sport: string, player: Pick<Player, "slug" | "id">, opts: { market?: string; line?: number; tab?: string } = {}) {
  const q = new URLSearchParams();
  if (opts.tab) q.set("tab", opts.tab);
  if (opts.market) q.set("market", opts.market);
  if (opts.line !== undefined) q.set("line", String(opts.line));
  const s = q.toString();
  return `/${sport}/player/${player.slug || player.id}${s ? `?${s}` : ""}`;
}
