import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Ambulance, ChevronRight, Crosshair, Flame, Goal, History, Shield, Swords, Timer, Trophy } from "lucide-react";
import { Num, PANEL } from "@/components/ui";
import { cn } from "@/lib/cn";
import { dayMonth, ordinal } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import { history, type NhlModel, type NhlOutcome } from "@/data/nhl/model";
import { profiles } from "@/data/nhl/analysis";
import type { NhlWorld } from "@/data/nhl/world";
import type { RawFixture } from "@/data/nhl/types";
import { useOdds } from "@/features/soccer/common";
import { AWAY_C, ChanceBar, Compare, HOME_C, PanelHead, pctS } from "@/features/soccer/match/parts";
import { ImpactCard } from "@/features/common/ImpactCard";
import { nhlImpact } from "@/data/nhl/impact";
import { Crest, Face, injLabel, isOut, nick, propsFor } from "../common";
import { Rink } from "./Rink";
import { NhlBoxSheet } from "../BoxSheet";

export function Overview({ w, f, m, onTab }: { w: NhlWorld; f: RawFixture; m: NhlModel; onTab: (t: string) => void }) {
  return (
    <div className="space-y-3 px-3">
      <KeyTiles w={w} f={f} m={m} />
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="space-y-3 [&>*]:min-w-0">
          <Goalies w={w} f={f} />
          <TeamCompare w={w} f={f} />
        </div>
        <div className="space-y-3 [&>*]:min-w-0">
          <Periods w={w} f={f} />
          <NewsSummary w={w} f={f} onMore={() => onTab("news")} />
        </div>
      </div>
      <button onClick={() => onTab("form")} className={cn(PANEL, "flex w-full items-center justify-between px-3.5 py-3 text-left text-xs text-ink-2 hover:border-line-2 hover:text-ink")}>
        <span>Form, head to head, team leaders, shot map and standings</span><span className="text-ink-3">Form tab</span>
      </button>
    </div>
  );
}

/** Injuries with each team's results with and without the player. */
export function NewsTab({ w, f }: { w: NhlWorld; f: RawFixture }) {
  return <div className="px-3"><Injuries w={w} f={f} /></div>;
}

/** Recent form, head to head, leaders, the shot map and the division table. */
export function FormTab({ w, f }: { w: NhlWorld; f: RawFixture }) {
  return (
    <div className="space-y-3 px-3">
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="space-y-3 [&>*]:min-w-0"><Form w={w} f={f} /><H2H w={w} f={f} /></div>
        <div className="space-y-3 [&>*]:min-w-0"><Leaders w={w} f={f} /><Division w={w} f={f} /></div>
      </div>
      <Rink w={w} f={f} />
    </div>
  );
}

