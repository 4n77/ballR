import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Card, Num, Skeleton } from "@/components/ui";
import { PlayerFace } from "@/components/media";
import { useTimeZone } from "@/store/settings";
import { shortDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { InjuryHistory, InjuryStint, Player, Team } from "@/data/types";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "Back 22 Nov: 24 min a game in his first 4 v 33 before. Limited for 3 games." */
function Return({ s }: { s: InjuryStint }) {
  const tz = useTimeZone();
  if (s.ongoing) return <div className="text-xs text-neg">Still out</div>;
  if (!s.back) return null;
  const b = s.back;
  const drop = Math.round((1 - b.after / b.before) * 100);
  const tag = b.limited
    ? b.cleared
      ? { text: `Limited ${plural(b.limited, "game")}`, cls: "bg-yellow-soft text-yellow" }
      : { text: "Still limited", cls: "bg-yellow-soft text-yellow" }
    : b.cleared
      ? { text: "No minutes drop", cls: "bg-pos-soft text-pos" }
      : { text: "Blowout, unclear", cls: "bg-card-3 text-ink-2" };
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={cn("rounded-[4px] px-1.5 py-0.5 text-[11px] font-semibold", tag.cls)}>{tag.text}</span>
      <span className="text-xs text-ink-3">
        Back {shortDate(b.date, tz)}: <Num className="text-ink-2">{Math.round(b.after)}</Num> min in {b.played === 1 ? "his first game" : `first ${b.played}`} v{" "}
        <Num className="text-ink-2">{Math.round(b.before)}</Num> before{drop >= 5 ? ` (${drop}% down)` : ""}
      </span>
    </div>
  );
}

function Stints({ stints }: { stints: InjuryStint[] }) {
  const tz = useTimeZone();
  return (
    <ul>
      {stints.map((s) => (
        <li key={s.from} className="border-b border-line px-4 py-3 last:border-b-0">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className={cn("text-sm", s.reason ? "text-ink" : "text-ink-3")}>{s.reason ?? "Not on the injury report"}</div>
              <div className="text-xs text-ink-3">
                {shortDate(s.from, tz) === shortDate(s.to, tz) ? shortDate(s.from, tz) : `${shortDate(s.from, tz)} to ${shortDate(s.to, tz)}`}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <Num className="text-base text-ink">{s.games}</Num>
              <div className="text-[11px] text-ink-3">{s.games === 1 ? "game" : "games"}</div>
            </div>
          </div>
          <Return s={s} />
        </li>
      ))}
    </ul>
  );
}

/** The viewed player's absences this season. */
export function PlayerInjuryHistory({ player, history }: { player: Player; history: InjuryHistory[] | null }) {
  const mine = history?.find((h) => h.playerId === player.id);
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2 px-4 pt-3.5 pb-2.5">
        <h3 className="text-base text-ink">Injury history</h3>
        <span className="text-xs text-ink-3">This season</span>
      </div>
      {!history ? (
        <Skeleton className="mx-4 mb-4 h-20" />
      ) : !mine ? (
        <div className="border-t border-line px-4 py-4 text-sm text-ink-3">Hasn't missed a game.</div>
      ) : (
        <>
          <div className="flex gap-6 border-t border-line px-4 py-3">
            <div>
              <div className="label">Games missed</div>
              <Num className="text-xl text-ink">{mine.missed}</Num>
            </div>
            <div>
              <div className="label">Stretches</div>
              <Num className="text-xl text-ink">{mine.stints.length}</Num>
            </div>
            <div>
              <div className="label">Min when playing</div>
              <Num className="text-xl text-ink">{mine.minutes.toFixed(1)}</Num>
            </div>
          </div>
          <div className="border-t border-line">
            <Stints stints={mine.stints} />
          </div>
        </>
      )}
    </Card>
  );
}

/** Everyone on a team who has missed games this season; tap a row for the stretches. */
export function TeamInjuryHistory({ team, history, players, current }: {
  team: Team;
  history: InjuryHistory[] | null;
  players: Record<string, Player> | undefined;
  current: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = (history ?? []).filter((h) => h.stints.some((s) => s.reason));
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2 px-4 pt-3.5 pb-2.5">
        <h3 className="text-base text-ink">{team.abbr} games missed</h3>
        <span className="text-xs text-ink-3">This season</span>
      </div>
      {!history ? (
        <Skeleton className="mx-4 mb-4 h-24" />
      ) : rows.length === 0 ? (
        <div className="border-t border-line px-4 py-4 text-sm text-ink-3">Nobody has missed a game.</div>
      ) : (
        <ul className="border-t border-line">
          {rows.map((h) => {
            const p = players?.[h.playerId];
            const parts = [...new Set(h.stints.map((s) => s.short).filter(Boolean))].slice(0, 3).join(", ");
            const last = h.stints[0];
            const status = last.ongoing
              ? { text: "Out", cls: "bg-neg-soft text-neg" }
              : last.back && last.back.limited > 0 && !last.back.cleared
                ? { text: "Limited", cls: "bg-yellow-soft text-yellow" }
                : null;
            const isOpen = open === h.playerId;
            return (
              <li key={h.playerId} className="border-b border-line last:border-b-0">
                <button onClick={() => setOpen(isOpen ? null : h.playerId)} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-4 py-2.5 text-left">
                  <PlayerFace player={p} team={team} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className={cn("truncate text-sm", h.playerId === current ? "text-accent" : "text-ink")}>{p?.name ?? h.playerId}</div>
                    <div className="truncate text-xs text-ink-3">
                      {plural(h.missed, "game")}
                      {parts ? ` · ${parts}` : ""}
                    </div>
                  </div>
                  {status && <span className={cn("shrink-0 rounded-[4px] px-1.5 py-0.5 text-[11px] font-semibold", status.cls)}>{status.text}</span>}
                  <ChevronDown size={16} className={cn("shrink-0 text-ink-3 transition-transform", isOpen && "rotate-180")} />
                </button>
                {isOpen && (
                  <div className="border-t border-line bg-card-2">
                    <Stints stints={h.stints} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
