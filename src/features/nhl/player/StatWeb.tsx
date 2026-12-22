import { useMemo } from "react";
import { PANEL } from "@/components/ui";
import { StatWeb, surname } from "@/features/common/StatWeb";
import { nhlStatWeb, POSITIONS } from "@/data/nhl/analysis";
import { useNv } from "./view";

/** His key numbers against regulars at his position, over what the next opponent gives up to it. */
export function NhlStatWeb() {
  const v = useNv();
  const web = useMemo(() => nhlStatWeb(v.w, v.pid, v.pos, v.nextOpp), [v.w, v.pid, v.pos, v.nextOpp]);
  if (!web) return null;
  const plural = POSITIONS.find((p) => p.key === v.pos)?.plural?.toLowerCase() ?? "players";
  const them = v.nextOpp != null ? v.asTeam(v.nextOpp).abbr : undefined;
  const last = surname(v.player?.name);
  return (
    <section className={PANEL}>
      <header className="border-b border-line px-3.5 py-2.5">
        <h2 className="text-sm text-ink">Stat web</h2>
        <p className="mt-0.5 text-[11px] text-ink-3">{last} v other {plural}{them ? `, and what ${them} gives up to them` : ""}</p>
      </header>
      <div className="pt-3"><StatWeb axes={web.axes} pool={web.pool} teams={web.teams} me={last} them={them} poolLabel={`regular ${plural}`} /></div>
    </section>
  );
}
