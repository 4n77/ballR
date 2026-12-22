import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Empty, IconButton, Num, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { ordinal, tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { MarketGroup, MatchModel } from "@/data/soccer/markets";
import { leagueLogo, type SoccerWorld } from "@/data/soccer/world";
import type { PlayerStatKey, RawFixture } from "@/data/soccer/types";
import { useLiveList } from "@/data/soccer/live";
import { Crest, clubName, modelFor, useOdds, useSoccer } from "./common";
import { FormTab, NewsTab, Overview } from "./match/Overview";
import { Markets } from "./match/Markets";
import { Players } from "./match/Players";
import { LiveDot, LiveTab } from "./match/Live";
import { Lineups } from "./match/Lineups";
import { AWAY_C, HOME_C, pctS } from "./match/parts";

type Tab = "overview" | "markets" | "players" | "lineups" | "news" | "form" | "live";
type TableRow = [number, number, number, number, number, number, number, number, number, number, number, string];

export function MatchPage() {
  const { id } = useParams();
  const { data: w, loading, error } = useSoccer();
  const [q, setQ] = useSearchParams();
  const nav = useNavigate();
  const tz = useTimeZone();
  const live = useLiveList();
  const f = w?.fixture.get(Number(id));
  const state = f ? live.data?.get(f.id) : undefined;
  const isLive = !!state?.live;
  const tab = (q.get("tab") as Tab) ?? (isLive ? "live" : "overview");
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(q);
    for (const [k, v] of Object.entries(patch)) { if (v == null) next.delete(k); else next.set(k, v); }
    setQ(next, { replace: true });
  };

  if (error) return <Empty title="Couldn't load soccer" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-32" /><Skeleton className="h-96" /></div>;
  if (!f) return <Empty title="Match not found" body="It may have finished. Fixtures cover the next two weeks." />;

  const m = modelFor(w, f);
  const league = w.league.get(f.l);
  const pos = (t: number) => w.standings[f.l]?.find((r) => r[0] === t);

  return (
    <div className="mx-auto max-w-5xl pb-6">
      <div className="flex items-center gap-2 px-2 pt-2">
        <IconButton label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}><ArrowLeft size={18} /></IconButton>
        <img src={leagueLogo(f.l)} alt="" className="h-5 w-5 rounded-full bg-white object-contain p-0.5" />
        <span className="truncate text-xs text-ink-3">{league?.name}{f.round ? ` · ${f.round.replace(/^Regular season · /, "")}` : ""}</span>
      </div>

      <header className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 px-4 pt-2 pb-3">
        <TeamHead w={w} id={f.h} color={HOME_C} row={pos(f.h)} />
        <div className="flex flex-col items-center gap-1 pt-3 text-center">
          {isLive ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-xs text-neg"><LiveDot /> <Num>{`${state!.minute}'`}</Num></span>
              <Num className="text-3xl text-ink">{`${state!.score[0]} - ${state!.score[1]}`}</Num>
            </>
          ) : (
            <>
              <span className="text-xs text-ink-2">{tipOff(new Date(f.t * 1000).toISOString(), tz)}</span>
              <span className="text-[10px] text-ink-3">Expected goals</span>
              <span className="text-xl text-ink"><Num>{m.lh.toFixed(1)}</Num><span className="px-1 text-ink-3">-</span><Num>{m.la.toFixed(1)}</Num></span>
            </>
          )}
        </div>
        <TeamHead w={w} id={f.a} color={AWAY_C} row={pos(f.a)} />
      </header>

      <WinBar w={w} f={f} m={m} />

      <div className="no-scrollbar mx-3 mb-3 flex gap-1.5 overflow-x-auto">
        {(["overview", "markets", "players", "lineups", "news", "form", "live"] as Tab[]).map((t) => (
          <button key={t} onClick={() => set({ tab: t })} aria-pressed={tab === t}
            className={cn(
              "inline-flex h-10 shrink-0 items-center sm:min-w-0 sm:flex-1 justify-center gap-1.5 rounded-lg border px-1.5 text-xs whitespace-nowrap transition-colors sm:px-2 sm:text-sm",
              tab === t ? (t === "live" ? "border-neg bg-neg-soft text-neg" : "border-accent bg-accent-soft text-accent") : t === "live" && isLive ? "border-neg/60 bg-card text-neg" : "border-line bg-card text-ink-2 hover:border-line-2",
            )}>
            {t === "live" && isLive && <LiveDot />}
            <span className="sm:hidden">{{ overview: "Overview", markets: "Markets", players: "Props", lineups: "Lineups", news: "Team news", form: "Form", live: "Live" }[t]}</span>
            <span className="hidden sm:inline">{{ overview: "Overview", markets: "Match markets", players: "Player props", lineups: "Lineups", news: "Team news", form: "Form and H2H", live: "Live" }[t]}</span>
          </button>
        ))}
      </div>

      {tab === "overview" && <Overview w={w} f={f} m={m} onTab={(t) => { set({ tab: t }); window.scrollTo({ top: 0 }); }} />}
      {tab === "news" && <NewsTab w={w} f={f} />}
      {tab === "form" && <FormTab w={w} f={f} />}
      {tab === "markets" && <Markets w={w} f={f} m={m} group={q.get("m") === "all" ? null : ((q.get("m") as MarketGroup) ?? "Result")} onGroup={(g) => set({ m: g ?? "all" })} />}
      {tab === "players" && <Players w={w} f={f} stat={(q.get("stat") as PlayerStatKey) ?? "goals"} line={q.get("line") ? Number(q.get("line")) : null} sel={q.get("p") ? Number(q.get("p")) : null} onPick={(s, l) => set({ stat: s, line: l == null ? null : String(l) })} onSel={(p) => set({ p: String(p) })} />}
      {tab === "lineups" && <Lineups w={w} f={f} />}
      {tab === "live" && <LiveTab w={w} f={f} m={m} />}
    </div>
  );
}

