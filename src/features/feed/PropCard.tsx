import { memo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { dayMonth, formatLine, formatOdds, ordinal, signed, tipOff } from "@/lib/format";
import { BookBadge, Num, rankText } from "@/components/ui";
import { PlayerFace } from "@/components/media";
import { playerHref } from "@/lib/links";
import { HitStrip, rateTone } from "./HitStrip";
import { FavStar, OddsButtons } from "./OddsButtons";
import { useAdapter, useHeadline } from "@/data/hooks";
import { useSettings, useTimeZone } from "@/store/settings";
import { useFeed, type SortKey } from "@/store/feed";
import type { MarketDef, Prop, Slate } from "@/data/types";

const MODEL_BOOK = { id: "model", name: "Model line", code: "M" };

export function bookMeta(books: { id: string; name: string; code: string }[], id: string) {
  return books.find((b) => b.id === id) ?? (id === "model" ? MODEL_BOOK : { id, name: id, code: id.slice(0, 2).toUpperCase() });
}

/** Desktop grid shared by the header and every row. */
const GRID = "lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_repeat(4,46px)_104px_64px_76px_200px_32px] lg:items-center lg:gap-x-3";

function Rate({ label, v }: { label: string; v: number }) {
  return (
    <div className="flex flex-col items-start lg:items-end">
      <span className="text-[11px] leading-4 text-ink-3 lg:hidden">{label}</span>
      <span className={cn("text-sm", rateTone(v))}>
        <Num>{String(Math.round(v * 100))}</Num>
        <span className="text-[10px] text-ink-3">%</span>
      </span>
    </div>
  );
}

function HeaderCell({ k, children, right }: { k?: SortKey; children: React.ReactNode; right?: boolean }) {
  const { sort, setSort } = useFeed();
  if (!k) return <span className={cn("text-xs text-ink-3", right && "text-right")}>{children}</span>;
  return (
    <button
      onClick={() => setSort(k)}
      className={cn("text-xs transition-colors", right ? "text-right" : "text-left", sort === k ? "text-accent" : "text-ink-3 hover:text-ink")}
    >
      {children}
    </button>
  );
}

export function BoardHeader() {
  return (
    <div className={cn("hidden border-b border-line px-4 py-2.5", GRID)}>
      <HeaderCell k="name">Player</HeaderCell>
      <HeaderCell>Line</HeaderCell>
      <HeaderCell k="l5" right>L5</HeaderCell>
      <HeaderCell k="l10" right>L10</HeaderCell>
      <HeaderCell k="l20" right>L20</HeaderCell>
      <HeaderCell k="szn" right>Szn</HeaderCell>
      <HeaderCell>Last 10</HeaderCell>
      <HeaderCell k="grade" right>Def rank</HeaderCell>
      <HeaderCell k="edge" right>Proj</HeaderCell>
      <HeaderCell k="odds">Best price</HeaderCell>
      <span />
    </div>
  );
}

export const PropCard = memo(function PropCard({ prop, slate, market }: { prop: Prop; slate: Slate; market: MarketDef }) {
  const [open, setOpen] = useState(false);
  const adapter = useAdapter();
  const headline = useHeadline();
  const tz = useTimeZone();
  const fmt = useSettings((s) => s.oddsFormat);
  const price = headline(prop);
  const player = slate.players[prop.playerId];
  const game = slate.games.find((g) => g.id === prop.gameId)!;
  const team = slate.teams[player.teamId];
  const opp = slate.teams[game.homeId === player.teamId ? game.awayId : game.homeId];
  const home = game.homeId === player.teamId;
  const book = bookMeta(adapter.books, price.book);
  const yes = market.kind === "yesno";
  const diff = prop.projection - price.line;
  const href = playerHref(adapter.sport, player, { market: prop.marketId, line: price.line });
  const toggle = () => setOpen((o) => !o);

  return (
    <div className="border-b border-line">
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
        }}
        className={cn("cursor-pointer px-4 py-3.5 transition-colors duration-150 hover:bg-card", open && "bg-card", GRID)}
      >
        <div className="flex min-w-0 items-start justify-between gap-3">
          <Link to={href} onClick={(e) => e.stopPropagation()} aria-hidden tabIndex={-1} className="shrink-0">
            <PlayerFace player={player} team={team} size={40} />
          </Link>
          <div className="min-w-0 flex-1">
            <Link to={href} onClick={(e) => e.stopPropagation()} className="block truncate text-base text-ink hover:text-accent">
              {player.name}
            </Link>
            <div className="truncate text-xs text-ink-3">
              {team.abbr} {home ? "v" : "@"} {opp.abbr} · {player.position} · {tipOff(game.startsAt, tz)}
            </div>
          </div>
          <div className="shrink-0 text-right lg:hidden">
            <div className="text-xl leading-6 text-ink">{yes ? "Yes" : <Num>{formatLine(price.line)}</Num>}</div>
            <div className="text-xs text-ink-3">{market.label}</div>
          </div>
        </div>

        <div className="hidden min-w-0 lg:block">
          <div className="text-base text-ink">{yes ? "Yes" : <Num>{formatLine(price.line)}</Num>}</div>
          <div className="text-xs leading-4 text-ink-3">{market.label}</div>
        </div>

        <div className="mt-3 flex items-end gap-4 lg:contents">
          <Rate label="L5" v={prop.rates.l5} />
          <Rate label="L10" v={prop.rates.l10} />
          <Rate label="L20" v={prop.rates.l20} />
          <Rate label="Szn" v={prop.rates.szn} />
          <HitStrip values={prop.l10.map((x) => x.value)} line={price.line} className="ml-auto w-[96px] lg:ml-0 lg:w-auto" />
        </div>

        <div className="mt-3 flex items-center gap-4 text-xs lg:contents">
          <div className="lg:text-right">
            <span className="text-ink-3 lg:hidden">Def v {player.position} </span>
            <span className={cn("text-sm", rankText(prop.oppRank))}>{ordinal(prop.oppRank)}</span>
            <span className="ml-1 text-ink-3">{prop.grade}</span>
          </div>
          <div className="lg:text-right">
            <span className="text-ink-3 lg:hidden">Proj </span>
            {yes ? (
              <span className="text-sm text-ink"><Num>{`${Math.round(prop.projection * 100)}%`}</Num></span>
            ) : (
              <>
                <span className="text-sm text-ink"><Num>{prop.projection.toFixed(1)}</Num></span>
                <span className={cn("ml-1", diff > 0 ? "text-pos" : "text-neg")}><Num>{signed(diff)}</Num></span>
              </>
            )}
          </div>
          <div className="ml-auto flex items-center gap-1.5 text-ink-3 lg:hidden">
            {book.id === "model" ? "Model line, fair odds" : <><BookBadge code={book.code} name={book.name} size={16} /> {book.name}</>}
          </div>
        </div>

        <div className="mt-3 lg:mt-0" onClick={(e) => e.stopPropagation()}>
          <OddsButtons prop={prop} price={price} market={market} size="sm" />
        </div>
        <div className="hidden lg:block" onClick={(e) => e.stopPropagation()}>
          <FavStar prop={prop} />
        </div>
      </div>

      {open && (
        <div className="anim-fade bg-card px-4 pb-3">
          <div className="grid grid-cols-1 gap-5 border-t border-line pt-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <div className="mb-2 flex items-baseline justify-between">
                <span className="text-sm text-ink">Last 10 games</span>
                <span className="text-xs text-ink-3">Dashed line {yes ? "0.5" : formatLine(price.line)}</span>
              </div>
              <MiniLog prop={prop} line={price.line} />
            </div>
            <div className="min-w-0">
              <div className="mb-2 text-sm text-ink">{book.id === "model" ? "Model" : "Prices"}</div>
              {book.id === "model" ? (
                <dl className="divide-y divide-line border-y border-line text-sm">
                  {[
                    ...(yes ? [] : [["Line", formatLine(prop.line)], ["Projection", prop.projection.toFixed(1)]]),
                    [yes ? "Chance of yes" : "Chance of over", `${Math.round(prop.pOver * 100)}%`],
                    [yes ? "Fair yes / no" : "Fair over / under", `${formatOdds(prop.over, fmt)} / ${formatOdds(prop.under, fmt)}`],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between py-2">
                      <dt className="text-ink-3">{k}</dt>
                      <dd className="text-ink"><Num>{v}</Num></dd>
                    </div>
                  ))}
                </dl>
              ) : (
              <ul className="divide-y divide-line border-y border-line">
                {prop.prices.map((p) => {
                  const b = bookMeta(adapter.books, p.book);
                  return (
                    <li key={p.book} className="flex items-center gap-2 py-2 text-sm">
                      <BookBadge code={b.code} name={b.name} size={18} />
                      <span className="flex-1 text-ink-2">{b.name}</span>
                      {!yes && <span className="w-10 text-right text-ink"><Num>{formatLine(p.line)}</Num></span>}
                      <span className="w-12 text-right text-pos"><Num>{formatOdds(p.over, fmt)}</Num></span>
                      <span className="w-12 text-right text-neg"><Num>{formatOdds(p.under, fmt)}</Num></span>
                    </li>
                  );
                })}
              </ul>
              )}
              <div className="mt-3 flex items-center justify-between">
                <span className="lg:hidden"><FavStar prop={prop} className="-ml-2" /></span>
                <Link to={href} className="ml-auto inline-flex items-center gap-1 text-sm text-accent hover:underline">
                  Full player report <ArrowUpRight size={14} />
                </Link>
              </div>
            </div>
          </div>
          <button onClick={() => setOpen(false)} className="mx-auto mt-2 flex items-center gap-1 text-xs text-ink-3 hover:text-ink">
            <ChevronDown size={14} className="rotate-180" /> Close
          </button>
        </div>
      )}
    </div>
  );
});

/** Bar chart of the last 10 results against the line. */
export function MiniLog({ prop, line }: { prop: Prop; line: number }) {
  const tz = useTimeZone();
  const max = Math.max(line * 1.6, ...prop.l10.map((x) => x.value), 1);
  return (
    <div>
      <div className="relative flex h-24 items-end gap-1.5">
        <div className="absolute inset-x-0 border-t border-dashed border-accent" style={{ bottom: `${(line / max) * 72}%` }} />
        {prop.l10.map((g, i) => (
          <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <span className={cn("text-[10px]", g.value > line ? "text-pos" : "text-neg")}><Num>{g.value}</Num></span>
            <span
              className={cn("w-full rounded-[2px]", g.value > line ? "bg-pos" : "bg-neg")}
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
