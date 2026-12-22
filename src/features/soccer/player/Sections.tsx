import { useMemo, useState } from "react";
import { Num, PANEL } from "@/components/ui";
import { TeamLogo } from "@/components/media";
import { cn } from "@/lib/cn";
import { dayMonth, formatLine } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import { EUROPE, NIGHT_FROM, REST, applyFilter, summarise, tierOf, type Game } from "@/data/soccer/analysis";
import { Face } from "../common";
import { useSv } from "./view";
import { SoccerBoxSheet } from "../BoxSheet";

const pct = (h: number, n: number) => (n ? Math.round((h / n) * 100) : null);
const tone = (r: number | null) => (r == null ? "text-ink-3" : r >= 60 ? "text-pos" : r <= 40 ? "text-neg" : "text-ink");

/** Hit rate and average at the current line, split by where, when and against whom. */
export function Splits() {
  const v = useSv();
  const games = v.pool;
  const rows = useMemo(() => {
    const k = v.stat.key;
    const row = (label: string, gs: Game[]) => {
      const s = summarise(gs.map((g) => g.stats[k]), v.line);
      const h = v.side === "over" ? s.hits : s.n - s.hits;
      return { label, n: s.n, avg: s.avg, rate: pct(h, s.n), h };
    };
    const tier = (t: string) => games.filter((g) => { const d = v.def(g.opp, g.league); return d && tierOf(d.rank, d.n) === t; });
    return [
      [row("All games", games)],
      [row("Home", games.filter((g) => g.home)), row("Away", games.filter((g) => !g.home))],
      [row("Started", games.filter((g) => g.started)), row("Off the bench", games.filter((g) => !g.started))],
      REST.map((r) => row(`${r.label} rest`, games.filter((g) => g.rest != null && r.test(g.rest)))),
      [row("Day kick-off", games.filter((g) => g.hour < NIGHT_FROM)), row("Night kick-off", games.filter((g) => g.hour >= NIGHT_FROM))],
      [row("League", games.filter((g) => !EUROPE.has(g.league))), row("Europe", games.filter((g) => EUROPE.has(g.league)))],
      [row("Won", games.filter((g) => g.result === "W")), row("Drew", games.filter((g) => g.result === "D")), row("Lost", games.filter((g) => g.result === "L"))],
      [row("v tough defences", tier("tough")), row("v middle", tier("middle")), row("v soft defences", tier("soft"))],
    ].map((grp) => grp.filter((r) => r.n > 0)).filter((g) => g.length);
  }, [games, v]);
  const side = v.side === "over" ? "Over" : "Under";
  return (
    <section className={PANEL}>
      <header className="flex items-baseline justify-between gap-2 border-b border-line px-3.5 py-2.5">
        <h2 className="text-sm text-ink">Splits</h2>
        <span className="text-[11px] text-ink-3">{side} <Num>{formatLine(v.line)}</Num> {v.stat.short} · {v.filter.range === "szn" ? "season" : v.filter.range.toUpperCase()}</span>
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
              <span className="text-right text-xs text-ink"><Num>{r.avg.toFixed(2)}</Num></span>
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

/**
 * Injuries at his club and the opponent's: who is out, and what his numbers look like when each
 * missing teammate did not play. Tap Without to chart only those games.
 */
export function TeamNews() {
  const v = useSv();
  const out = (team: number | null) => (team == null ? [] : [...(v.w.squad.get(team) ?? [])]
    .map((id) => v.w.players.get(id))
    .filter((p): p is NonNullable<typeof p> => !!p?.inj && p.team === team)
    .map((p) => {
      const mins = (v.w.apps.get(p.id) ?? []).filter((a) => a.team === team).reduce((s, a) => s + a.min, 0);
      return { p, mins };
    })
    .sort((a, b) => b.mins - a.mins));
  const mine = out(v.team);
  const theirs = out(v.nextOpp);
  if (!mine.length && !theirs.length) return null;
  const k = v.stat.key;
  const impact = (id: number) => {
    const base = applyFilter(v.all, { ...v.filter, with: [], without: [] }, v.ctx).games;
    const wo = base.filter((g) => !g.mates.has(id) && g.t >= v.ctx.since(id));
    const w = base.filter((g) => g.mates.has(id));
    const s = (gs: Game[]) => summarise(gs.map((g) => g.stats[k]), v.line);
    return { w: s(w), wo: s(wo) };
  };
  return (
    <section className={PANEL}>
      <header className="border-b border-line px-3.5 py-2.5">
        <h2 className="text-sm text-ink">Injuries</h2>
        <p className="text-[11px] text-ink-3">With and without: his {v.stat.label.toLowerCase()} per game when each one played or missed out.</p>
      </header>
      {mine.length > 0 && (
        <ul className="divide-y divide-line">
          {mine.slice(0, 8).map(({ p, mins }) => {
            const im = impact(p.id);
            return (
              <li key={p.id} className="flex items-center gap-2.5 px-3.5 py-2">
                <Face w={v.w} id={p.id} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-ink">{p.short}</div>
                  <div className="truncate text-[11px] text-neg">{label(p.inj!)}</div>
                </div>
                <div className="text-right text-[11px] leading-tight text-ink-3">
                  <div>with <Num className="text-ink">{im.w.n ? im.w.avg.toFixed(2) : "-"}</Num> <span>({im.w.n})</span></div>
                  <div>without <Num className={cn(im.wo.n && im.w.n ? (im.wo.avg > im.w.avg ? "text-pos" : "text-neg") : "text-ink")}>{im.wo.n ? im.wo.avg.toFixed(2) : "-"}</Num> <span>({im.wo.n})</span></div>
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
                <span className="sr-only">{mins} minutes this season</span>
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
              <span key={p.id} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line-2 pr-2.5 pl-0.5 text-[11px] text-ink-2" title={label(p.inj!)}>
                <Face w={v.w} id={p.id} size={22} /> {p.short} <span className="text-ink-3">{p.pos}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

const tidy = (x: string) => { const t = x.replace(/_/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };
export const label = (inj: [string, string | null, string | null]) =>
  `${tidy(inj[0])}${inj[1] ? `: ${tidy(inj[1]).toLowerCase()}` : ""}${inj[2] ? `, back ${new Date(inj[2]).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}` : ""}`;

/** Every filtered game, newest first, with the stat on screen highlighted. */
export function GameLog() {
  const v = useSv();
  const [open, setOpen] = useState<Game | null>(null);
  const tz = useTimeZone();
  const cols: { k: keyof Game["stats"]; h: string; d?: number }[] = [
    { k: "goals", h: "G" }, { k: "assists", h: "A" }, { k: "shots", h: "SH" }, { k: "sot", h: "SOT" }, { k: "xg", h: "xG", d: 2 },
    { k: "fouls", h: "FLS" }, { k: "fouled", h: "FLD" }, { k: "tackles", h: "TKL" }, { k: "yellow", h: "YC" },
    ...(v.pos === "G" ? [{ k: "saves" as const, h: "SV" }] : []),
  ];
  return (
    <section className={PANEL}>
      <header className="border-b border-line px-3.5 py-2.5"><h2 className="text-sm text-ink">Game log</h2></header>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-line text-[10px] text-ink-3">
              <th className="sticky left-0 bg-card py-2 pr-2 pl-3.5 text-left font-normal">Match</th>
              <th className="px-1.5 text-right font-normal">Min</th>
              {cols.map((c) => <th key={c.k} className={cn("px-1.5 text-right font-normal", c.k === v.stat.key && "text-accent")}>{c.h}</th>)}
            </tr>
          </thead>
          <tbody>
            {v.games.map((g) => (
              <tr key={g.match} onClick={() => setOpen(g)} className="group cursor-pointer border-b border-line last:border-b-0 hover:bg-card-2">
                <td className="sticky left-0 bg-card py-1.5 pr-2 pl-3.5 group-hover:bg-card-2">
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-10 text-ink-3"><Num>{dayMonth(new Date(g.t * 1000).toISOString(), tz)}</Num></span>
                    <span className="w-3 text-ink-3">{g.home ? "v" : "@"}</span>
                    <TeamLogo team={v.asTeam(g.opp)} size={14} />
                    <span className="w-8 text-ink-2">{v.asTeam(g.opp).abbr}</span>
                    <span className={cn("rounded-[3px] px-1 text-[10px]", g.result === "W" ? "bg-pos-soft text-pos" : g.result === "L" ? "bg-neg-soft text-neg" : "bg-card-3 text-ink-2")}>{g.result} {g.gf}-{g.gaa}</span>
                  </span>
                </td>
                <td className={cn("px-1.5 text-right", g.started ? "text-ink-2" : "text-warn")}><Num>{String(g.min)}</Num></td>
                {cols.map((c) => {
                  const val = g.stats[c.k];
                  const hit = c.k === v.stat.key ? (val > v.line ? "text-pos" : "text-neg") : val ? "text-ink" : "text-ink-3";
                  return <td key={c.k} className={cn("px-1.5 text-right", hit, c.k === v.stat.key && "bg-card-2")}><Num>{c.d ? val.toFixed(c.d) : String(val)}</Num></td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-3.5 py-2 text-[10px] text-ink-3">Minutes in orange were off the bench. Tap a match for both line-ups.</p>
      {open && <SoccerBoxSheet w={v.w} matchId={open.match} team={open.team} highlight={v.pid} onClose={() => setOpen(null)} />}
    </section>
  );
}
