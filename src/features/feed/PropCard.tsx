import { leagueTeams } from "@/components/ui";
import { WeatherChip } from "@/components/WeatherChip";
import { StreakFlame } from "@/components/StreakFlame";
import { GradeWhy } from "@/components/GradeWhy";
import { gradeOf } from "@/stats/grade";
import { memo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatLine, formatOdds, ordinal, signed, tipOff } from "@/lib/format";
import { GradeBadge, InjuryTag, Num, rankText } from "@/components/ui";
import { PlayerFace } from "@/components/media";
import { playerHref } from "@/lib/links";
import { HitStrip, rateTone } from "./HitStrip";
import { sideRate, useSide } from "@/store/side";
import { FavStar, OddsButtons } from "./OddsButtons";
import { useAdapter, useHeadline, useInjuries } from "@/data/hooks";
import { useSettings, useTimeZone } from "@/store/settings";
import { useFeed } from "@/store/feed";
import type { MarketDef, Prop, Slate } from "@/data/types";

const MODEL_BOOK = { id: "model", name: "Model line", code: "M" };

export function bookMeta(books: { id: string; name: string; code: string }[], id: string) {
  return books.find((b) => b.id === id) ?? (id === "model" ? MODEL_BOOK : { id, name: id, code: id.slice(0, 2).toUpperCase() });
}

const WINDOWS = [
  { k: "l5", label: "L5", n: 5 },
  { k: "l10", label: "L10", n: 10 },
  { k: "l20", label: "L20", n: 20 },
  { k: "szn", label: "Season", n: Infinity },
] as const;

/** The hit-rate window the board is focused on: the sort's window, else the filter's. */
function useFocusWindow(): "l5" | "l10" | "l20" | "szn" | "h2h" {
  const sort = useFeed((s) => s.sort);
  const rateWindow = useFeed((s) => s.rateWindow);
  return sort === "l5" || sort === "l10" || sort === "l20" || sort === "szn" || sort === "h2h" ? sort : rateWindow;
}

/** Hit rate for one window on the chosen side, with the count behind it. */
function windowRate(prop: Prop, k: "l5" | "l10" | "l20" | "szn" | "h2h", side: "over" | "under") {
  if (k === "h2h") {
    const n = prop.h2h.n;
    const r = n ? sideRate(prop.h2h.rate, side) : 0;
    return { label: "H2H", n, hits: Math.round(r * n), r };
  }
  const w = WINDOWS.find((x) => x.k === k)!;
  const n = Math.min(w.n, prop.games);
  const r = sideRate(prop.rates[k], side);
  return { label: w.label, n, hits: Math.round(r * n), r };
}

const barTone = (r: number) => (r >= 0.7 ? "bg-pos" : r <= 0.3 ? "bg-neg" : "bg-ink-3");

/**
 * One prop, compact. Tapping the card opens the player's full report at this line;
 * the chevron opens a small panel with hit-rate bars, the matchup and the bookmark.
 */
