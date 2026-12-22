import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Ambulance, ArrowLeft, BarChart3, History, Flame, LayoutGrid, ListChecks, Users } from "lucide-react";
import { Empty, IconButton, Num, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { ordinal, tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { NhlGroup, NhlModel } from "@/data/nhl/model";
import type { NhlWorld } from "@/data/nhl/world";
import type { NhlStat, RawFixture } from "@/data/nhl/types";
import { useOdds } from "@/features/soccer/common";
import { AWAY_C, HOME_C, pctS } from "@/features/soccer/match/parts";
import { Crest, modelFor, nick, useNhl } from "./common";
import { FormTab, NewsTab, Overview } from "./match/Overview";
import { Markets } from "./match/Markets";
import { Players } from "./match/Players";
import { LiveTab } from "./match/Live";
import { Lineups } from "./match/Lineup";

type Tab = "overview" | "markets" | "players" | "lineups" | "news" | "form" | "live";
const TABS: { key: Tab; short: string; long: string; icon: typeof BarChart3 }[] = [
  { key: "overview", short: "Overview", long: "Overview", icon: BarChart3 },
  { key: "markets", short: "Markets", long: "Game markets", icon: ListChecks },
  { key: "players", short: "Props", long: "Player props", icon: Users },
  { key: "lineups", short: "Lines", long: "Lineups", icon: LayoutGrid },
  { key: "news", short: "Injuries", long: "Injuries", icon: Ambulance },
  { key: "form", short: "Form", long: "Form and H2H", icon: History },
  { key: "live", short: "Scenarios", long: "Game states", icon: Flame },
];

export function NhlMatch() {
  const { id } = useParams();
  const { data: w, loading, error } = useNhl();
  const [q, setQ] = useSearchParams();
  const nav = useNavigate();
  const tz = useTimeZone();
  const f = w?.fixture.get(Number(id));
  const tab = (q.get("tab") as Tab) ?? "overview";
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(q);
    for (const [k, v] of Object.entries(patch)) { if (v == null) next.delete(k); else next.set(k, v); }
    setQ(next, { replace: true });
  };

  if (error) return <Empty title="Couldn't load the NHL" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-32" /><Skeleton className="h-96" /></div>;
  if (!f) return <Empty title="Game not found" body="It may have finished. Games cover the next seven days." />;

  const m = modelFor(w, f);
  const row = (t: number) => w.standings.find((r) => r[0] === t);

  return (
    <div className="mx-auto max-w-5xl pb-6">
      <div className="flex items-center gap-2 px-2 pt-2">
        <IconButton label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}><ArrowLeft size={18} /></IconButton>
        <span className="truncate text-xs text-ink-3">NHL{f.po ? " playoffs" : ""}{f.venue ? ` · ${f.venue}` : ""}</span>
      </div>
      <header className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 px-4 pt-2 pb-3">
        <TeamHead w={w} id={f.a} color={AWAY_C} row={row(f.a)} tag="Away" />
        <div className="flex flex-col items-center gap-1 pt-3 text-center">
          <span className="text-xs text-ink-2">{tipOff(new Date(f.t * 1000).toISOString(), tz)}</span>
          <span className="text-[10px] text-ink-3">Expected goals</span>
          <span className="text-xl text-ink"><Num>{m.la.toFixed(1)}</Num><span className="px-1 text-ink-3">-</span><Num>{m.lh.toFixed(1)}</Num></span>
          <span className="text-[10px] text-ink-3">OT <Num className="text-ink-2">{pctS(m.pOT)}</Num></span>
        </div>
        <TeamHead w={w} id={f.h} color={HOME_C} row={row(f.h)} tag="Home" />
      </header>
      <WinBar w={w} f={f} m={m} />
      <div className="no-scrollbar mx-3 mb-3 flex gap-1.5 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => set({ tab: t.key })} aria-pressed={tab === t.key}
            className={cn("inline-flex h-10 shrink-0 items-center sm:min-w-0 sm:flex-1 justify-center gap-1.5 rounded-lg border px-1.5 text-xs whitespace-nowrap sm:px-2 sm:text-sm transition-colors",
              tab === t.key ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>
            <t.icon size={14} className="hidden shrink-0 sm:block" />
            <span className="sm:hidden">{t.short}</span>
            <span className="hidden sm:inline">{t.long}</span>
          </button>
        ))}
      </div>
      {tab === "overview" && <Overview w={w} f={f} m={m} onTab={(t) => { set({ tab: t }); window.scrollTo({ top: 0 }); }} />}
      {tab === "news" && <NewsTab w={w} f={f} />}
      {tab === "form" && <FormTab w={w} f={f} />}
      {tab === "markets" && <Markets w={w} f={f} m={m} group={q.get("m") === "all" ? null : ((q.get("m") as NhlGroup) ?? "Result")} onGroup={(g) => set({ m: g ?? "all" })} />}
      {tab === "players" && <Players w={w} f={f} stat={(q.get("stat") as NhlStat) ?? "points"} line={q.get("line") ? Number(q.get("line")) : null} onPick={(s, l) => set({ stat: s, line: l == null ? null : String(l) })} />}
      {tab === "lineups" && <Lineups w={w} f={f} />}
      {tab === "live" && <LiveTab w={w} f={f} m={m} />}
    </div>
  );
}

