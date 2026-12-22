import { Card, SectionHeader, Skeleton, leagueTeams } from "@/components/ui";
import { useAdapter, useAsync } from "@/data/hooks";
import { StatWeb, surname } from "@/features/common/StatWeb";
import { shortName } from "@/lib/format";
import { useView } from "../view";

/** His key numbers against peers at his position, over what tonight's opponent gives up to it. */
export function StatWebSection() {
  const v = useView();
  const adapter = useAdapter();
  const opp = v.data.opponent;
  const web = useAsync(() => adapter.getStatWeb?.(v.data.player.id, opp.id) ?? Promise.resolve(null), [v.data.player.id, opp.id, adapter.sport]);
  if (web.data === null || !adapter.getStatWeb) return null;
  const posName = adapter.positionNames[v.data.player.position] ?? `${v.data.player.position}s`;
  return (
    <Card>
      <SectionHeader title="Stat web" sub={<p className="text-xs text-ink-3">{shortName(v.data.player.name)} v other {posName}, and what {opp.abbr} gives up to them</p>} />
      {!web.data ? <Skeleton className="mx-4 mb-4 h-64" /> : (
        <StatWeb axes={web.data.axes} pool={web.data.pool} teams={web.data.teams || leagueTeams} me={surname(v.data.player.name)} them={opp.abbr} poolLabel={`regular ${posName}`} />
      )}
    </Card>
  );
}
