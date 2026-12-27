import { Card, Num, SectionHeader, Skeleton } from "@/components/ui";
import { PlayerFace, TeamLogo } from "@/components/media";
import { cn } from "@/lib/cn";
import { formatLine, shortDate } from "@/lib/format";
import { useAdapter, useAsync } from "@/data/hooks";
import { useTimeZone } from "@/store/settings";
import { summarise } from "@/stats/engine";
import { useView } from "../view";
import { sportUi } from "@/data/sportUi";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { PlayerGameSheet } from "../GameSheet";
import { DEF_NOTE, DefenderBody, TierChip, easeTone } from "./Defenders";
import { together } from "@/data/adapters/nba/oncourt";

const inches = (cm: number) => `${Math.floor(Math.round(cm / 2.54) / 12)}'${Math.round(cm / 2.54) % 12}"`;

/** Every game against tonight's opponent, both seasons. */
export function VsOpponentSection() {
  const v = useView();
  const tz = useTimeZone();
  const { data, market, line } = v;
  const opp = data.opponent;
  const h2h = data.games.filter((g) => g.opp === opp.id);
  const vals = h2h.map((g) => market.value(g.stats));
  const sum = summarise(vals, line);
  const [open, setOpen] = useState<string | null>(null);
  const openGame = h2h.find((g) => g.id === open);

  return (
    <>
      <Card>
        <SectionHeader
          title={<span className="inline-flex items-center gap-2">Against <TeamLogo team={opp} size={20} /> {opp.abbr}</span>}
          right={h2h.length > 0 && (
            <button onClick={() => v.patch({ range: "h2h" })} className="h-8 rounded-[6px] border border-line-2 px-2.5 text-xs text-ink hover:border-accent">Show on chart</button>
          )}
        />
        {h2h.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-ink-3">No games against {opp.abbr} in the last two seasons.</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-px border-y border-line bg-line text-center">
              <Big k="Games" v={String(sum.n)} />
              <Big k={`Over ${formatLine(line)}`} v={`${Math.round(sum.hitRate * 100)}%`} tone={sum.hitRate >= 0.6 ? "text-pos" : sum.hitRate <= 0.4 ? "text-neg" : ""} />
              <Big k="Average" v={sum.avg.toFixed(1)} />
            </div>
            <ul>
              {h2h.map((g, i) => {
                const side = vals[i] > line ? "text-pos" : vals[i] < line ? "text-neg" : "text-ink-3";
                return (
                  <li key={g.id} className="border-b border-line last:border-b-0">
                    <button onClick={() => setOpen(g.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors hover:bg-card-2">
                    <span className="w-14 text-ink-2"><Num>{shortDate(g.date, tz)}</Num></span>
                    <span className="w-6 text-ink-3">{g.home ? "v" : "@"}</span>
                    <span className={cn("inline-flex h-4 w-4 items-center justify-center rounded-[3px] text-[10px]", g.win ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg")}>{g.win ? "W" : "L"}</span>
                    <Num className="text-ink-3">{`${g.teamScore}-${g.oppScore}`}</Num>
                    <span className="ml-auto text-xs text-ink-3"><Num>{`${g.minutes}${sportUi(v.sport).min.unit}`}</Num></span>
                    <span className={cn("w-10 text-right", side)}><Num>{String(vals[i])}</Num></span>
                    <ChevronRight size={14} className="-mr-1 shrink-0 text-ink-3" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {h2h.length > 0 && <p className="px-4 pb-3 text-[10px] text-ink-3">Tap a game for both box scores.</p>}
      </Card>
      {openGame && <PlayerGameSheet g={openGame} onClose={() => setOpen(null)} />}
    </>
  );
}

/**
 * The opponents who share the job of guarding him: rotation players at his position, starters first.
 * Each one's share is his minutes over theirs together; the first (most minutes as a starter) is ringed
 * as the most likely. FG% is how his position shoots on each, blended by share for the group.
 */
export function LikelyDefendersSection() {
  const v = useView();
  const adapter = useAdapter();
  const tz = useTimeZone();
  const { data, market, line } = v;
  const opp = data.opponent;
  const h2h = data.games.filter((g) => g.opp === opp.id);
  const meetings = h2h.filter((g) => g.season === "current");
  const grp = grpLetter(data.player.position);
  const [open, setOpen] = useState<string | null>(null);
  const defenders = useAsync(async () => {
    const list = await adapter.getDefenders(data.player.id, opp.id);
    const ids = meetings.map((g) => g.id);
    return Promise.all(list.map(async (d) => ({
      ...d,
      played: await adapter.getPlayedGameIds(d.playerId),
      prof: adapter.getDefenderProfile ? await adapter.getDefenderProfile(d.playerId).catch(() => null) : null,
      // Shared floor time this season (NBA play-by-play); null where there is none to read.
      tog: adapter.sport === "nba" && ids.length ? await together(data.player.id, d.playerId, ids) : null,
    })));
  }, [data.player.id, opp.id]);

  // His season shooting, the yardstick for how he shot with each defender on.
  const season = data.games.filter((g) => g.season === "current");
  const sFgm = season.reduce((a, g) => a + (g.stats.fgm ?? 0), 0), sFga = season.reduce((a, g) => a + (g.stats.fga ?? 0), 0);
  const seasonPct = sFga ? sFgm / sFga : null;
  const myMin = new Map(meetings.map((g) => [g.id, g.minutes]));

  const rows = (defenders.data ?? []).map((d) => {
    const t = d.tog ?? [];
    const min = t.reduce((a, x) => a + x.min, 0), mine = t.reduce((a, x) => a + (myMin.get(x.gameId) ?? 0), 0);
    const fgm = t.reduce((a, x) => a + x.fgm, 0), fga = t.reduce((a, x) => a + x.fga, 0), pts = t.reduce((a, x) => a + x.pts, 0);
    return {
      ...d,
      vs: d.prof?.groups.find((g) => g.group === grp) ?? null,
      // Per meeting: minutes together, share of his minutes, and his shooting with the defender on.
      shared: t.length ? { n: t.length, min: min / t.length, share: mine ? min / mine : 0, fgm, fga, pts: pts / t.length, list: t } : null,
    };
  });
  // With floor time to go on, most time together first; otherwise the likely order from minutes and position.
  if (rows.some((r) => r.shared)) rows.sort((a, b) => (b.shared?.min ?? 0) - (a.shared?.min ?? 0));
  const top = rows[0];
  const topP = top ? v.players[top.playerId] : undefined;
  const myAvgMin = meetings.length ? meetings.reduce((a, g) => a + g.minutes, 0) / meetings.length : null;
  const anyShared = rows.some((r) => r.shared);
  // Across the group, weighted by time together: his FG with any of them on.
  const all = rows.reduce((a, r) => ({ m: a.m + (r.shared?.fgm ?? 0), a: a.a + (r.shared?.fga ?? 0) }), { m: 0, a: 0 });
  // Coloured only with four or more shots: fewer says nothing.
  const fgTone = (m: number, a: number) => (a >= 4 && seasonPct != null ? easeTone((m / a - seasonPct) * 100 / 3) : "text-ink");

  return (
    <Card>
      <SectionHeader
        title="Likely defenders"
        right={<span className="text-[11px] text-ink-3">{meetings.length ? <><Num>{String(meetings.length)}</Num> {meetings.length === 1 ? "meeting" : "meetings"} this season</> : "No meeting this season"}</span>}
      />
      {defenders.loading ? <Skeleton className="mx-4 mb-4 h-40" /> : !rows.length ? (
        <p className="px-4 pb-4 text-sm text-ink-3">No regular {groupWord(data.player.position).slice(0, -1)} on {opp.abbr}.</p>
      ) : (
        <>
          {/* Three numbers that matter: who, how long, and how he shot. */}
          <div className="mx-4 mb-3 grid grid-cols-[1.25fr_1fr_1fr] gap-px overflow-hidden rounded-lg border border-line bg-line">
            <Cell k="Main matchup">
              <span className="flex items-center gap-1.5">
                <PlayerFace player={topP} team={opp} size={20} />
                <span className="truncate text-sm text-ink">{topP ? surnameOf(topP.name) : "-"}</span>
              </span>
              <span className="mt-0.5 block truncate text-[10px] text-ink-3">{top?.prof?.tier ? <span className={TIER_TEXT[top.prof.tier]}>{cap(tierWord(top.prof.tier))} defender</span> : top?.reason.startsWith("Started") ? "Starter" : "Bench"}</span>
            </Cell>
            <Cell k="Together">
              {top?.shared ? <>
                <span className="block text-sm text-ink"><Num>{top.shared.min.toFixed(0)}</Num> <span className="text-[11px] text-ink-3">min</span></span>
                <span className="mt-0.5 block truncate text-[10px] text-ink-3"><Num>{`${Math.round(top.shared.share * 100)}%`}</Num> of his time</span>
              </> : <span className="block text-xs leading-snug text-ink-3">{meetings.length ? "Not on together" : "No meeting yet"}</span>}
            </Cell>
            <Cell k={anyShared ? "His FG v them" : "FG allowed"}>
              {anyShared && all.a ? <>
                <span className={cn("block text-sm", fgTone(all.m, all.a))}><Num>{`${Math.round((all.m / all.a) * 100)}%`}</Num> <span className="text-[11px] text-ink-3"><Num>{`${all.m}/${all.a}`}</Num></span></span>
                <span className="mt-0.5 block text-[10px] text-ink-3">season <Num>{seasonPct != null ? `${Math.round(seasonPct * 100)}%` : "-"}</Num></span>
              </> : (() => {
                const w = rows.filter((r) => r.vs && r.vs.fga > 0);
                const tot = w.reduce((a, r) => a + r.minutes, 0) || 1;
                const pct = w.reduce((a, r) => a + (r.minutes / tot) * r.vs!.fgPct, 0), exp = w.reduce((a, r) => a + (r.minutes / tot) * r.vs!.expPct, 0);
                return w.length ? <>
                  <span className={cn("block text-sm", easeTone((pct - exp) * 100))}><Num>{`${(pct * 100).toFixed(1)}%`}</Num></span>
                  <span className="mt-0.5 block text-[10px] text-ink-3">usually <Num>{`${(exp * 100).toFixed(1)}%`}</Num></span>
                </> : <span className="block text-sm text-ink-3">-</span>;
              })()}
            </Cell>
          </div>

          <ul className="border-t border-line">
            {rows.map((r) => {
              const p = v.players[r.playerId];
              const w = h2h.filter((g) => r.played.has(g.id));
              const wo = h2h.filter((g) => !r.played.has(g.id));
              const sw = summarise(w.map((g) => market.value(g.stats)), line);
              const swo = summarise(wo.map((g) => market.value(g.stats)), line);
              const me = data.player.heightCm, them = p?.heightCm;
              const dd = r.vs ? (r.vs.fgPct - r.vs.expPct) * 100 : 0;
              const isOpen = open === r.playerId;
              const sh = r.shared;
              const first = r === top;
              return (
                <li key={r.playerId} className="border-b border-line last:border-b-0">
                  <button type="button" onClick={() => setOpen(isOpen ? null : r.playerId)} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-card-2">
                    <span className="relative flex size-9 shrink-0 items-center justify-center">
                      {first && <span aria-hidden className="pointer-events-none absolute -inset-[3px] rounded-full border-2 border-accent" />}
                      <span className="relative flex"><PlayerFace player={p} team={opp} size={36} /></span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-ink">{p?.name}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-3">
                        {r.reason.startsWith("Started") ? "Starter" : "Bench"} <Num>{`${r.minutes.toFixed(0)}m`}</Num>
                        {r.prof?.tier && <> · <span className={TIER_TEXT[r.prof.tier]}>{tierWord(r.prof.tier)} defender</span></>}
                      </span>
                      {sh && myAvgMin ? (
                        <span className="mt-1.5 flex items-center gap-2" title={`On the floor together ${sh.min.toFixed(1)} minutes a game, ${Math.round(sh.share * 100)}% of his minutes`}>
                          <span className="relative h-1 flex-1 overflow-hidden rounded-full bg-card-3">
                            <span className={cn("absolute inset-y-0 left-0 rounded-full", first ? "bg-accent" : "bg-ink-3")} style={{ width: `${Math.min(100, sh.share * 100)}%` }} />
                          </span>
                          <span className="shrink-0 text-[10px] text-ink-3"><Num className="text-ink-2">{sh.min.toFixed(0)}</Num> of <Num>{myAvgMin.toFixed(0)}</Num> min together</span>
                        </span>
                      ) : null}
                    </span>
                    <span className="w-[64px] shrink-0 text-right">
                      {sh && sh.fga ? <>
                        <span className={cn("block text-sm", fgTone(sh.fgm, sh.fga))}><Num>{`${Math.round((sh.fgm / sh.fga) * 100)}%`}</Num></span>
                        <span className="block text-[10px] text-ink-3"><Num>{`${sh.fgm}/${sh.fga}`}</Num> FG</span>
                      </> : r.vs && r.vs.fga > 0 ? <>
                        <span className={cn("block text-sm", easeTone(dd))}><Num>{`${(r.vs.fgPct * 100).toFixed(1)}%`}</Num></span>
                        <span className="block text-[10px] text-ink-3"><Num>{`${dd > 0 ? "+" : ""}${dd.toFixed(1)}`}</Num> v avg</span>
                      </> : <span className="text-[10px] text-ink-3">-</span>}
                    </span>
                    <ChevronRight size={14} className={cn("shrink-0 text-ink-3 transition-transform", isOpen && "rotate-90")} />
                  </button>
                  {isOpen && (
                    <div className="space-y-2.5 px-4 pb-3">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-3">
                        {r.prof?.tier && <TierChip tier={r.prof.tier} />}
                        {me && them ? <span><Num className="text-ink">{inches(them)}</Num> v his <Num>{inches(me)}</Num></span> : null}
                      </div>
                      {sh && (
                        <div className="overflow-hidden rounded-md border border-line">
                          <div className="grid grid-cols-[44px_1fr_52px_40px] gap-2 bg-card-2 px-2.5 py-1 text-[10px] text-ink-3">
                            <span>Game</span><span>Together</span><span className="text-right">His FG</span><span className="text-right">Pts</span>
                          </div>
                          {sh.list.map((t) => {
                            const g = meetings.find((x) => x.id === t.gameId);
                            const tot = myMin.get(t.gameId) ?? 0;
                            return (
                              <div key={t.gameId} className="grid grid-cols-[44px_1fr_52px_40px] items-center gap-2 border-t border-line px-2.5 py-1.5 text-xs">
                                <span className="text-ink-3"><Num>{g ? shortDate(g.date, tz) : ""}</Num></span>
                                <span className="flex items-center gap-1.5">
                                  <span className="relative h-1 w-14 overflow-hidden rounded-full bg-card-3"><span className="absolute inset-y-0 left-0 rounded-full bg-ink-3" style={{ width: `${tot ? Math.min(100, (t.min / tot) * 100) : 0}%` }} /></span>
                                  <span className="text-ink-2"><Num>{t.min.toFixed(0)}</Num><span className="text-ink-3">/<Num>{String(tot)}</Num>m</span></span>
                                </span>
                                <span className={cn("text-right", fgTone(t.fgm, t.fga))}><Num>{`${t.fgm}/${t.fga}`}</Num></span>
                                <span className="text-right text-ink"><Num>{String(t.pts)}</Num></span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {r.prof && <DefenderBody d={r.prof} focus={grp} compact />}
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <Split label={`With ${p ? surnameOf(p.name) : ""} playing`} s={sw} line={line} />
                        <Split label="Without" s={swo} line={line} />
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {adapter.getDefenderProfile && (
            <p className="border-t border-line px-4 py-2 text-[10px] leading-snug text-ink-3" title={DEF_NOTE}>
              {anyShared ? "Together: minutes both were on the floor, from play-by-play. FG is his shooting while that defender was on. " : ""}
              <span className="text-pos">Green</span> is easier to score on, <span className="text-neg">red</span> is tougher.
            </p>
          )}
        </>
      )}
    </Card>
  );
}

function Cell({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 bg-card px-2.5 py-2">
      <div className="mb-1 truncate text-[10px] text-ink-3">{k}</div>
      {children}
    </div>
  );
}

const surnameOf = (name: string) => { const parts = name.split(" "); const last = parts[parts.length - 1]; return /^(Jr\.?|Sr\.?|II|III|IV)$/.test(last) && parts.length > 2 ? parts[parts.length - 2] : last; };
const TIER_TEXT: Record<string, string> = { Lockdown: "text-neg", Strong: "text-neg", Average: "text-ink-2", Weak: "text-pos", Target: "text-pos" };
const tierWord = (t: string) => ({ Lockdown: "tough", Strong: "tough", Average: "average", Weak: "weaker", Target: "weak" })[t] ?? t.toLowerCase();

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const grpLetter = (pos: string) => (pos[0] === "C" ? "C" : pos[0] === "F" ? "F" : "G") as "G" | "F" | "C";
const groupWord = (pos: string) => ({ G: "guards", F: "forwards", C: "centres" })[grpLetter(pos)];

function Big({ k, v, tone }: { k: string; v: string; tone?: string }) {
  return (
    <div className="bg-card py-3">
      <div className="text-[11px] text-ink-3">{k}</div>
      <div className={cn("mt-0.5 text-xl", tone || "text-ink")}><Num>{v}</Num></div>
    </div>
  );
}

function Split({ label, s, line }: { label: string; s: ReturnType<typeof summarise>; line: number }) {
  return (
    <div className="rounded-md bg-card-2 px-2.5 py-2">
      <div className="truncate text-ink-3">{label}</div>
      <div className="mt-0.5 text-ink">
        {s.n ? <><Num>{`${s.avg.toFixed(1)} avg · ${s.hits}/${s.n} over ${formatLine(line)}`}</Num></> : "No games"}
      </div>
    </div>
  );
}
