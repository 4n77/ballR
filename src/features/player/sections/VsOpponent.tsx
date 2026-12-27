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
  const { data, market, line } = v;
  const opp = data.opponent;
  const h2h = data.games.filter((g) => g.opp === opp.id);
  const grp = grpLetter(data.player.position);
  const [open, setOpen] = useState<string | null>(null);
  const defenders = useAsync(async () => {
    const list = await adapter.getDefenders(data.player.id, opp.id);
    return Promise.all(list.map(async (d) => ({
      ...d,
      played: await adapter.getPlayedGameIds(d.playerId),
      prof: adapter.getDefenderProfile ? await adapter.getDefenderProfile(d.playerId).catch(() => null) : null,
    })));
  }, [data.player.id, opp.id]);

  const list = defenders.data ?? [];
  const totMin = list.reduce((a, d) => a + d.minutes, 0) || 1;
  const rows = list.map((d) => ({ ...d, share: d.minutes / totMin, vs: d.prof?.groups.find((g) => g.group === grp) ?? null }));
  const withFg = rows.filter((r) => r.vs && r.vs.fga > 0);
  const wsum = withFg.reduce((a, r) => a + r.share, 0) || 1;
  const blend = withFg.length ? {
    pct: withFg.reduce((a, r) => a + r.share * r.vs!.fgPct, 0) / wsum,
    exp: withFg.reduce((a, r) => a + r.share * r.vs!.expPct, 0) / wsum,
  } : null;
  const bd = blend ? (blend.pct - blend.exp) * 100 : 0;
  const top = rows[0] ? v.players[rows[0].playerId] : undefined;

  return (
    <Card>
      <SectionHeader title="Likely defenders" />
      {defenders.loading ? <Skeleton className="mx-4 mb-4 h-32" /> : !rows.length ? (
        <p className="px-4 pb-4 text-sm text-ink-3">No regular {groupWord(data.player.position).slice(0, -1)} on {opp.abbr}.</p>
      ) : (
        <>
          <div className="flex items-center gap-3 px-4 pb-3">
            <div className="flex shrink-0 items-center">
              {rows.map((r, i) => (
                <span key={r.playerId} className={cn("relative flex shrink-0 rounded-full bg-card", i > 0 && "-ml-3")} style={{ zIndex: rows.length - i }}>
                  <span className="relative flex p-[2px]">
                    <span aria-hidden className={cn("absolute inset-0 rounded-full border-2", i === 0 ? "border-accent" : "border-card")} />
                    <span className="relative flex"><PlayerFace player={v.players[r.playerId]} team={opp} size={i === 0 ? 44 : 34} /></span>
                  </span>
                </span>
              ))}
            </div>
            <div className="min-w-0 text-xs leading-snug text-ink-3">
              <div>Most likely on him: <span className="text-ink">{top?.name.split(" ").slice(-1)[0]}</span></div>
              {blend && <div>{cap(groupWord(data.player.position))} shoot <Num className={easeTone(bd)}>{`${(blend.pct * 100).toFixed(1)}%`}</Num> against them, <Num>{`${(blend.exp * 100).toFixed(1)}%`}</Num> usually</div>}
            </div>
          </div>

          <ul className="border-t border-line">
            {rows.map((r, i) => {
              const p = v.players[r.playerId];
              const w = h2h.filter((g) => r.played.has(g.id));
              const wo = h2h.filter((g) => !r.played.has(g.id));
              const sw = summarise(w.map((g) => market.value(g.stats)), line);
              const swo = summarise(wo.map((g) => market.value(g.stats)), line);
              const fgm = w.reduce((a, g) => a + (g.stats.fgm ?? 0), 0), fga = w.reduce((a, g) => a + (g.stats.fga ?? 0), 0);
              const me = data.player.heightCm, them = p?.heightCm;
              const dd = r.vs ? (r.vs.fgPct - r.vs.expPct) * 100 : 0;
              const isOpen = open === r.playerId;
              return (
                <li key={r.playerId} className="border-b border-line last:border-b-0">
                  <button type="button" onClick={() => setOpen(isOpen ? null : r.playerId)} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-card-2">
                    <span className="relative flex size-9 shrink-0 items-center justify-center">
                      {i === 0 && <span aria-hidden className="pointer-events-none absolute -inset-[3px] rounded-full border-2 border-accent" />}
                      <span className="relative flex"><PlayerFace player={p} team={opp} size={36} /></span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-ink">{p?.name}</span>
                      <span className="block truncate text-[11px] text-ink-3">{r.reason.startsWith("Started") ? "Starter" : "Bench"} · <Num>{r.minutes.toFixed(0)}</Num> min</span>
                      {r.prof?.tier && <span className="mt-1 flex"><TierChip tier={r.prof.tier} /></span>}
                    </span>
                    {r.vs && r.vs.fga > 0 && (
                      <span className="shrink-0 text-right">
                        <span className={cn("block text-sm", easeTone(dd))}><Num>{`${(r.vs.fgPct * 100).toFixed(1)}%`}</Num> <span className="text-[10px] text-ink-3">FG</span></span>
                        <span className="block text-[10px] text-ink-3"><Num className={easeTone(dd)}>{`${dd > 0 ? "+" : ""}${dd.toFixed(1)}`}</Num> v usual</span>
                      </span>
                    )}
                    <ChevronRight size={14} className={cn("shrink-0 text-ink-3 transition-transform", isOpen && "rotate-90")} />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-3">
                      <p className="mb-2 flex flex-wrap gap-x-3 text-[11px] text-ink-3">
                        {me && them ? <span><Num className="text-ink">{inches(them)}</Num> v <Num>{inches(me)}</Num></span> : null}
                        {fga > 0 && <span>His FG v {opp.abbr} with him on court: <Num className="text-ink">{`${fgm}/${fga}`}</Num> <Num>{`(${Math.round((fgm / fga) * 100)}%)`}</Num></span>}
                      </p>
                      {r.prof && <DefenderBody d={r.prof} focus={grp} compact />}
                      <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                        <Split label={`With ${p?.name.split(" ").slice(-1)[0] ?? ""} playing`} s={sw} line={line} />
                        <Split label="Without" s={swo} line={line} />
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {adapter.getDefenderProfile && <p className="border-t border-line px-4 py-2 text-[10px] text-ink-3" title={DEF_NOTE}><span className="text-pos">Green</span> is easier to score on, <span className="text-neg">red</span> is tougher. Estimated from box scores and minutes. Tap a defender for more.</p>}
        </>
      )}
    </Card>
  );
}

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
