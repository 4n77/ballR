import { memo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { dayMonth, formatLine, tipOff } from "@/lib/format";
import { Avatar, BookBadge, GradeBadge, Num } from "@/components/ui";
import { HitBar } from "./HitBar";
import { OddsButtons } from "./OddsButtons";
import { useHeadline } from "@/data/hooks";
import { useAdapter } from "@/data/hooks";
import { useSettings, useTimeZone } from "@/store/settings";
import type { MarketDef, Prop, Slate } from "@/data/types";

const MODEL_BOOK = { id: "model", name: "Model line", code: "ML" };

export function bookMeta(books: { id: string; name: string; code: string }[], id: string) {
  return books.find((b) => b.id === id) ?? (id === "model" ? MODEL_BOOK : { id, name: id, code: id.slice(0, 2).toUpperCase() });
}

export const PropCard = memo(function PropCard({ prop, slate, market }: { prop: Prop; slate: Slate; market: MarketDef }) {
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const adapter = useAdapter();
  const headline = useHeadline();
  const tz = useTimeZone();
  const view = useSettings((s) => s.view);
  const price = headline(prop);
  const player = slate.players[prop.playerId];
  const game = slate.games.find((g) => g.id === prop.gameId)!;
  const team = slate.teams[player.teamId];
  const opp = slate.teams[game.homeId === player.teamId ? game.awayId : game.homeId];
  const home = game.homeId === player.teamId;
  const book = bookMeta(adapter.books, price.book);
  const goPlayer = () => nav(`/player/${player.id}?market=${prop.marketId}`);
  const lineLabel = market.kind === "yesno" ? market.label : `${formatLine(price.line)} ${market.short}`;

  if (view === "compact") {
    return (
      <div className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
        <button onClick={goPlayer} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <Avatar name={player.name} team={team.abbr} size={36} />
          <div className="min-w-0">
            <div className="truncate text-sm text-ink">{player.name}</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3">
              <BookBadge code={book.code} name={book.name} size={14} />
              <span className="text-ink-2">{lineLabel}</span>
              <span>· {prop.hits}/10</span>
            </div>
          </div>
        </button>
        <GradeBadge grade={prop.grade} />
        <div className="w-[168px] shrink-0">
          <OddsButtons prop={prop} price={price} market={market} size="sm" />
        </div>
      </div>
    );
  }

  return (
    <article className="anim-rise min-w-0 rounded-lg border border-line bg-card">
      <div className="flex items-center gap-3 px-4 pt-4">
        <button onClick={goPlayer} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Open ${player.name}`}>
          <Avatar name={player.name} team={team.abbr} />
          <div className="min-w-0">
            <div className="truncate text-lg leading-6 text-ink">{player.name}</div>
            <div className="truncate text-sm text-ink-3">
              {team.abbr} {home ? "vs" : "@"} {opp.abbr} · {tipOff(game.startsAt, tz)}
            </div>
          </div>
        </button>
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? "Hide recent games" : "Show recent games"}
          className="-mr-1.5 flex h-9 w-9 items-center justify-center rounded-md text-ink-3 hover:bg-card-2 hover:text-ink"
        >
          <ChevronDown size={18} className={cn("transition-transform duration-200", open && "rotate-180")} />
        </button>
      </div>

      <div className="mx-4 mt-3.5 flex items-center gap-3 rounded-md bg-card-2 px-3 py-2">
        <span className="label shrink-0">L10</span>
        <HitBar hits={prop.l10.map((x) => x.hit)} className="min-w-0 flex-1" />
        <span className="h-5 w-px shrink-0 bg-line-2" />
        <span className="label shrink-0">Matchup</span>
        <GradeBadge grade={prop.grade} />
      </div>

      {open && (
        <div className="anim-fade mx-4 mt-2 rounded-md border border-line px-3 pt-3 pb-2">
          <MiniLog prop={prop} line={price.line} />
          <button onClick={goPlayer} className="mt-1 w-full py-2 text-center text-sm text-accent hover:underline">
            Full research
          </button>
        </div>
      )}

      <div className="flex items-center gap-3 px-4 pt-3 pb-4">
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          <BookBadge code={book.code} name={book.name} />
          <span className="whitespace-nowrap text-base text-ink">
            {market.kind === "yesno" ? market.label : <><Num>{formatLine(price.line)}</Num> {market.short}</>}
          </span>
        </div>
        <div className="ml-auto min-w-0 max-w-[260px] flex-1">
          <OddsButtons prop={prop} price={price} market={market} />
        </div>
      </div>
    </article>
  );
});

/** Small bar chart of the last 10 results against the line. */
export function MiniLog({ prop, line }: { prop: Prop; line: number }) {
  const tz = useTimeZone();
  const max = Math.max(line * 1.6, ...prop.l10.map((x) => x.value), 1);
  return (
    <div>
      <div className="relative flex h-24 items-end gap-1.5">
        <div className="absolute inset-x-0 border-t border-dashed border-ink-3" style={{ bottom: `${(line / max) * 100}%` }}>
          <span className="absolute -top-2 -left-1 rounded-[3px] bg-card px-1 text-[10px] leading-4 text-ink-2"><Num>{formatLine(line)}</Num></span>
        </div>
        {prop.l10.map((g, i) => (
          <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <span className={cn("text-[10px]", g.value > line ? "text-pos" : "text-neg")}><Num>{g.value}</Num></span>
            <span
              className={cn("w-full rounded-[3px]", g.value > line ? "bg-pos" : "bg-neg")}
              style={{ height: `${Math.max(3, (g.value / max) * 72)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        {prop.l10.map((g, i) => (
          <div key={i} className="min-w-0 flex-1 overflow-hidden text-center text-[9px] leading-3 text-ink-3">
            {g.opp}
            <br />
            <Num>{dayMonth(g.date, tz)}</Num>
          </div>
        ))}
      </div>
    </div>
  );
}