/** Who's out, key players first, with how the team did without them. */
function NewsSummary({ w, f, onMore }: { w: NhlWorld; f: RawFixture; onMore: () => void }) {
  const rank = { key: 0, rotation: 1, minor: 2 } as const;
  const sides = [f.a, f.h].map((team) => ({
    team,
    list: [...(w.squad.get(team) ?? [])].map((id) => w.players.get(id)!).filter((p) => p?.inj && p.team === team)
      .map((p) => ({ p, imp: nhlImpact(w, team, p.id) }))
      .sort((a, b) => (a.imp ? rank[a.imp.role.tier] : 3) - (b.imp ? rank[b.imp.role.tier] : 3) || (b.imp?.role.min ?? 0) - (a.imp?.role.min ?? 0)),
  }));
  return (
    <section className={PANEL}>
      <PanelHead title="Injuries" note="Who's out and how each team did without them." right={<Ambulance size={15} className="text-neg" />} />
      {sides.map(({ team, list }) => (
        <div key={team} className="border-b border-line px-3.5 py-2 last:border-b-0">
          <div className="mb-1 flex items-center gap-1.5 text-xs text-ink-2"><Crest w={w} id={team} size={14} />{nick(w, team)} <span className="text-ink-3">· {list.length} out</span></div>
          {list.length === 0 ? <p className="text-xs text-ink-3">None listed.</p> : (
            <ul className="space-y-1">
              {list.slice(0, 3).map(({ p, imp }) => {
                const dm = imp && imp.without.n && imp.role.tier !== "minor" ? imp.without.margin - imp.with.margin : null;
                return (
                  <li key={p.id} className="flex items-center gap-2 text-xs">
                    <Face w={w} id={p.id} size={22} />
                    <span className="min-w-0 flex-1 truncate text-ink">{p.short} <span className="text-ink-3">{p.pos}</span></span>
                    {imp && imp.role.tier !== "minor" && <span className={cn("rounded-[3px] px-1 text-[9px] uppercase", imp.role.tier === "key" ? "bg-neg-soft text-neg" : "bg-yellow-soft text-yellow")}>{imp.role.tier === "key" ? "Key" : "Rotation"}</span>}
                    {dm != null ? (
                      <span className={cn("w-24 text-right text-[10px]", dm <= -0.3 ? "text-neg" : dm >= 0.3 ? "text-pos" : "text-ink-3")}>w/o <Num>{`${dm > 0 ? "+" : ""}${dm.toFixed(1)}`}</Num> GD/g</span>
                    ) : <span className="w-28 truncate text-right text-[10px] text-ink-3">{injLabel(p.inj!)}</span>}
                  </li>
                );
              })}
              {list.length > 3 && <li className="text-[10px] text-ink-3">+{list.length - 3} more</li>}
            </ul>
          )}
        </div>
      ))}
      <button onClick={onMore} className="w-full border-t border-line py-2 text-xs text-ink-2 hover:bg-card-2 hover:text-ink">Full injury report with and without</button>
    </section>
  );
}

/* ------------------------------------------------------------------ key markets */

function KeyTiles({ w, f, m }: { w: NhlWorld; f: RawFixture; m: NhlModel }) {
  const odds = useOdds();
  const pick = (id: string, key: string) => m.markets.find((x) => x.id === id)?.outcomes.find((o) => o.key === key);
  const fav = m.lh >= m.la;
  const tiles: { icon: typeof Goal; title: string; o?: NhlOutcome; tone: string }[] = [
    { icon: Goal, title: "Over 5.5 goals", o: pick("tot", "over@5.5"), tone: "var(--pos)" },
    { icon: Swords, title: `${w.teams.get(fav ? f.h : f.a)?.abbr} -1.5`, o: pick("pl", fav ? "H-1.5" : "A-1.5"), tone: fav ? HOME_C : AWAY_C },
    { icon: Timer, title: "Goes to overtime", o: pick("ot", "yes"), tone: "var(--yellow)" },
    { icon: Crosshair, title: "Both teams score", o: pick("btts", "yes"), tone: "#5aa9ff" },
    { icon: Flame, title: "Goal in every period", o: pick("goalp", "yes"), tone: "var(--warn)" },
    { icon: Shield, title: "Power-play goal", o: pick("ppg", "yes"), tone: "#9d7bff" },
  ];
  return (
    <section className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {tiles.filter((t) => t.o).map((t) => {
        const h = history(w, f, t.o!);
        return (
          <div key={t.title} className="rounded-xl border border-line bg-card p-3">
            <div className="flex items-center gap-1.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md" style={{ background: `color-mix(in srgb, ${t.tone} 16%, transparent)`, color: t.tone }}><t.icon size={13} /></span>
              <span className="truncate text-[11px] text-ink-3">{t.title}</span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <Num className="text-xl text-ink">{pctS(t.o!.p)}</Num>
              <Num className="text-xs text-ink-3">{odds(t.o!.fair)}</Num>
            </div>
            <ChanceBar p={t.o!.p} className="mt-1" />
            <div className="mt-1.5 text-[10px] text-ink-3">
              {h ? <>Hit <Num className={h.p >= t.o!.p + 0.08 ? "text-pos" : h.p <= t.o!.p - 0.08 ? "text-neg" : "text-ink-2"}>{pctS(h.p)}</Num> in {h.n} games</> : "No history"}
            </div>
          </div>
        );
      })}
    </section>
  );
}

