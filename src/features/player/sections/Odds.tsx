import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChartArea, List } from "lucide-react";
import { BookBadge, Card, Num, Select, Skeleton } from "@/components/ui";
import { UnderlineTabs } from "@/components/Tabs";
import { useAdapter, useAsync } from "@/data/hooks";
import { useSettings, useTimeZone } from "@/store/settings";
import { formatLine, formatOdds, shortDate, timeOnly } from "@/lib/format";
import { cn } from "@/lib/cn";
import { bookMeta } from "../../feed/PropCard";
import type { LineSnapshot, MarketDef, Prop } from "@/data/types";

export function OddsSection({ prop, market }: { prop: Prop; market: MarketDef }) {
  const adapter = useAdapter();
  const fmt = useSettings((s) => s.oddsFormat);
  const tz = useTimeZone();
  const [tab, setTab] = useState("movement");
  const [mode, setMode] = useState<"list" | "chart">("list");
  const [book, setBook] = useState("all");
  const history = useAsync(() => adapter.getLineHistory(prop), [prop.id]);
  const prices = book === "all" ? prop.prices : prop.prices.filter((p) => p.book === book);
  const yes = market.kind === "yesno";

  return (
    <Card>
      <UnderlineTabs
        value={tab}
        onChange={setTab}
        items={[{ value: "movement", label: "Line movement" }, { value: "history", label: "Line history" }]}
      />
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
        <span className="text-sm text-ink-3">{prop.prices.length} books pricing this line</span>
        <Select
          label="Bookmaker"
          value={book}
          onChange={setBook}
          className="w-36"
          options={[{ value: "all", label: "All books" }, ...prop.prices.map((p) => ({ value: p.book, label: bookMeta(adapter.books, p.book).name }))]}
        />
      </div>

      {tab === "movement" ? (
        <div className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <MovementHeadline prop={prop} book={book} />
            <div className="flex rounded-md border border-line bg-card-2 p-0.5">
              {(["list", "chart"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  aria-label={m === "list" ? "List" : "Chart"}
                  aria-pressed={mode === m}
                  className={cn("flex h-7 w-8 items-center justify-center rounded-[5px]", mode === m ? "bg-accent text-accent-ink" : "text-ink-3")}
                >
                  {m === "list" ? <List size={15} /> : <ChartArea size={15} />}
                </button>
              ))}
            </div>
          </div>
          {mode === "list" ? (
            <ul className="space-y-2">
              {prices.map((p) => {
                const b = bookMeta(adapter.books, p.book);
                const delta = p.line - p.openLine;
                return (
                  <li key={p.book} className="rounded-md border border-line bg-card-2 px-3 py-3">
                    <div className="flex items-center gap-2.5">
                      <BookBadge code={b.code} name={b.name} size={22} />
                      <span className="flex-1 text-sm text-ink">{b.name}</span>
                      {delta !== 0 && (
                        <span className={cn("inline-flex items-center gap-0.5 text-xs", delta > 0 ? "text-pos" : "text-neg")}>
                          {delta > 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                          <Num>{formatLine(Math.abs(delta))}</Num>
                        </span>
                      )}
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <div className="label">Opened · {timeOnly(p.openedAt, tz)}</div>
                        <div className="mt-1 flex items-baseline gap-2 text-ink-2">
                          {!yes && <span className="text-base text-ink"><Num>{formatLine(p.openLine)}</Num></span>}
                          <span><span className="text-ink-3">{yes ? "Y" : "O"}</span> <Num>{formatOdds(p.openOver, fmt)}</Num></span>
                          <span><span className="text-ink-3">{yes ? "N" : "U"}</span> <Num>{formatOdds(p.openUnder, fmt)}</Num></span>
                        </div>
                      </div>
                      <div>
                        <div className="label">Now · {timeOnly(p.updatedAt, tz)}</div>
                        <div className="mt-1 flex items-baseline gap-2">
                          {!yes && <span className="text-base text-ink"><Num>{formatLine(p.line)}</Num></span>}
                          <span className="text-pos"><span className="text-ink-3">{yes ? "Y" : "O"}</span> <Num>{formatOdds(p.over, fmt)}</Num></span>
                          <span className="text-neg"><span className="text-ink-3">{yes ? "N" : "U"}</span> <Num>{formatOdds(p.under, fmt)}</Num></span>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : history.data ? (
            <LineChart snaps={history.data.filter((s) => book === "all" || s.book === book)} yes={yes} />
          ) : (
            <Skeleton className="h-48" />
          )}
        </div>
      ) : history.data ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[11px] text-ink-3">
                <th className="px-4 py-2.5">Time</th>
                <th className="px-2 py-2.5">Book</th>
                {!yes && <th className="px-2 py-2.5 text-right">Line</th>}
                <th className="px-2 py-2.5 text-right">{yes ? "Yes" : "Over"}</th>
                <th className="px-4 py-2.5 text-right">{yes ? "No" : "Under"}</th>
              </tr>
            </thead>
            <tbody>
              {history.data
                .filter((s) => book === "all" || s.book === book)
                .slice()
                .reverse()
                .map((s, i) => {
                  const b = bookMeta(adapter.books, s.book);
                  return (
                    <tr key={i} className="border-b border-line last:border-b-0">
                      <td className="px-4 py-2.5 text-ink-3">{shortDate(s.at, tz)} {timeOnly(s.at, tz)}</td>
                      <td className="px-2 py-2.5"><span className="inline-flex items-center gap-2 text-ink-2"><BookBadge code={b.code} name={b.name} size={18} />{b.name}</span></td>
                      {!yes && <td className="px-2 py-2.5 text-right text-ink"><Num>{formatLine(s.line)}</Num></td>}
                      <td className="px-2 py-2.5 text-right text-ink-2"><Num>{formatOdds(s.over, fmt)}</Num></td>
                      <td className="px-4 py-2.5 text-right text-ink-2"><Num>{formatOdds(s.under, fmt)}</Num></td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      ) : (
        <Skeleton className="m-4 h-48" />
      )}
    </Card>
  );
}

function MovementHeadline({ prop, book }: { prop: Prop; book: string }) {
  const p = book === "all" ? prop.prices.find((x) => x.line === prop.line) ?? prop.prices[0] : prop.prices.find((x) => x.book === book)!;
  const delta = p.line - p.openLine;
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-xl text-ink"><Num>{formatLine(p.line)}</Num></span>
      <span className="text-sm text-ink-3">
        {delta === 0 ? "No line change" : `${delta > 0 ? "Up" : "Down"} ${formatLine(Math.abs(delta))} from open`}
      </span>
    </div>
  );
}

/** Stepped line (or over price for yes/no markets) over time, one series per book. */
function LineChart({ snaps, yes }: { snaps: LineSnapshot[]; yes: boolean }) {
  const adapter = useAdapter();
  const tz = useTimeZone();
  const [hover, setHover] = useState<string | null>(null);
  const series = useMemo(() => {
    const m = new Map<string, LineSnapshot[]>();
    for (const s of snaps) m.set(s.book, [...(m.get(s.book) ?? []), s]);
    return [...m.entries()];
  }, [snaps]);
  if (!snaps.length) return null;
  const val = (s: LineSnapshot) => (yes ? s.over : s.line);
  const t0 = Date.parse(snaps[0].at);
  const t1 = Date.parse(snaps[snaps.length - 1].at);
  const vals = snaps.map(val);
  const lo = Math.min(...vals) - (yes ? 0.1 : 0.5);
  const hi = Math.max(...vals) + (yes ? 0.1 : 0.5);
  const W = 560, H = 200, P = { l: 36, r: 12, t: 12, b: 24 };
  const x = (t: number) => P.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - (v - lo) / Math.max(0.01, hi - lo)) * (H - P.t - P.b);
  const ticks = yes ? [lo + 0.1, (lo + hi) / 2, hi - 0.1] : Array.from(new Set(vals)).sort((a, b) => a - b);

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Line movement chart">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={P.l - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--text-3)">{yes ? v.toFixed(2) : formatLine(v)}</text>
          </g>
        ))}
        <text x={P.l} y={H - 6} fontSize="11" fill="var(--text-3)">{timeOnly(snaps[0].at, tz)}</text>
        <text x={W - P.r} y={H - 6} fontSize="11" fill="var(--text-3)" textAnchor="end">{timeOnly(snaps[snaps.length - 1].at, tz)}</text>
        {series.map(([book, list]) => {
          const active = hover === null || hover === book;
          let d = "";
          list.forEach((s, i) => {
            const X = x(Date.parse(s.at));
            const Y = y(val(s));
            d += i === 0 ? `M${X},${Y}` : `H${X}V${Y}`;
          });
          d += `H${W - P.r}`;
          return (
            <path
              key={book}
              d={d}
              fill="none"
              stroke={hover === book ? "var(--accent)" : "var(--text-2)"}
              strokeOpacity={active ? 1 : 0.2}
              strokeWidth={hover === book ? 2.5 : 1.5}
              style={{ transition: "stroke-opacity 150ms" }}
            />
          );
        })}
      </svg>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {series.map(([book]) => {
          const b = bookMeta(adapter.books, book);
          return (
            <button
              key={book}
              onMouseEnter={() => setHover(book)}
              onMouseLeave={() => setHover(null)}
              onClick={() => setHover((h) => (h === book ? null : book))}
              className={cn("inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs", hover === book ? "border-accent text-ink" : "border-line text-ink-3")}
            >
              <BookBadge code={b.code} name={b.name} size={16} /> {b.name}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-ink-3">{yes ? "Showing the Yes price over time." : "Showing the line over time."} Tap a book to highlight it.</p>
    </div>
  );
}
