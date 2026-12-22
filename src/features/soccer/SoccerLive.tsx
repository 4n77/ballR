import { useMemo } from "react";
import { Empty, Num, PANEL, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { LIVE_URL, useLiveList } from "@/data/soccer/live";
import { useSoccer } from "./common";
import { FixtureCard } from "./SoccerHome";
import { LiveDot } from "./match/Live";

/** Matches in play across the covered leagues, then the next ones to kick off. */
export function SoccerLive() {
  const { data: w, loading, error } = useSoccer();
  const tz = useTimeZone();
  const live = useLiveList();
  const now = Date.now() / 1000;
  const { playing, soon } = useMemo(() => {
    if (!w) return { playing: [], soon: [] };
    const st = live.data;
    const playing = w.fixtures.filter((f) => st?.get(f.id)?.live);
    const soon = w.fixtures.filter((f) => !st?.get(f.id)?.live && !st?.get(f.id)?.finished && f.t > now - 600).sort((a, b) => a.t - b.t).slice(0, 8);
    return { playing, soon };
  }, [w, live.data, now]);

  if (error) return <Empty title="Couldn't load soccer" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-10" /><Skeleton className="h-64" /></div>;

  return (
    <div className="mx-auto max-w-3xl space-y-3 px-3 pt-3 pb-6">
      <div className="flex items-center gap-2 px-1">
        <h1 className="text-xl text-ink">Live</h1>
        {playing.length > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-neg-soft px-2 py-0.5 text-xs text-neg"><LiveDot /> <Num>{String(playing.length)}</Num> in play</span>}
      </div>
      {!LIVE_URL && (
        <section className={PANEL + " p-4"}>
          <h2 className="text-sm text-ink">Live isn't switched on yet</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-3">Live scores, live odds and in-play chances need the live feed connected. Kick-off times below are from the regular data.</p>
        </section>
      )}
      {playing.length > 0 && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 px-1 text-sm text-neg"><LiveDot /> In play</h2>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">{playing.map((f) => <FixtureCard key={f.id} w={w} f={f} tz={tz} live={live.data?.get(f.id)} />)}</div>
        </section>
      )}
      <section className="space-y-2">
        <h2 className="px-1 text-sm text-ink">Up next</h2>
        {soon.length ? (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {soon.map((f) => <FixtureCard key={f.id} w={w} f={f} tz={tz} live={live.data?.get(f.id)} />)}
          </div>
        ) : <p className={PANEL + " px-3.5 py-4 text-sm text-ink-3"}>No fixtures in the next seven days.</p>}
      </section>
      <p className="px-1 text-[11px] text-ink-3">Open a match in play for its live score, stats, live prices and chances from the current minute: team to score next, total goals, result, both teams to score and anytime goalscorer.</p>
    </div>
  );
}
