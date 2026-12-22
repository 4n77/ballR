import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Users, Zap } from "lucide-react";
import { Empty, Num, PANEL, Segmented, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import { NHL_GROUPS, NHL_STATS, nhlEdges, type NhlGroup } from "@/data/nhl/model";
import type { NhlStat } from "@/data/nhl/types";
import { EdgeTag, useOdds } from "@/features/soccer/common";
import { ChanceBar } from "@/features/soccer/match/parts";
import { Crest, Face, fill, modelFor, nick, propsFor, useNhl } from "./common";

/** Priced markets across the week where the model beats the typical book, and the strongest player props. */
export function NhlEdges() {
  const { data: w, loading, error } = useNhl();
  const tz = useTimeZone();
  const odds = useOdds();
  const [view, setView] = useState<"edges" | "props">("edges");
  const [group, setGroup] = useState<NhlGroup | null>(null);
  const [min, setMin] = useState(0);
  const [stat, setStat] = useState<NhlStat>("points");
  const rows = useMemo(() => (w ? w.fixtures.filter((f) => f.t * 1000 > Date.now()).flatMap((f) => nhlEdges(modelFor(w, f)).map((e) => ({ f, ...e }))).sort((a, b) => b.o.ev! - a.o.ev!) : []), [w]);
  const def = NHL_STATS.find((s) => s.key === stat)!;
  const line = def.lines[def.key === "sog" || def.key === "saves" || def.key === "hits" || def.key === "fow" ? 1 : 0];
  // Next game per team only, so a player shows once.
  const props = useMemo(() => {
    if (!w) return [];
    const seen = new Set<number>();
    const out = [];
    for (const f of w.fixtures) {
      if (seen.has(f.h) || seen.has(f.a)) continue;
      seen.add(f.h); seen.add(f.a);
      for (const p of propsFor(w, f)) {
        if (p.stat !== stat) continue;
        const l = p.lines.find((x) => x.line === line)!;
        const hits = p.recent.filter((r) => r > line).length;
        out.push({ f, p, l, hits });
      }
    }
    return out.sort((a, b) => b.l.p - a.l.p).slice(0, 40);
  }, [w, stat, line]);
  const shown = rows.filter((r) => (group == null || r.market.group === group) && r.o.ev! >= min);

  if (error) return <Empty title="Couldn't load the NHL" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-10" /><Skeleton className="h-96" /></div>;

  return (
    <div className="space-y-3 px-3 pt-3 pb-6">
      <Segmented value={view} onChange={setView} options={[
        { value: "edges", label: <span className="inline-flex items-center gap-1.5"><Zap size={13} />Priced edges</span> },
        { value: "props", label: <span className="inline-flex items-center gap-1.5"><Users size={13} />Top props</span> },
      ]} />
      {view === "edges" ? (
        <>
          <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
            {[null, ...NHL_GROUPS.filter((g) => rows.some((r) => r.market.group === g))].map((g) => (
              <button key={g ?? "all"} onClick={() => setGroup(g)} className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", group === g ? "border-accent text-accent" : "border-line-2 text-ink-2")}>{g ?? "All markets"}</button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-ink-3">
            Edge at least
            {[0, 0.02, 0.05, 0.1].map((x) => (
              <button key={x} onClick={() => setMin(x)} className={cn("h-7 rounded-md border px-2", min === x ? "border-accent text-accent" : "border-line text-ink-2")}>{x ? `${x * 100}%` : "Any"}</button>
            ))}
          </div>
          <section className={PANEL}>
            {shown.length ? (
              <ul>
                {shown.slice(0, 150).map(({ f, market, o }) => (
                  <li key={`${f.id}-${market.id}-${o.key}`} className="border-b border-line last:border-b-0">
                    <Link to={`/nhl/match/${f.id}?tab=markets&m=${market.group}`} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-card-2">
                      <span className="flex -space-x-1.5"><Crest w={w} id={f.a} size={22} /><Crest w={w} id={f.h} size={22} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-ink">{fill(w, f, o.label)}</span>
                        <span className="block truncate text-xs text-ink-3">{market.title} · {nick(w, f.a)} @ {nick(w, f.h)} · {tipOff(new Date(f.t * 1000).toISOString(), tz)}</span>
                      </span>
                      <span className="text-right">
                        <Num className="block text-sm text-ink">{odds(o.book!.best)}</Num>
                        <span className="block max-w-[80px] truncate text-[10px] text-ink-3">{o.book!.by}</span>
                      </span>
                      <span className="w-11 text-right text-xs text-ink-2"><Num>{`${Math.round(o.p * 100)}%`}</Num></span>
                      <EdgeTag ev={o.ev!} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="px-4 py-6 text-center text-sm text-ink-3">Nothing clears that edge right now.</p>}
          </section>
          <p className="text-[11px] leading-snug text-ink-3">Edge is the expected return at the typical bookmaker's price, after their margin. This feed's books price the 60-minute result, draw no bet and 60-minute handicaps; totals, periods, specials and props are model only, on each game page.</p>
        </>
      ) : (
        <>
          <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
            {NHL_STATS.filter((s) => s.key !== "toi").map((s) => (
              <button key={s.key} onClick={() => setStat(s.key)} className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", stat === s.key ? "border-accent bg-accent-soft text-accent" : "border-line-2 text-ink-2")}>{s.label}</button>
            ))}
          </div>
          <section className={PANEL}>
            <header className="flex items-center justify-between border-b border-line px-3.5 py-2">
              <span className="text-sm text-ink">{def.label}{def.yes ? "" : ` ${Math.ceil(line)}+`} · next game</span>
              <span className="text-[10px] text-ink-3">L10 · chance · fair</span>
            </header>
            <ul>
              {props.map(({ f, p, l, hits }) => {
                const pl = w.players.get(p.player);
                const opp = p.team === f.h ? f.a : f.h;
                const hr = hits / (p.recent.length || 1);
                return (
                  <li key={`${f.id}-${p.player}`} className="border-b border-line last:border-b-0">
                    <Link to={`/nhl/player/${p.player}?stat=${stat}&line=${line}&f=${f.id}`} className="grid grid-cols-[1fr_40px_52px_48px] items-center gap-x-2 px-3.5 py-2 hover:bg-card-2">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Face w={w} id={p.player} team={p.team} size={34} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm text-ink">{pl?.short}</span>
                          <span className="flex items-center gap-1 text-[11px] text-ink-3">{p.team === f.h ? "v" : "@"} <Crest w={w} id={opp} size={13} /> {w.teams.get(opp)?.abbr} {def.yes ? null : <> · <Num>{p.mean.toFixed(2)}</Num> exp</>}</span>
                        </span>
                      </span>
                      <span className={cn("text-right text-xs", def.yes ? (hits ? "text-pos" : "text-ink-3") : hr >= 0.6 ? "text-pos" : hr <= 0.3 ? "text-neg" : "text-ink-2")}><Num>{`${hits}/${p.recent.length}`}</Num></span>
                      <span className="text-right leading-tight"><Num className="block text-sm text-ink">{`${Math.round(l.p * 100)}%`}</Num><ChanceBar p={l.p} className="mt-1 ml-auto w-10" /></span>
                      <span className="text-right text-xs text-ink-2"><Num>{odds(l.fair)}</Num></span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
          <p className="text-[11px] leading-snug text-ink-3">Model chances and fair prices for each team's next game. Bookmakers in this feed don't price player props: anything your bookie offers above fair is value.</p>
        </>
      )}
    </div>
  );
}
