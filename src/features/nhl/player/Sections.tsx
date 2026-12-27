import { useMemo, useState } from "react";
import { Num, PANEL } from "@/components/ui";
import { TeamLogo } from "@/components/media";
import { cn } from "@/lib/cn";
import { dayMonth, formatLine } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import { REST, applyFilter, summarise, tierOf, type Game } from "@/data/nhl/analysis";
import { Face, injLabel, isOut } from "../common";
import { useNv } from "./view";
import { NhlBoxSheet } from "../BoxSheet";

const pct = (h: number, n: number) => (n ? Math.round((h / n) * 100) : null);
const tone = (r: number | null) => (r == null ? "text-ink-3" : r >= 60 ? "text-pos" : r <= 40 ? "text-neg" : "text-ink");
const dec = (k: string) => (k === "toi" || k === "saves" ? 1 : 2);

/** Hit rate and average at the current line, split by where, when and against whom. */
export function Splits() {
  const v = useNv();
  const games = v.pool;
  const rows = useMemo(() => {
    const k = v.stat.key;
    const row = (label: string, gs: Game[]) => {
      const s = summarise(gs.map((g) => g.stats[k]), v.line);
      const h = v.side === "over" ? s.hits : s.n - s.hits;
      return { label, n: s.n, avg: s.avg, rate: pct(h, s.n) };
    };
    const tier = (t: string) => games.filter((g) => { const d = v.def(g.opp); return d && tierOf(d.rank, d.n) === t; });
    const toiMed = games.map((g) => g.toi).sort((a, b) => a - b)[Math.floor(games.length / 2)] ?? 0;
    return [
      [row("All games", games)],
      [row("Home", games.filter((g) => g.home)), row("Away", games.filter((g) => !g.home))],
      REST.map((r) => row(r.label, games.filter((g) => g.rest != null && r.test(g.rest)))),
      [row("Won", games.filter((g) => g.result === "W")), row("Lost in OT", games.filter((g) => g.result === "O")), row("Lost", games.filter((g) => g.result === "L"))],
      v.goalie ? [] : [row(`${toiMed.toFixed(0)}+ min`, games.filter((g) => g.toi >= toiMed)), row(`Under ${toiMed.toFixed(0)} min`, games.filter((g) => g.toi < toiMed))],
      [row("v tough defences", tier("tough")), row("v average defences", tier("middle")), row("v easier defences", tier("soft"))],
    ].map((grp) => grp.filter((r) => r.n > 0)).filter((g) => g.length);
  }, [games, v]);
  return (
    <section className={PANEL}>
      <header className="flex items-baseline justify-between gap-2 border-b border-line px-3.5 py-2.5">
        <h2 className="text-sm text-ink">Splits</h2>
        <span className="text-[11px] text-ink-3">{v.stat.yes ? `${v.stat.label}: ${v.side === "over" ? "yes" : "no"}` : <>{v.side === "over" ? "Over" : "Under"} <Num>{formatLine(v.line)}</Num> {v.stat.short}</>} · {v.filter.range === "szn" ? "season" : v.filter.range.toUpperCase()}</span>
      </header>
      <div className="grid grid-cols-[1fr_auto_auto_70px] items-center gap-x-3 px-3.5 pt-2 pb-1 text-[10px] text-ink-3">
        <span /> <span className="text-right">GP</span> <span className="text-right">Avg</span> <span className="text-right">Hit</span>
      </div>
      {rows.map((grp, i) => (
        <div key={i} className="border-t border-line first-of-type:border-t-0">
          {grp.map((r) => (
            <div key={r.label} className="grid grid-cols-[1fr_auto_auto_70px] items-center gap-x-3 px-3.5 py-1.5 text-sm">
              <span className="truncate text-ink-2">{r.label}</span>
              <span className="text-right text-xs text-ink-3"><Num>{String(r.n)}</Num></span>
              <span className="text-right text-xs text-ink"><Num>{r.avg.toFixed(dec(v.stat.key))}</Num></span>
              <span className="flex items-center justify-end gap-1.5">
                <span className="hidden h-1.5 w-8 overflow-hidden rounded-full bg-card-3 sm:block"><span className={cn("block h-full", r.rate != null && r.rate >= 50 ? "bg-pos" : "bg-neg")} style={{ width: `${r.rate ?? 0}%` }} /></span>
                <span className={cn("text-right text-xs", tone(r.rate))}><Num>{r.rate == null ? "-" : `${r.rate}%`}</Num></span>
              </span>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

/** Injured teammates and opponents: his numbers with and without each one. Tap Without to chart only those games. */
export function TeamNews() {
  const v = useNv();
  const out = (team: number | null) => (team == null ? [] : [...(v.w.squad.get(team) ?? [])]
    .map((id) => v.w.players.get(id))
    .filter((p): p is NonNullable<typeof p> => !!p?.inj && p.team === team && p.id !== v.pid)
    .map((p) => ({ p, toi: (v.w.skates.get(p.id) ?? []).filter((a) => a.team === team).reduce((s, a) => s + a.toi, 0) + (v.w.goalieGames.get(p.id) ?? []).reduce((s, a) => s + a.toi, 0) }))
    .sort((a, b) => b.toi - a.toi));
  const mine = out(v.team);
  const theirs = out(v.nextOpp);
  if (!mine.length && !theirs.length) return null;
  const k = v.stat.key;
  const impact = (id: number) => {
    const base = applyFilter(v.all, { ...v.filter, with: [], without: [] }, v.ctx).games;
    const wo = base.filter((g) => !g.mates.has(id) && g.t >= v.ctx.since(id));
    const wi = base.filter((g) => g.mates.has(id));
    const s = (gs: Game[]) => summarise(gs.map((g) => g.stats[k]), v.line);
    return { w: s(wi), wo: s(wo) };
  };
  return (
    <section className={PANEL}>
      <header className="border-b border-line px-3.5 py-2.5">
        <h2 className="text-sm text-ink">Injuries: with and without</h2>
        <p className="text-[11px] text-ink-3">His {v.stat.label.toLowerCase()} a game when each one dressed or missed out.</p>
      </header>
      {mine.length > 0 && (
        <ul className="divide-y divide-line">
          {mine.slice(0, 8).map(({ p }) => {
            const im = impact(p.id);
            return (
              <li key={p.id} className="flex items-center gap-2.5 px-3.5 py-2">
                <Face w={v.w} id={p.id} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-ink">{p.short} <span className="text-[10px] text-ink-3">{p.pos}</span></div>
                  <div className={cn("truncate text-[11px]", isOut(p.inj) ? "text-neg" : "text-yellow")}>{injLabel(p.inj!)}</div>
                </div>
                <div className="text-right text-[11px] leading-tight text-ink-3">
                  <div>with <Num className="text-ink">{im.w.n ? im.w.avg.toFixed(dec(k)) : "-"}</Num> <span>({im.w.n})</span></div>
                  <div>without <Num className={cn(im.wo.n && im.w.n ? (im.wo.avg > im.w.avg ? "text-pos" : "text-neg") : "text-ink")}>{im.wo.n ? im.wo.avg.toFixed(dec(k)) : "-"}</Num> <span>({im.wo.n})</span></div>
                </div>
                <span className="flex shrink-0 overflow-hidden rounded-[6px] border border-line-2 text-[11px]" role="group" aria-label="With or without">
                  {(["with", "without"] as const).map((k) => {
                    const sel = v.filter[k].includes(p.id);
                    const other = k === "with" ? "without" : "with";
                    return (
                      <button key={k}
                        onClick={() => v.patch({ [k]: sel ? v.filter[k].filter((x) => x !== p.id) : [...v.filter[k], p.id], [other]: v.filter[other].filter((x) => x !== p.id) })}
                        disabled={k === "with" ? !im.w.n : !im.wo.n}
                        aria-pressed={sel}
                        className={cn("h-7 px-2 disabled:opacity-30", k === "without" && "border-l border-line-2", sel ? "bg-accent-soft text-accent" : "text-ink-2 hover:text-ink")}
                      >
                        {k === "with" ? "With" : "Without"}
                      </button>
                    );
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {theirs.length > 0 && v.nextOpp != null && (
        <div className="border-t border-line px-3.5 py-2.5">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs text-ink-3"><TeamLogo team={v.asTeam(v.nextOpp)} size={14} /> {v.asTeam(v.nextOpp).name} missing</div>
          <div className="flex flex-wrap gap-1.5">
            {theirs.slice(0, 10).map(({ p }) => (
              <span key={p.id} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line-2 pr-2.5 pl-0.5 text-[11px] text-ink-2" title={injLabel(p.inj!)}>
                <Face w={v.w} id={p.id} size={22} /> {p.short} <span className="text-ink-3">{p.pos}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** Every filtered game, newest first, with the stat on screen highlighted. */
export function GameLog() {
  const v = useNv();
  const [open, setOpen] = useState<Game | null>(null);
  const tz = useTimeZone();
  const cols: { k: keyof Game["stats"]; h: string; d?: number }[] = v.goalie
    ? [{ k: "sa", h: "SA" }, { k: "saves", h: "SV" }, { k: "ga", h: "GA" }, { k: "toi", h: "TOI", d: 1 }]
    : [
      { k: "toi", h: "TOI", d: 1 }, { k: "goals", h: "G" }, { k: "assists", h: "A" }, { k: "points", h: "P" }, { k: "sog", h: "SOG" },
      { k: "ppp", h: "PPP" }, { k: "hits", h: "HIT" }, { k: "blocks", h: "BLK" }, { k: "pm", h: "+/-" }, { k: "pim", h: "PIM" },
      ...(v.pos === "C" ? [{ k: "fow" as const, h: "FOW" }] : []),
    ];
  return (
    <section className={PANEL}>
      <header className="border-b border-line px-3.5 py-2.5"><h2 className="text-sm text-ink">Game log</h2></header>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-line text-[10px] text-ink-3">
              <th className="sticky left-0 bg-card py-2 pr-2 pl-3.5 text-left font-normal">Game</th>
              {cols.map((c) => <th key={c.k} className={cn("px-1.5 text-right font-normal", c.k === v.stat.key && "text-accent")}>{c.h}</th>)}
            </tr>
          </thead>
          <tbody>
            {v.games.map((g) => (
              <tr key={g.game} onClick={() => setOpen(g)} className="group cursor-pointer border-b border-line last:border-b-0 hover:bg-card-2">
                <td className="sticky left-0 bg-card py-1.5 pr-2 pl-3.5 group-hover:bg-card-2">
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-10 text-ink-3"><Num>{dayMonth(new Date(g.t * 1000).toISOString(), tz)}</Num></span>
                    <span className="w-3 text-ink-3">{g.home ? "v" : "@"}</span>
                    <TeamLogo team={v.asTeam(g.opp)} size={14} />
                    <span className="w-8 text-ink-2">{v.asTeam(g.opp).abbr}</span>
                    <span className={cn("rounded-[3px] px-1 text-[10px]", g.result === "W" ? "bg-pos-soft text-pos" : g.result === "L" ? "bg-neg-soft text-neg" : "bg-yellow-soft text-yellow")}>{g.result} {g.gf}-{g.ga}</span>
                    {g.rest === 0 && <span className="rounded-[3px] bg-card-3 px-1 text-[9px] text-ink-3">B2B</span>}
                  </span>
                </td>
                {cols.map((c) => {
                  const val = g.stats[c.k];
                  const hit = c.k === v.stat.key ? (val > v.line ? "text-pos" : "text-neg") : val ? "text-ink" : "text-ink-3";
                  return <td key={c.k} className={cn("px-1.5 text-right", hit, c.k === v.stat.key && "bg-card-2")}><Num>{c.d ? val.toFixed(c.d) : c.k === "pm" && val > 0 ? `+${val}` : String(val)}</Num></td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-3.5 py-2 text-[10px] text-ink-3">O is an overtime or shootout loss. B2B: second night of a back-to-back. Tap a game for the box score.</p>
      {open && <NhlBoxSheet w={v.w} gameId={open.game} team={open.team} highlight={v.pid} onClose={() => setOpen(null)} />}
    </section>
  );
}