type Row = NhlWorld["standings"][number];
function TeamHead({ w, id, color, row, tag }: { w: NhlWorld; id: number; color: string; row?: Row; tag: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <span className="rounded-full p-1.5" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)` }}><Crest w={w} id={id} size={52} /></span>
      <span className="text-base leading-tight text-ink">{nick(w, id)}</span>
      <span className="text-[10px] tracking-wider uppercase" style={{ color }}>{tag}</span>
      {row && (
        <span className="flex flex-col items-center gap-1">
          <span className="text-[11px] text-ink-3"><Num>{`${row[2]}-${row[3]}-${row[4]} · ${row[5]} pts`}</Num></span>
          <span className="text-[10px] text-ink-3"><Num>{`${ordinal(row[15])} ${w.teams.get(id)?.div ?? ""}`}</Num></span>
          <span className={cn("rounded-[3px] px-1.5 text-[10px]", row[12].startsWith("W") ? "bg-pos-soft text-pos" : row[12].startsWith("L") ? "bg-neg-soft text-neg" : "bg-card-3 text-ink-2")}>{row[12]}</span>
        </span>
      )}
    </div>
  );
}

/** Moneyline as a bar, and the 60-minute three-way with real prices under it. */
function WinBar({ w, f, m }: { w: NhlWorld; f: RawFixture; m: NhlModel }) {
  const odds = useOdds();
  const ml = m.markets.find((x) => x.id === "ml")!.outcomes;
  const tri = m.markets.find((x) => x.id === "1x2")!.outcomes;
  const pa = ml[1].p, ph = ml[0].p;
  return (
    <section className="mx-3 mb-3 rounded-xl border border-line bg-card p-3">
      <div className="mb-1.5 flex justify-between text-[11px] text-ink-3"><span>Win incl. overtime</span></div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        <span style={{ width: `${pa * 100}%`, background: AWAY_C }} />
        <span style={{ width: `${ph * 100}%`, background: HOME_C }} />
      </div>
      <div className="mt-1.5 flex justify-between">
        <span className="text-lg" style={{ color: AWAY_C }}><Num>{pctS(pa)}</Num></span>
        <span className="text-lg" style={{ color: HOME_C }}><Num>{pctS(ph)}</Num></span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 border-t border-line pt-2">
        {[tri[2], tri[1], tri[0]].map((x, i) => (
          <div key={x.key} className={cn("min-w-0", i === 1 ? "text-center" : i === 2 ? "text-right" : "")}>
            <div className="truncate text-[10px] text-ink-3">{i === 1 ? "Tied after 60" : `${w.teams.get(i === 0 ? f.a : f.h)?.abbr} in 60`}</div>
            <Num className="text-sm text-ink">{pctS(x.p)}</Num>
            <div className="text-[11px] text-ink-3">
              {x.book ? <>best <Num className={x.book.best > x.fair ? "text-pos" : "text-ink"}>{odds(x.book.best)}</Num></> : <>fair <Num>{odds(x.fair)}</Num></>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