/* ------------------------------------------------------------------ goalies */

function Goalies({ w, f }: { w: NhlWorld; f: RawFixture }) {
  const props = propsFor(w, f);
  const side = (team: number) => {
    const gid = props.find((p) => p.team === team && p.stat === "saves")?.player;
    if (gid == null) return null;
    const gl = (w.goalieGames.get(gid) ?? []).filter((x) => x.started);
    const sa = gl.reduce((s, x) => s + x.sa, 0), sv = gl.reduce((s, x) => s + x.saves, 0), ga = gl.reduce((s, x) => s + x.ga, 0);
    const toi = gl.reduce((s, x) => s + x.toi, 0);
    const rec = [gl.filter((x) => x.dec === "W").length, gl.filter((x) => x.dec === "L").length, gl.filter((x) => x.dec === "O").length];
    return { gid, n: gl.length, svp: sa ? sv / sa : 0, gaa: toi ? (ga / toi) * 60 : 0, rec, last: gl.slice(0, 5), so: gl.filter((x) => x.ga === 0 && x.toi >= 55).length };
  };
  const cols = [[f.a, AWAY_C], [f.h, HOME_C]] as const;
  return (
    <section className={PANEL}>
      <PanelHead title="Goalie matchup" note="Likely starters: the most starts in each team's last five games." />
      <div className="grid grid-cols-2 divide-x divide-line">
        {cols.map(([team, col]) => {
          const g = side(team);
          const p = g ? w.players.get(g.gid) : null;
          return (
            <div key={team} className="p-3">
              {g && p ? (
                <>
                  <Link to={`/nhl/player/${g.gid}?stat=saves`} className="flex items-center gap-2">
                    <Face w={w} id={g.gid} team={team} size={38} />
                    <span className="min-w-0"><span className="block truncate text-sm text-ink">{p.short}</span><span className="block text-[10px]" style={{ color: col }}>{nick(w, team)}</span></span>
                  </Link>
                  <dl className="mt-2.5 grid grid-cols-2 gap-y-1.5 text-xs">
                    <div><dt className="text-[10px] text-ink-3">Save %</dt><dd><Num className={g.svp >= 0.91 ? "text-pos" : g.svp < 0.895 ? "text-neg" : "text-ink"}>{g.svp.toFixed(3).replace(/^0/, "")}</Num></dd></div>
                    <div><dt className="text-[10px] text-ink-3">GAA</dt><dd><Num className="text-ink">{g.gaa.toFixed(2)}</Num></dd></div>
                    <div><dt className="text-[10px] text-ink-3">Record</dt><dd><Num className="text-ink">{g.rec.join("-")}</Num></dd></div>
                    <div><dt className="text-[10px] text-ink-3">Shutouts</dt><dd><Num className="text-ink">{String(g.so)}</Num></dd></div>
                  </dl>
                  <div className="mt-2 text-[10px] text-ink-3">Last 5 starts, saves</div>
                  <div className="mt-1 flex h-14 items-end gap-1">
                    {g.last.slice().reverse().map((x) => (
                      <span key={x.game} className="flex h-full flex-1 flex-col items-center justify-end gap-0.5">
                        <span className="w-full rounded-[2px]" style={{ height: `${Math.min(100, (x.saves / 45) * 100)}%`, minHeight: 3, background: x.ga >= 4 ? "var(--neg)" : x.ga <= 1 ? "var(--pos)" : col }} title={`${x.saves} saves, ${x.ga} against`} />
                        <Num className="text-[9px] text-ink-3">{String(x.saves)}</Num>
                      </span>
                    ))}
                  </div>
                </>
              ) : <p className="text-xs text-ink-3">No clear starter.</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ team compare */

const COMPARE = ["gf", "ga", "sf", "sa", "pp", "pk", "ppo", "fo", "hits", "blocks", "pim", "first", "p1f", "p3f", "ot", "o55"];
function TeamCompare({ w, f }: { w: NhlWorld; f: RawFixture }) {
  const prof = profiles(w);
  const a = prof.get(f.a), h = prof.get(f.h);
  if (!a || !h) return null;
  return (
    <section className={PANEL}>
      <PanelHead title="Team profile" note="Regular-season averages a game, with league rank." right={
        <span className="flex items-center gap-2 text-[11px]"><span style={{ color: AWAY_C }}>{w.teams.get(f.a)?.abbr}</span><span className="text-ink-3">v</span><span style={{ color: HOME_C }}>{w.teams.get(f.h)?.abbr}</span></span>
      } />
      <div className="px-3.5 py-2">
        {COMPARE.map((k) => {
          const x = a.stats[k], y = h.stats[k];
          return <CompareRow key={k} label={x.label} a={x.value} b={y.value} ra={[x.rank, x.n]} rb={[y.rank, y.n]} fmt={x.fmt} better={x.better} />;
        })}
      </div>
      <div className="flex flex-wrap gap-1.5 border-t border-line px-3.5 py-2.5">
        {a.tags.map((t) => <span key={`a${t}`} className="rounded-full px-2 py-0.5 text-[10px]" style={{ background: `color-mix(in srgb, ${AWAY_C} 15%, transparent)`, color: AWAY_C }}>{t}</span>)}
        {h.tags.map((t) => <span key={`h${t}`} className="rounded-full px-2 py-0.5 text-[10px]" style={{ background: `color-mix(in srgb, ${HOME_C} 15%, transparent)`, color: HOME_C }}>{t}</span>)}
      </div>
    </section>
  );
}
function CompareRow(p: { label: string; a: number; b: number; ra: [number, number]; rb: [number, number]; fmt?: "pct" | "int" | "dec"; better: "high" | "low" }) {
  return <Compare {...p} colors={[AWAY_C, HOME_C]} />;
}

/* ------------------------------------------------------------------ periods */

function Periods({ w, f }: { w: NhlWorld; f: RawFixture }) {
  const fa = w.form.get(f.a), fh = w.form.get(f.h);
  if (!fa || !fh) return null;
  const top = Math.max(...[fa, fh].flatMap((x) => x.per.flat()), 0.5);
  return (
    <section className={PANEL}>
      <PanelHead title="Goals by period" note="Scored (solid) and allowed (faded), per game." />
      <div className="grid grid-cols-3 gap-3 px-3.5 py-3">
        {["1st", "2nd", "3rd"].map((lab, i) => (
          <div key={lab}>
            <div className="mb-1 text-center text-[11px] text-ink-3">{lab}</div>
            <div className="flex h-24 items-end justify-center gap-1">
              {([[fa, AWAY_C], [fh, HOME_C]] as const).map(([x, col], j) => (
                <span key={j} className="flex items-end gap-0.5">
                  <span className="flex w-3.5 flex-col items-center justify-end"><Num className="text-[9px] text-ink-2">{x.per[i][0].toFixed(1)}</Num><span className="w-full rounded-t-[2px]" style={{ height: `${(x.per[i][0] / top) * 72}px`, background: col }} /></span>
                  <span className="flex w-3.5 flex-col items-center justify-end"><Num className="text-[9px] text-ink-3">{x.per[i][1].toFixed(1)}</Num><span className="w-full rounded-t-[2px]" style={{ height: `${(x.per[i][1] / top) * 72}px`, background: col, opacity: 0.35 }} /></span>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-center gap-4 border-t border-line px-3.5 py-2 text-[10px] text-ink-3">
        <span className="inline-flex items-center gap-1"><Crest w={w} id={f.a} size={14} />{nick(w, f.a)}</span>
        <span className="inline-flex items-center gap-1"><Crest w={w} id={f.h} size={14} />{nick(w, f.h)}</span>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ head to head */

function H2H({ w, f }: { w: NhlWorld; f: RawFixture }) {
  const tz = useTimeZone();
  const [open, setOpen] = useState<number | null>(null);
  // This season's meetings from our own games; earlier ones from the odds feed's record.
  const mine = (w.byTeam.get(f.h) ?? []).filter((g) => g.h === f.a || g.a === f.a);
  const seen = new Set(mine.map((g) => Math.round(g.t / 86400)));
  const older = (f.h2h?.recent ?? []).filter((r) => !seen.has(Math.round(r[0] / 86400)) && !seen.has(Math.round(r[0] / 86400) - 1) && !seen.has(Math.round(r[0] / 86400) + 1));
  const n = f.h2h?.n ?? 0;
  return (
    <section className={PANEL}>
      <PanelHead title="Head to head" note={n ? `${n} meetings in the feed's record: ${nick(w, f.h)} ${f.h2h!.w[0]} wins, ${nick(w, f.a)} ${f.h2h!.w[1]}.` : "Meetings this season."} right={<History size={15} className="text-ink-3" />} />
      {mine.length + older.length === 0 ? <p className="px-3.5 py-4 text-sm text-ink-3">No recent meetings.</p> : (
        <ul className="divide-y divide-line">
          {mine.map((g) => {
            const hw = g.s[0] > g.s[1];
            return (
              <li key={g.id}><button onClick={() => setOpen(g.id)} className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs transition-colors hover:bg-card-2">
                <span className="w-12 text-ink-3"><Num>{dayMonth(new Date(g.t * 1000).toISOString(), tz)}</Num></span>
                <Crest w={w} id={g.a} size={18} /><span className={cn("w-10", !hw ? "text-ink" : "text-ink-3")}>{w.teams.get(g.a)?.abbr}</span>
                <Num className="text-sm text-ink">{`${g.s[1]} - ${g.s[0]}`}</Num>
                <span className={cn("w-10 text-right", hw ? "text-ink" : "text-ink-3")}>{w.teams.get(g.h)?.abbr}</span><Crest w={w} id={g.h} size={18} />
                {g.ot ? <span className="ml-auto rounded-[3px] bg-yellow-soft px-1 text-[10px] text-yellow">{g.ot === 2 ? "SO" : "OT"}</span> : null}
                <ChevronRight size={13} className={cn("shrink-0 text-ink-3", !g.ot && "ml-auto")} />
              </button></li>
            );
          })}
          {older.slice(0, 5).map((r) => (
            <li key={r[0]} className="flex items-center gap-2 px-3.5 py-2 text-xs">
              <span className="w-12 text-ink-3"><Num>{new Date(r[0] * 1000).toLocaleDateString("en-AU", { month: "short", year: "2-digit" })}</Num></span>
              <Crest w={w} id={f.h} size={18} /><span className={cn("w-10", r[1] > r[2] ? "text-ink" : "text-ink-3")}>{w.teams.get(f.h)?.abbr}</span>
              <Num className="text-sm text-ink">{`${r[1]} - ${r[2]}`}</Num>
              <span className={cn("w-10 text-right", r[2] > r[1] ? "text-ink" : "text-ink-3")}>{w.teams.get(f.a)?.abbr}</span><Crest w={w} id={f.a} size={18} />
            </li>
          ))}
        </ul>
      )}
      {open != null && <NhlBoxSheet w={w} gameId={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/* ------------------------------------------------------------------ form */

function Form({ w, f }: { w: NhlWorld; f: RawFixture }) {
  const [open, setOpen] = useState<{ id: number; team: number } | null>(null);
  return (
    <section className={PANEL}>
      {open && <NhlBoxSheet w={w} gameId={open.id} team={open.team} onClose={() => setOpen(null)} />}
      <PanelHead title="Last 10" note="Newest on the right. O is an overtime or shootout loss. Tap one for the box score." right={<Trophy size={15} className="text-ink-3" />} />
      <div className="space-y-3 px-3.5 py-3">
        {[f.a, f.h].map((team) => {
          const gs = (w.byTeam.get(team) ?? []).slice(0, 10).reverse();
          const gf = gs.reduce((s, g) => s + (g.h === team ? g.s[0] : g.s[1]), 0), ga = gs.reduce((s, g) => s + (g.h === team ? g.s[1] : g.s[0]), 0);
          return (
            <div key={team}>
              <div className="mb-1 flex items-center gap-1.5 text-xs">
                <Crest w={w} id={team} size={16} /><span className="text-ink">{nick(w, team)}</span>
                <span className="ml-auto text-[11px] text-ink-3">GF <Num className="text-ink-2">{String(gf)}</Num> · GA <Num className="text-ink-2">{String(ga)}</Num></span>
              </div>
              <div className="flex gap-1">
                {gs.map((g) => {
                  const home = g.h === team;
                  const [me, them] = home ? [g.s[0], g.s[1]] : [g.s[1], g.s[0]];
                  const r = me > them ? "W" : g.ot ? "O" : "L";
                  return (
                    <button key={g.id} onClick={() => setOpen({ id: g.id, team })} className={cn("flex min-w-0 flex-1 flex-col items-center rounded-[4px] py-1 transition hover:brightness-125", r === "W" ? "bg-pos-soft text-pos" : r === "O" ? "bg-yellow-soft text-yellow" : "bg-neg-soft text-neg")}
                      title={`${home ? "v" : "@"} ${w.teams.get(home ? g.a : g.h)?.abbr} ${me}-${them}`}>
                      <span className="text-[10px]">{r}</span>
                      <Num className="text-[9px] opacity-80">{`${me}-${them}`}</Num>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ leaders */

function Leaders({ w, f }: { w: NhlWorld; f: RawFixture }) {
  const rows = useMemo(() => [f.a, f.h].map((team) => {
    const list = [...(w.squad.get(team) ?? [])].map((pid) => {
      const gs = (w.skates.get(pid) ?? []).filter((s) => s.team === team);
      return { pid, gp: gs.length, g: gs.reduce((s, x) => s + x.goals, 0), p: gs.reduce((s, x) => s + x.points, 0), sog: gs.reduce((s, x) => s + x.sog, 0) };
    }).filter((x) => x.gp > 0).sort((a, b) => b.p - a.p || b.g - a.g).slice(0, 5);
    return { team, list };
  }), [w, f]);
  return (
    <section className={PANEL}>
      <PanelHead title="Points leaders" note="This season, with this team." />
      <div className="grid grid-cols-1 divide-y divide-line sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {rows.map(({ team, list }) => (
          <ul key={team} className="py-1">
            {list.map((x) => {
              const p = w.players.get(x.pid);
              return (
                <li key={x.pid}>
                  <Link to={`/nhl/player/${x.pid}?stat=points`} className="flex items-center gap-2 px-3.5 py-1.5 hover:bg-card-2">
                    <Face w={w} id={x.pid} team={team} size={28} />
                    <span className="min-w-0 flex-1 truncate text-xs text-ink">{p?.short} {p?.inj && <span className="text-neg">· {injLabel(p.inj)}</span>}</span>
                    <span className="text-right text-[11px] text-ink-3"><Num className="text-ink">{`${x.g}G ${x.p}P`}</Num> <Num>{`/${x.gp}`}</Num></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ injuries */

function Injuries({ w, f }: { w: NhlWorld; f: RawFixture }) {
  const rank = { key: 0, rotation: 1, minor: 2 } as const;
  const list = (team: number) => [...(w.squad.get(team) ?? [])].map((id) => w.players.get(id)!).filter((p) => p?.inj && p.team === team)
    .map((p) => ({ p, imp: nhlImpact(w, team, p.id) }))
    .sort((a, b) => (a.imp ? rank[a.imp.role.tier] : 3) - (b.imp ? rank[b.imp.role.tier] : 3) || (b.imp?.role.min ?? 0) - (a.imp?.role.min ?? 0));
  return (
    <section className={PANEL}>
      <PanelHead title="Injuries" note="From ESPN. The team with and without each player since he joined them; key players open." right={<Ambulance size={15} className="text-neg" />} />
      {[f.a, f.h].map((team) => {
        const l = list(team);
        return (
          <div key={team} className="border-b border-line last:border-b-0">
            <div className="flex items-center gap-1.5 bg-card-2 px-4 py-1.5 text-xs text-ink-2"><Crest w={w} id={team} size={16} />{nick(w, team)}</div>
            {l.length ? l.slice(0, 10).map(({ p, imp }) => {
              const status = <span className={cn("rounded-[3px] px-1.5 text-[10px]", isOut(p.inj) ? "bg-neg-soft text-neg" : "bg-yellow-soft text-yellow")} title={p.inj![1]}>{injLabel(p.inj!)}</span>;
              const name = <Link to={`/nhl/player/${p.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{p.name} <span className="text-ink-3">{p.pos}</span></Link>;
              return imp ? (
                <ImpactCard key={p.id} face={<Face w={w} id={p.id} size={34} />} name={name} status={status} impact={imp} unit="goals" mateName={(m) => w.players.get(Number(m))?.short ?? m} />
              ) : (
                <div key={p.id} className="flex items-center gap-2.5 border-b border-line px-4 py-2 last:border-b-0">
                  <Face w={w} id={p.id} size={28} /><span className="min-w-0 flex-1 truncate text-xs text-ink">{name}</span>{status}<span className="text-[10px] text-ink-3">no games for them</span>
                </div>
              );
            }) : <p className="px-4 py-2 text-xs text-ink-3">None listed.</p>}
          </div>
        );
      })}
    </section>
  );
}

/* ------------------------------------------------------------------ division */

function Division({ w, f }: { w: NhlWorld; f: RawFixture }) {
  const divs = [...new Set([w.teams.get(f.a)?.div, w.teams.get(f.h)?.div])].filter(Boolean) as string[];
  return (
    <section className={PANEL}>
      <PanelHead title="Standings" note="W-L-OTL, points, goal difference and last 10." />
      {divs.map((d) => {
        const rows = w.standings.filter((r) => w.teams.get(r[0])?.div === d).sort((a, b) => a[15] - b[15]);
        return (
          <div key={d} className="border-b border-line last:border-b-0">
            <div className="px-3.5 pt-2 pb-1 text-[11px] text-ink-3">{d}</div>
            <table className="w-full text-xs">
              <tbody>
                {rows.map((r) => {
                  const on = r[0] === f.h || r[0] === f.a;
                  return (
                    <tr key={r[0]} className={cn(on && "bg-card-2")}>
                      <td className="w-6 py-1 pl-3.5 text-ink-3"><Num>{String(r[15])}</Num></td>
                      <td className="py-1"><span className="flex items-center gap-1.5"><Crest w={w} id={r[0]} size={16} /><span className={on ? "text-ink" : "text-ink-2"}>{w.teams.get(r[0])?.abbr}</span></span></td>
                      <td className="text-right text-ink-3"><Num>{`${r[2]}-${r[3]}-${r[4]}`}</Num></td>
                      <td className="text-right text-ink"><Num>{String(r[5])}</Num></td>
                      <td className={cn("text-right", r[6] - r[7] > 0 ? "text-pos" : r[6] - r[7] < 0 ? "text-neg" : "text-ink-3")}><Num>{`${r[6] - r[7] > 0 ? "+" : ""}${r[6] - r[7]}`}</Num></td>
                      <td className="pr-3.5 text-right text-ink-3"><Num>{r[11].join("-")}</Num></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
      <p className="px-3.5 py-2 text-[10px] text-ink-3">Ordinal is the division place; {ordinal(1)} to {ordinal(3)} make the playoffs, then two wildcards a conference.</p>
    </section>
  );
}

