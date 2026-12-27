import { useState } from "react";
import { Link } from "react-router-dom";
import { Card, Num, SectionHeader, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { shortDate } from "@/lib/format";
import { playerHref } from "@/lib/links";
import { useAdapter, useAsync } from "@/data/hooks";
import { useTimeZone } from "@/store/settings";
import type { DefMatchup, DefenderProfile } from "@/data/types";
import { useView } from "../view";

const GROUP = { G: "Guards", F: "Forwards", C: "Centres" } as const;
const GROUP_ONE = { G: "guard", F: "forward", C: "centre" } as const;
/**
 * Colours are from the scorer's side, the one being bet on: green means easy to score on, red means tough,
 * grey is about normal.
 */
const TIER: Record<NonNullable<DefenderProfile["tier"]>, { label: string; cls: string }> = {
  Lockdown: { label: "Tough defender", cls: "bg-neg-soft text-neg border-neg/40" },
  Strong: { label: "Tough defender", cls: "bg-neg-soft text-neg border-neg/20" },
  Average: { label: "Average defender", cls: "bg-card-2 text-ink-2 border-line-2" },
  Weak: { label: "Weaker defender", cls: "bg-pos-soft text-pos border-pos/20" },
  Target: { label: "Easy target", cls: "bg-pos-soft text-pos border-pos/40" },
};
/** What the scorer did against him that night, in plain words. */
const RESULT: Record<DefMatchup["verdict"], { label: string; cls: string }> = {
  "Locked up": { label: "Shut down", cls: "text-neg" },
  Held: { label: "Kept quiet", cls: "text-neg" },
  Even: { label: "Normal night", cls: "text-ink-3" },
  "Got cooked": { label: "Scored easily", cls: "text-pos" },
};
/** Shooting v usual, in percentage points: green when scorers shoot better than usual, red when worse. */
export const easeTone = (diffPts: number) => (diffPts >= 1 ? "text-pos" : diffPts <= -1 ? "text-neg" : "text-ink-2");
const pc = (x: number) => (x * 100).toFixed(1);
const signed1 = (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(1)}`;
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const surname = (name: string) => { const parts = name.split(" "); const last = parts[parts.length - 1]; return /^(Jr\.?|Sr\.?|II|III|IV)$/.test(last) && parts.length > 2 ? parts[parts.length - 2] : last; };

export function useDefender(playerId: string | undefined) {
  const adapter = useAdapter();
  return useAsync(() => (playerId && adapter.getDefenderProfile ? adapter.getDefenderProfile(playerId) : Promise.resolve(null)), [adapter.sport, playerId]);
}

export function TierChip({ tier }: { tier: DefenderProfile["tier"] }) {
  if (!tier) return null;
  return <span className={cn("inline-flex h-5 items-center rounded-[4px] border px-1.5 text-[11px] whitespace-nowrap", TIER[tier].cls)}>{TIER[tier].label}</span>;
}

/** The numbers for one defender: his own position first, then the other two, then his recent matchups. */
export function DefenderBody({ d, focus, compact }: { d: DefenderProfile; focus?: "G" | "F" | "C"; compact?: boolean }) {
  const v = useView();
  const tz = useTimeZone();
  const [all, setAll] = useState(false);
  const own = d.groups.find((g) => g.primary)!;
  const lead = focus ? d.groups.find((g) => g.group === focus) ?? own : own;
  const diff = (lead.fgPct - lead.expPct) * 100;
  const offDiff = (lead.offPct - lead.offExp) * 100;
  const log = all ? d.log : d.log.slice(0, compact ? 3 : 4);
  const tally = d.log.reduce((a, l) => ({ ...a, [l.verdict]: (a[l.verdict] ?? 0) + 1 }), {} as Record<string, number>);
  return (
    <div className="space-y-2.5">
      {!compact && <p className="text-xs leading-snug text-ink-2">
        {GROUP[lead.group]} shoot <Num className={easeTone(diff)}>{`${pc(lead.fgPct)}%`}</Num> against him, against <Num>{`${pc(lead.expPct)}%`}</Num> usually
        {" "}(<Num className={easeTone(diff)}>{signed1(diff)}</Num>). With him off the floor, his team allows <Num>{signed1(offDiff)}</Num>.
        {lead.rank != null && <> He ranks <Num className="text-ink">{ordinal(lead.rank)}</Num> of <Num>{String(lead.of)}</Num> {GROUP_ONE[d.group]}s guarding {GROUP[lead.group].toLowerCase()}.</>}
      </p>}
      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-line bg-line text-center">
        {d.groups.map((g) => {
          const dd = (g.fgPct - g.expPct) * 100;
          return (
            <div key={g.group} className={cn("bg-card px-1 py-2", g.group === lead.group && "bg-card-2")}>
              <div className="text-[10px] text-ink-3">v {GROUP[g.group]}{g.primary ? " · main" : ""}</div>
              <div className={cn("mt-0.5 text-sm", easeTone(dd))}><Num>{`${pc(g.fgPct)}%`}</Num></div>
              <div className="text-[10px] text-ink-3"><Num className={easeTone(dd)}>{signed1(dd)}</Num> v usual{g.rank != null ? <> · <Num>{`#${g.rank}`}</Num></> : null}</div>
            </div>
          );
        })}
      </div>
      {d.log.length > 0 && (
        <div>
          <div className="mb-1 flex items-baseline justify-between text-[11px] text-ink-3">
            <span>Who he likely guarded</span>
            <span><Num className="text-pos">{String(tally["Got cooked"] ?? 0)}</Num> scored easily · <Num className="text-neg">{String((tally["Locked up"] ?? 0) + (tally.Held ?? 0))}</Num> kept quiet</span>
          </div>
          <ul className="divide-y divide-line rounded-md border border-line">
            <li className="grid grid-cols-[40px_1fr_44px_52px_84px] items-center gap-2 px-2.5 py-1 text-[10px] text-ink-3">
              <span>Date</span><span>Scorer</span><span className="text-right">FG</span><span className="text-right">Pts</span><span className="text-right">Result</span>
            </li>
            {log.map((l) => {
              const p = v.players[l.playerId];
              const r = RESULT[l.verdict];
              // FG v his usual rate (5 points either way), points v his average (3 either way).
              const fgD = l.fga ? (l.fgm / l.fga - l.avgPct) * 100 : 0;
              const ptD = l.pts - l.avgPts;
              return (
                <li key={l.gameId} className="grid grid-cols-[40px_1fr_44px_52px_84px] items-center gap-2 px-2.5 py-1.5 text-xs">
                  <span className="text-ink-3"><Num>{shortDate(l.date, tz)}</Num></span>
                  {p ? <Link to={playerHref(v.sport, p)} className="min-w-0 truncate text-ink hover:underline">{surname(p.name)}</Link> : <span className="min-w-0 truncate text-ink">Unknown</span>}
                  <span className={cn("text-right", easeTone(fgD / 5))} title={`${l.fgm} of ${l.fga}; usually ${pc(l.avgPct)}%`}><Num>{`${l.fgm}/${l.fga}`}</Num></span>
                  <span className="text-right leading-tight" title={`Averages ${l.avgPts.toFixed(1)}`}>
                    <Num className={easeTone(ptD / 3)}>{String(l.pts)}</Num>
                    <span className="block text-[10px] text-ink-3">avg <Num>{l.avgPts.toFixed(1)}</Num></span>
                  </span>
                  <span className={cn("whitespace-nowrap text-right", r.cls)}>{r.label}</span>
                </li>
              );
            })}
          </ul>
          {d.log.length > (compact ? 3 : 4) && (
            <button type="button" onClick={() => setAll(!all)} className="mt-1 text-[11px] text-ink-3 hover:text-ink">{all ? "Show fewer" : `Show all ${d.log.length}`}</button>
          )}
        </div>
      )}
    </div>
  );
}

