import { useMemo } from "react";
import { PANEL } from "@/components/ui";
import { StatWeb, surname } from "@/features/common/StatWeb";
import { POSITIONS, soccerStatWeb } from "@/data/soccer/analysis";
import { useSv } from "./view";

/** His key numbers per 90 against regulars at his position, over what the next opponent gives up to it. */
export function SoccerStatWeb() {
  const v = useSv();
  const league = v.next?.l ?? v.all[0]?.league ?? null;
  const web = useMemo(() => (league == null ? null : soccerStatWeb(v.w, v.pid, v.pos, league, v.nextOpp)), [v.w, v.pid, v.pos, league, v.nextOpp]);
  if (!web) return null;
  const plural = POSITIONS.find((p) => p.key === v.pos)?.plural ?? "players";
  const them = v.nextOpp != null ? v.asTeam(v.nextOpp).abbr : undefined;
  const last = surname(v.player?.name);
  return (
    <section className={PANEL}>
      <header className="border-b border-line px-3.5 py-2.5">
        <h2 className="text-sm text-ink">Stat web</h2>
        <p className="mt-0.5 text-[11px] text-ink-3">{last} per 90 v other {plural} in this competition{them ? `, and what ${them} gives up to them a match` : ""}</p>
      </header>
      <div className="pt-3"><StatWeb axes={web.axes} pool={web.pool} teams={web.teams} me={last} them={them} poolLabel={`${plural} with 450+ minutes`} note="Him: per 90. Defence: per match, this competition." /></div>
    </section>
  );
}
