import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Lock } from "lucide-react";
import { Avatar, Card, Empty, GradeBadge, Num, Skeleton } from "@/components/ui";
import { useMarkets, useSlate } from "@/data/hooks";
import { useFeed } from "@/store/feed";
import { useTimeZone } from "@/store/settings";
import { SPORTS } from "@/data/sports";
import { formatLine, signed, tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import { CheatSheetBanner } from "../feed/PropsFeed";
import { CheatSheet } from "../feed/FeedSheets";
import { HitBar } from "../feed/HitBar";

export function Home() {
  const { data: slate, loading } = useSlate();
  const { visible, byId } = useMarkets();
  const tz = useTimeZone();
  const nav = useNavigate();
  const setGames = useFeed((s) => s.setGames);
  const setMarket = useFeed((s) => s.setMarket);

  const top = useMemo(() => {
    if (!slate) return [];
    const vis = new Set(visible.map((m) => m.id));
    const seen = new Set<string>();
    return slate.props
      .filter((p) => vis.has(p.marketId) && byId[p.marketId].kind === "ou" && p.lean === "over" && p.hits >= 7)
      .sort((a, b) => b.edge - a.edge)
      .filter((p) => (seen.has(p.playerId) ? false : (seen.add(p.playerId), true)))
      .slice(0, 6);
  }, [slate, visible, byId]);

  const propCount = useMemo(() => {
    const m = new Map<string, number>();
    slate?.props.forEach((p) => m.set(p.gameId, (m.get(p.gameId) ?? 0) + 1));
    return m;
  }, [slate]);

  if (loading || !slate) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-20" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  const today = new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(new Date());

  return (
    <div className="space-y-7 px-4 pt-6">
      <section>
        <p className="label">{today}</p>
        <h1 className="mt-1.5 text-3xl tracking-[-0.01em] text-ink">NBA slate</h1>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-3">
          <span><span className="text-ink"><Num>{String(slate.games.length)}</Num></span> games</span>
          <span><span className="text-ink"><Num>{slate.props.length.toLocaleString("en-AU")}</Num></span> props</span>
          <span><span className="text-ink"><Num>{String(Object.keys(slate.players).length)}</Num></span> players</span>
          {slate.source === "sample" && <span className="rounded-[4px] border border-line px-1.5 text-xs leading-5">Sample data</span>}
        </div>
      </section>

      <CheatSheetBanner slate={slate} />

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-lg text-ink">Top edges</h2>
          <Link to="/props" className="inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink">
            All props <ArrowRight size={14} />
          </Link>
        </div>
        {top.length === 0 ? (
          <Empty title="No strong edges yet" body="Check back once more lines are posted." />
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
            {top.map((p) => {
              const pl = slate.players[p.playerId];
              const m = byId[p.marketId];
              return (
                <button
                  key={p.id}
                  onClick={() => nav(`/player/${pl.id}?market=${p.marketId}`)}
                  className="rounded-lg border border-line bg-card p-3.5 text-left transition-colors hover:border-line-2"
                >
                  <div className="flex items-center gap-3">
                    <Avatar name={pl.name} team={slate.teams[pl.teamId].abbr} size={38} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-base text-ink">{pl.name}</div>
                      <div className="text-sm text-ink-3">
                        Over <Num>{formatLine(p.line)}</Num> {m.label}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-base text-pos"><Num>{`${signed(p.edge * 100, 0)}%`}</Num></div>
                      <div className="text-[10px] text-ink-3">EDGE</div>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <HitBar hits={p.l10.map((x) => x.hit)} className="flex-1" />
                    <GradeBadge grade={p.grade} />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg text-ink">Games</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {slate.games.map((g) => (
            <button
              key={g.id}
              onClick={() => { setGames([g.id]); setMarket("multi"); nav("/props"); }}
              className="group flex items-center gap-3 rounded-lg border border-line bg-card px-4 py-3.5 text-left transition-colors hover:border-line-2"
            >
              <div className="min-w-0 flex-1">
                <div className="text-base text-ink">
                  {slate.teams[g.awayId].abbr} <span className="text-ink-3">@</span> {slate.teams[g.homeId].abbr}
                </div>
                <div className="truncate text-xs text-ink-3">
                  {slate.teams[g.awayId].name} at {slate.teams[g.homeId].name}
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm text-ink-2">{tipOff(g.startsAt, tz)}</div>
                <div className="text-xs text-ink-3">{propCount.get(g.id) ?? 0} props</div>
              </div>
              <ArrowRight size={16} className="text-ink-3 transition-transform group-hover:translate-x-0.5" />
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-1 text-lg text-ink">More sports</h2>
        <p className="mb-3 text-sm text-ink-3">The same research tools, coming to these leagues.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {SPORTS.filter((s) => s.status === "soon").map((s) => (
            <Card key={s.id} aria-disabled className={cn("flex h-20 flex-col justify-between p-3 opacity-50")}>
              <span className="text-base text-ink">{s.short}</span>
              <span className="inline-flex items-center gap-1 text-[10px] tracking-wider text-ink-3"><Lock size={11} /> COMING SOON</span>
            </Card>
          ))}
        </div>
      </section>

      <CheatSheet slate={slate} />
    </div>
  );
}