export const DEF_NOTE = "Estimated from box scores and minutes, not tracking. Each game's opponent guards, forwards and centres are compared with their season shooting; a defender takes his share of his own position by minutes, and the floor share for the others. On v off takes out the team's scheme. Ranks blend that with steals and blocks.";

/** How positions shoot against this player, for his own Defence tab. */
export function OwnDefenceSection() {
  const v = useView();
  const d = useDefender(v.data.player.id);
  if (!d.loading && !d.data) return null;
  return (
    <Card>
      <SectionHeader title="His defence" right={d.data ? <TierChip tier={d.data.tier} /> : null} />
      <div className="px-4 pb-4">
        {d.loading || !d.data ? <Skeleton className="h-28" /> : (
          <>
            <p className="mb-2 text-[11px] text-ink-3"><Num>{d.data.mpg.toFixed(0)}</Num> min · <Num>{d.data.stocks.toFixed(1)}</Num> stl+blk a 36</p>
            <DefenderBody d={d.data} compact />
            <p className="mt-2 text-[10px] text-ink-3" title={DEF_NOTE}>Estimated from box scores and minutes.</p>
          </>
        )}
      </div>
    </Card>
  );
}

/** One likely defender's block inside the matchup card. */
export function DefenderFor({ playerId, focus }: { playerId: string; focus: "G" | "F" | "C" }) {
  const d = useDefender(playerId);
  if (d.loading) return <Skeleton className="mt-2.5 h-20" />;
  if (!d.data) return null;
  return <div className="mt-2.5"><DefenderBody d={d.data} focus={focus} /></div>;
}

export function DefenderTier({ playerId }: { playerId: string }) {
  const d = useDefender(playerId);
  return d.data ? <TierChip tier={d.data.tier} /> : null;
}