function TeamHead({ w, id, color, row }: { w: SoccerWorld; id: number; color: string; row?: TableRow }) {
  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <span className="rounded-full p-1.5" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)` }}><Crest w={w} id={id} size={48} /></span>
      <span className="text-base leading-tight text-ink">{clubName(w.teams.get(id)?.name ?? "")}</span>
      {row && (
        <span className="flex flex-col items-center gap-1">
          <span className="text-[11px] text-ink-3"><Num>{`${ordinal(row[1])} · ${row[8]} pts`}</Num></span>
          <span className="flex gap-0.5">
            {row[11].split("").slice(-5).map((r, i) => (
              <span key={i} className={cn("flex h-4 w-4 items-center justify-center rounded-[3px] text-[9px]", r === "W" ? "bg-pos-soft text-pos" : r === "L" ? "bg-neg-soft text-neg" : "bg-card-3 text-ink-2")}>{r}</span>
            ))}
          </span>
        </span>
      )}
    </div>
  );
}

/** Win, draw, win as one bar: the model's chances, and the best real price under each. */
function WinBar({ w, f, m }: { w: SoccerWorld; f: RawFixture; m: MatchModel }) {
  const odds = useOdds();
  const o = m.markets.find((x) => x.id === "1x2")?.outcomes ?? [];
  const cols = [HOME_C, "var(--text-3)", AWAY_C];
  const names = [clubName(w.teams.get(f.h)?.name ?? ""), "Draw", clubName(w.teams.get(f.a)?.name ?? "")];
  return (
    <section className="mx-3 mb-3 rounded-xl border border-line bg-card p-3">
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        {o.map((x, i) => <span key={x.key} style={{ width: `${x.p * 100}%`, background: cols[i] }} />)}
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-2">
        {o.map((x, i) => (
          <div key={x.key} className={cn("min-w-0", i === 1 ? "text-center" : i === 2 ? "text-right" : "")}>
            <div className="truncate text-[11px] text-ink-3">{names[i]}</div>
            <span className="text-lg leading-tight" style={{ color: i === 1 ? "var(--text)" : cols[i] }}><Num>{pctS(x.p)}</Num></span>
            <div className="text-[11px] text-ink-3">
              {x.book ? <>best <Num className={x.book.best > x.fair ? "text-pos" : "text-ink"}>{odds(x.book.best)}</Num></> : <>fair <Num>{odds(x.fair)}</Num></>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