export const PropCard = memo(function PropCard({ prop, slate, market }: { prop: Prop; slate: Slate; market: MarketDef }) {
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const adapter = useAdapter();
  const headline = useHeadline();
  const tz = useTimeZone();
  const injuries = useInjuries();
  const fmt = useSettings((s) => s.oddsFormat);
  const price = headline(prop);
  const side = useSide((s) => s.side);
  const focus = useFocusWindow();
  const player = slate.players[prop.playerId];
  const game = slate.games.find((g) => g.id === prop.gameId)!;
  const team = slate.teams[player.teamId];
  const opp = slate.teams[game.homeId === player.teamId ? game.awayId : game.homeId];
  const home = game.homeId === player.teamId;
  const yes = market.kind === "yesno";
  const diff = prop.projection - price.line;
  const href = playerHref(adapter.sport, player, { market: prop.marketId, line: price.line, game: prop.gameId });
  const go = () => nav(href);
  const main = windowRate(prop, focus, side);
  const sideWord = yes ? (side === "over" ? "yes" : "no") : side;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div className="border-b border-line">
      <div
        role="link"
        tabIndex={0}
        aria-label={`${player.name}, ${yes ? market.label : `${formatLine(price.line)} ${market.label}`}: full report`}
        onClick={go}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); go(); }
        }}
        className="cursor-pointer px-3.5 pt-3 pb-2.5 transition-colors duration-150 hover:bg-card-2"
      >
        <div className="flex min-w-0 items-center gap-3">
          <PlayerFace player={player} team={team} size={40} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[15px] leading-5 text-ink">{player.name}</span>
              <InjuryTag injury={injuries?.players[player.id]} tiny />
            </div>
            <div className="flex min-w-0 items-center gap-1.5 text-xs text-ink-3">
              <span className="truncate">{team.abbr} {home ? "v" : "@"} {opp.abbr} · {player.position} · {tipOff(game.startsAt, tz)}</span>
              <WeatherChip weather={game.weather} label={false} />
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-lg leading-6 text-ink">{yes ? "Yes" : <Num>{formatLine(price.line)}</Num>}</div>
            <div className="text-[11px] leading-4 text-ink-3">{market.short}</div>
          </div>
          <div className="-mr-2" onClick={stop}><FavStar prop={prop} /></div>
        </div>

        <div className="mt-2 flex items-center gap-2 text-xs">
          <span className="inline-flex h-6 items-center gap-1.5 rounded-[5px] bg-card-2 px-1.5" title={`${main.label} ${sideWord} hit rate`}>
            <span className="text-ink-3">{main.label}{side === "under" ? " U" : ""}</span>
            <span className={rateTone(main.r)}><Num>{main.n ? `${Math.round(main.r * 100)}%` : "-"}</Num></span>
            {main.n > 0 && <span className="text-ink-3"><Num>{`${main.hits}/${main.n}`}</Num></span>}
          </span>
          <GradeBadge grade={gradeOf(prop, side)} className="h-6" />
          <StreakFlame n={side === "over" ? Math.max(0, prop.streak) : Math.max(0, -prop.streak)} side={side} />
          <span className="ml-auto flex items-center gap-2 tabular-nums">
            <span className={side === "over" ? "text-pos" : "text-ink-3"}><span className="text-ink-3">{yes ? "Y" : "O"}</span> <Num>{formatOdds(price.over, fmt)}</Num></span>
            <span className={side === "under" ? "text-neg" : "text-ink-3"}><span className="text-ink-3">{yes ? "N" : "U"}</span> <Num>{formatOdds(price.under, fmt)}</Num></span>
          </span>
          <button
            onClick={(e) => { stop(e); setOpen((o) => !o); }}
            aria-expanded={open}
            aria-label={open ? "Hide hit rates" : "Show hit rates"}
            className="-mr-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-ink-2 hover:bg-card-2 hover:text-ink"
          >
            <ChevronDown size={16} className={cn("transition-transform duration-150", open && "rotate-180")} />
          </button>
        </div>
      </div>

      {open && (
        <div className="anim-fade px-4 pb-3">
          <ul className="space-y-1" aria-label={`Hit rates, ${sideWord}`}>
            {[...WINDOWS.map((w) => w.k), "h2h" as const].map((k) => {
              const r = windowRate(prop, k, side);
              const on = k === focus;
              return (
                <li key={k} className={cn("flex items-center gap-2 rounded-[4px] px-1 text-xs", on && "bg-card-2")}>
                  <span className={cn("w-12 shrink-0", on ? "text-accent" : "text-ink-3")} title={k === "h2h" ? "Head to head, two seasons" : undefined}>{k === "h2h" ? `v ${opp.abbr}` : r.label}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-card-3">
                    <span className={cn("block h-full rounded-full", r.n ? barTone(r.r) : "")} style={{ width: `${r.n ? Math.max(3, r.r * 100) : 0}%` }} />
                  </span>
                  <span className={cn("w-9 shrink-0 text-right", r.n ? rateTone(r.r) : "text-ink-3")}><Num>{r.n ? `${Math.round(r.r * 100)}%` : "-"}</Num></span>
                  <span className="w-10 shrink-0 text-right text-ink-3"><Num>{r.n ? `${r.hits}/${r.n}` : "0"}</Num></span>
                </li>
              );
            })}
          </ul>
          <div className="mt-2.5 flex items-center gap-3 text-xs">
            <span className="text-ink-3">
              {opp.abbr} v {player.position}s <span className={rankText(prop.oppRank)}>{ordinal(prop.oppRank)}</span>
              <span className="text-ink-3"> of {leagueTeams}</span>
            </span>
            <span className="text-ink-3">
              Proj{" "}
              {yes ? (
                <span className="text-ink"><Num>{`${Math.round(prop.projection * 100)}%`}</Num></span>
              ) : (
                <>
                  <span className="text-ink"><Num>{prop.projection.toFixed(1)}</Num></span>{" "}
                  <span className={diff > 0 ? "text-pos" : "text-neg"}><Num>{signed(diff)}</Num></span>
                </>
              )}
            </span>
            <HitStrip values={prop.l10.map((x) => x.value)} line={price.line} className="ml-auto w-[84px]" height={18} />
          </div>
          {prop.grades && <GradeWhy result={prop.grades[side]} side={side} className="mt-2.5" />}
          <div className="mt-2.5" onClick={stop}>
            <OddsButtons prop={prop} price={price} market={market} size="sm" />
          </div>
        </div>
      )}
    </div>
  );
});
