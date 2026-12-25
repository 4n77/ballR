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
import { DEF_NOTE, DefenderFor, DefenderTier } from "./Defenders";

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

/** The opponents most likely to guard him, and his games against this team with and without each. */
export function LikelyDefendersSection() {
  const v = useView();
  const adapter = useAdapter();
  const { data, market, line } = v;
  const opp = data.opponent;
  const h2h = data.games.filter((g) => g.opp === opp.id);
  const defenders = useAsync(async () => {
    const list = await adapter.getDefenders(data.player.id, opp.id);
    return Promise.all(list.map(async (d) => ({ ...d, played: await adapter.getPlayedGameIds(d.playerId) })));
  }, [data.player.id, opp.id]);

  return (
    <Card>
      <SectionHeader title="Likely defenders" />
      <p className="px-4 pb-2.5 text-xs text-ink-3">{adapter.getDefenderProfile ? `Who guards his position for ${opp.abbr}, how ${groupWord(data.player.position)} shoot on them, and his games v ${opp.abbr} with and without each.` : `His games v ${opp.abbr} with and without each.`}</p>
      {defenders.loading ? <Skeleton className="mx-4 mb-4 h-24" /> : !defenders.data?.length ? (
        <p className="px-4 pb-4 text-sm text-ink-3">No regular {data.player.position} on {opp.abbr}.</p>
      ) : (
        <ul className="border-t border-line">
          {defenders.data.map((d) => {
            const p = v.players[d.playerId];
            const w = h2h.filter((g) => d.played.has(g.id));
            const wo = h2h.filter((g) => !d.played.has(g.id));
            const sw = summarise(w.map((g) => market.value(g.stats)), line);
            const swo = summarise(wo.map((g) => market.value(g.stats)), line);
            const me = data.player.heightCm, them = p?.heightCm;
            return (
              <li key={d.playerId} className="border-b border-line px-4 py-3 last:border-b-0">
                <div className="flex items-center gap-3">
                  <PlayerFace player={p} team={opp} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-ink">{p?.name}</div>
                    <div className="text-xs text-ink-3">{d.reason} · <Num>{d.minutes.toFixed(1)}</Num> min</div>
                    {adapter.getDefenderProfile && <div className="mt-1"><DefenderTier playerId={d.playerId} /></div>}
                  </div>
                  {me && them ? (
                    <div className="text-right text-xs">
                      <div className="text-ink"><Num>{inches(them)}</Num> <span className="text-ink-3">v</span> <Num>{inches(me)}</Num></div>
                      <div className={cn(them > me ? "text-neg" : them < me ? "text-pos" : "text-ink-3")}>
                        <Num>{them === me ? "Same height" : `Defender ${Math.abs(Math.round((them - me) / 2.54))} in ${them > me ? "taller" : "shorter"}`}</Num>
                      </div>
                    </div>
                  ) : null}
                </div>
                {adapter.getDefenderProfile && <DefenderFor playerId={d.playerId} focus={grpLetter(data.player.position)} />}
                <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                  <Split label={`His games with ${p?.name.split(" ").slice(-1)[0] ?? ""} playing`} s={sw} line={line} />
                  <Split label="Without" s={swo} line={line} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {adapter.getDefenderProfile && defenders.data?.length ? <p className="border-t border-line px-4 py-2.5 text-[11px] leading-snug text-ink-3">{DEF_NOTE}</p> : null}
    </Card>
  );
}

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
