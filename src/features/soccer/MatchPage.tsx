import { useMemo } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Empty, IconButton, Num, PANEL, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import { GROUPS, PLAYER_STATS, type Market, type MarketGroup } from "@/data/soccer/markets";
import { leagueLogo, type SoccerWorld } from "@/data/soccer/world";
import type { PlayerStatKey, RawFixture } from "@/data/soccer/types";
import { Crest, Face, OutcomeCells, clubName, modelFor, propsFor, useOdds, useSoccer } from "./common";

type Tab = "markets" | "players" | "form";

export function MatchPage() {
  const { id } = useParams();
  const { data: w, loading, error } = useSoccer();
  const [q, setQ] = useSearchParams();
  const nav = useNavigate();
  const tz = useTimeZone();
  const f = w?.fixture.get(Number(id));
  const tab = (q.get("tab") as Tab) ?? "markets";
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(q);
    for (const [k, v] of Object.entries(patch)) { if (v == null) next.delete(k); else next.set(k, v); }
    setQ(next, { replace: true });
  };

  if (error) return <Empty title="Couldn't load soccer" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-32" /><Skeleton className="h-96" /></div>;
  if (!f) return <Empty title="Match not found" body="It may have finished. Fixtures cover the next seven days." />;

  const m = modelFor(w, f);
  const league = w.league.get(f.l);

  return (
    <div className="mx-auto max-w-4xl pb-6">
      <div className="flex items-center gap-2 px-2 pt-2">
        <IconButton label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}><ArrowLeft size={18} /></IconButton>
        <img src={leagueLogo(f.l)} alt="" className="h-5 w-5 rounded-full bg-white object-contain p-0.5" />
        <span className="truncate text-xs text-ink-3">{league?.name}{f.round ? ` · ${f.round.replace(/^Regular season · /, "")}` : ""}</span>
      </div>

      <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pt-2 pb-4">
        <TeamHead w={w} id={f.h} />
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="text-xs text-ink-2">{f.live ? <span className="text-neg">Live</span> : tipOff(new Date(f.t * 1000).toISOString(), tz)}</span>
          <span className="text-[11px] text-ink-3">xG</span>
          <span className="text-lg text-ink"><Num>{`${m.lh.toFixed(1)} - ${m.la.toFixed(1)}`}</Num></span>
        </div>
        <TeamHead w={w} id={f.a} />
      </header>

      <dl className="mx-3 mb-3 grid grid-cols-4 gap-px overflow-hidden rounded-lg border border-line bg-line text-center">
        {[
          ["Goals", (m.lh + m.la).toFixed(1)],
          ["Corners", (m.ch + m.ca).toFixed(1)],
          ["Yellows", (m.yh + m.ya).toFixed(1)],
          ["Penalty", `${Math.round(m.pen * 100)}%`],
        ].map(([k, v]) => (
          <div key={k} className="bg-card px-2 py-2">
            <dt className="text-[10px] text-ink-3">{k}</dt>
            <dd className="text-sm text-ink"><Num>{v}</Num></dd>
          </div>
        ))}
      </dl>
      {m.refName && <p className="-mt-1 mb-3 px-4 text-[11px] text-ink-3">Referee: {m.refName}</p>}

      <div className="mx-3 mb-3 grid grid-cols-3 gap-1.5">
        {(["markets", "players", "form"] as Tab[]).map((t) => (
          <button key={t} onClick={() => set({ tab: t === "markets" ? null : t })} aria-pressed={tab === t}
            className={cn("h-10 rounded-lg border text-sm capitalize transition-colors", tab === t ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>
            {t === "players" ? "Player props" : t}
          </button>
        ))}
      </div>

      {tab === "markets" && <Markets markets={m.markets} group={q.get("m") === "all" ? null : ((q.get("m") as MarketGroup) ?? "Result")} onGroup={(g) => set({ m: g ?? "all" })} />}
      {tab === "players" && <Players w={w} f={f} stat={(q.get("stat") as PlayerStatKey) ?? "goals"} line={q.get("line") ? Number(q.get("line")) : null} onPick={(s, l) => set({ stat: s, line: l == null ? null : String(l) })} />}
      {tab === "form" && <Form w={w} f={f} />}
    </div>
  );
}

function TeamHead({ w, id }: { w: SoccerWorld; id: number }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <Crest w={w} id={id} size={52} />
      <span className="text-base leading-tight text-ink">{clubName(w.teams.get(id)?.name ?? "")}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ markets */

function Markets({ markets, group, onGroup }: { markets: Market[]; group: MarketGroup | null; onGroup: (g: MarketGroup | null) => void }) {
  const shown = markets.filter((m) => group == null || m.group === group);
  return (
    <div className="space-y-3 px-3">
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {[null, ...GROUPS].map((g) => (
          <button key={g ?? "all"} onClick={() => onGroup(g)}
            className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", group === g ? "border-accent text-accent" : "border-line-2 text-ink-2")}>
            {g ?? "All"}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 [&>*]:min-w-0">
        {shown.map((m) => <MarketCard key={m.id} m={m} />)}
      </div>
      <p className="text-[11px] leading-snug text-ink-3">
        Chance is the model's. Fair is the price that breaks even on it. Book is the best price across bookmakers, with that bookmaker under it. Edge is the expected return at the typical bookmaker's price, after their margin. Goals lean on what the bookmakers' prices imply, so the main markets rarely show a big edge. Markets with no book price show the model only.
      </p>
    </div>
  );
}

function MarketCard({ m }: { m: Market }) {
  const priced = m.outcomes.some((o) => o.book);
  let lastLine: number | undefined;
  return (
    <section className={PANEL}>
      <header className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2">
        <span className="text-sm text-ink">{m.title}</span>
        {!priced && <span className="text-[10px] text-ink-3">Model only</span>}
      </header>
      <div className="grid grid-cols-[1fr_44px_44px_64px_58px] items-center gap-x-2 px-3.5 pt-1.5 text-[10px] text-ink-3">
        <span /><span className="text-right">Chance</span><span className="text-right">Fair</span><span className="text-right">Book</span><span className="text-right">Edge</span>
      </div>
      <ul className="px-3.5 pb-1.5">
        {m.outcomes.map((o) => {
          const split = m.lined && lastLine !== undefined && o.line !== lastLine;
          lastLine = o.line;
          return (
            <li key={o.key} className={cn("grid min-h-9 grid-cols-[1fr_44px_44px_64px_58px] items-center gap-x-2 py-1", split && "border-t border-line")}>
              <span className="line-clamp-2 min-w-0 text-sm leading-tight text-ink-2">{o.label}</span>
              <OutcomeCells o={o} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------------ player props */

function Players({ w, f, stat, line, onPick }: { w: SoccerWorld; f: RawFixture; stat: PlayerStatKey; line: number | null; onPick: (s: PlayerStatKey, l: number | null) => void }) {
  const odds = useOdds();
  const props = propsFor(w, f);
  const def = PLAYER_STATS.find((s) => s.key === stat) ?? PLAYER_STATS[0];
  const ln = line ?? def.lines[0];
  const rows = useMemo(() => props.filter((p) => p.stat === def.key).map((p) => ({ p, l: p.lines.find((x) => x.line === ln) }))
    .filter((r) => r.l).sort((a, b) => b.l!.p - a.l!.p).slice(0, 40), [props, def.key, ln]);
  const lineup = f.lineup ? (f.lineup.st === "confirmed" ? "Confirmed lineups" : "Predicted lineups") : "No lineups yet: minutes from recent games";
  return (
    <div className="space-y-3 px-3">
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {PLAYER_STATS.map((s) => (
          <button key={s.key} onClick={() => onPick(s.key, null)}
            className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", s.key === def.key ? "border-accent text-accent" : "border-line-2 text-ink-2")}>
            {s.label}
          </button>
        ))}
      </div>
      {def.lines.length > 1 && (
        <div className="flex gap-1.5">
          {def.lines.map((x) => (
            <button key={x} onClick={() => onPick(def.key, x)}
              className={cn("h-8 rounded-md border px-3 text-xs", x === ln ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2")}>
              {x}+
            </button>
          ))}
        </div>
      )}
      <section className={PANEL}>
        <header className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2">
          <span className="text-sm text-ink">{def.label} {Math.ceil(ln)}+</span>
          <span className="text-[10px] text-ink-3">{lineup}</span>
        </header>
        <div className="grid grid-cols-[1fr_40px_44px_48px] gap-x-2 px-3.5 pt-1.5 text-[10px] text-ink-3">
          <span /><span className="text-right">L10</span><span className="text-right">Chance</span><span className="text-right">Fair</span>
        </div>
        {rows.length ? (
          <ul>
            {rows.map(({ p, l }) => {
              const pl = w.players.get(p.player);
              const hits = p.recent.filter((r) => r.value > ln).length;
              return (
                <li key={p.player} className="border-b border-line last:border-b-0">
                  <Link to={`/soccer/player/${p.player}?stat=${def.key}&line=${ln}&f=${f.id}`} className="grid grid-cols-[1fr_40px_44px_48px] items-center gap-x-2 px-3.5 py-2 hover:bg-card-2">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Face w={w} id={p.player} team={p.team} size={32} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-ink">{pl?.short ?? pl?.name}</span>
                        <span className="block text-[11px] text-ink-3"><Num>{`~${Math.round(p.expMin)}'`}</Num> · <Num>{p.mean.toFixed(2)}</Num> exp</span>
                      </span>
                    </span>
                    <span className="text-right text-xs text-ink-2"><Num>{`${hits}/${p.recent.length}`}</Num></span>
                    <span className="text-right text-sm text-ink"><Num>{`${Math.round(l!.p * 100)}%`}</Num></span>
                    <span className="text-right text-xs text-ink-2"><Num>{odds(l!.fair)}</Num></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <p className="px-4 py-4 text-sm text-ink-3">No player has enough minutes this season for this market.</p>}
      </section>
      <p className="text-[11px] leading-snug text-ink-3">Bookmakers in this feed don't price player props, so these are the model's chances and fair odds. Compare them with your bookie's price.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ form */

function Form({ w, f }: { w: SoccerWorld; f: RawFixture }) {
  return (
    <div className="grid grid-cols-1 gap-3 px-3 md:grid-cols-2 [&>*]:min-w-0">
      {[f.h, f.a].map((t) => <TeamForm key={t} w={w} team={t} />)}
    </div>
  );
}

function TeamForm({ w, team }: { w: SoccerWorld; team: number }) {
  const ms = (w.byTeam.get(team) ?? []).slice(0, 10);
  const per = (fn: (home: boolean, m: (typeof ms)[number]) => number | null) => {
    const v = ms.map((m) => fn(m.h === team, m)).filter((x): x is number => x != null);
    return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : "-";
  };
  const rows: [string, string, string][] = [
    ["Goals", per((h, m) => (h ? m.s[0] : m.s[1])), per((h, m) => (h ? m.s[1] : m.s[0]))],
    ["xG", per((h, m) => (h ? m.sh : m.sa)?.[6] ?? null), per((h, m) => (h ? m.sa : m.sh)?.[6] ?? null)],
    ["Shots", per((h, m) => (h ? m.sh : m.sa)?.[3] ?? null), per((h, m) => (h ? m.sa : m.sh)?.[3] ?? null)],
    ["Corners", per((h, m) => (h ? m.sh : m.sa)?.[0] ?? null), per((h, m) => (h ? m.sa : m.sh)?.[0] ?? null)],
    ["Yellows", per((h, m) => (h ? m.sh : m.sa)?.[1] ?? null), per((h, m) => (h ? m.sa : m.sh)?.[1] ?? null)],
  ];
  return (
    <section className={PANEL}>
      <header className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
        <Crest w={w} id={team} size={22} />
        <span className="text-sm text-ink">{clubName(w.teams.get(team)?.name ?? "")}</span>
        <span className="ml-auto flex gap-1">
          {ms.slice(0, 6).map((m) => {
            const h = m.h === team;
            const gf = h ? m.s[0] : m.s[1];
            const ga = h ? m.s[1] : m.s[0];
            const r = gf > ga ? "W" : gf === ga ? "D" : "L";
            return (
              <span key={m.id} title={`${gf}-${ga} v ${clubName(w.teams.get(h ? m.a : m.h)?.name ?? "")}`}
                className={cn("flex h-5 w-5 items-center justify-center rounded-[4px] text-[10px]", r === "W" ? "bg-pos-soft text-pos" : r === "L" ? "bg-neg-soft text-neg" : "bg-card-3 text-ink-2")}>
                {r}
              </span>
            );
          })}
        </span>
      </header>
      <div className="grid grid-cols-[1fr_60px_60px] gap-x-2 px-3.5 pt-2 text-[10px] text-ink-3"><span>Last {ms.length}, a game</span><span className="text-right">For</span><span className="text-right">Against</span></div>
      <ul className="px-3.5 pb-2">
        {rows.map(([k, a, b]) => (
          <li key={k} className="grid grid-cols-[1fr_60px_60px] gap-x-2 py-1 text-sm">
            <span className="text-ink-2">{k}</span><Num className="text-right text-ink">{a}</Num><Num className="text-right text-ink">{b}</Num>
          </li>
        ))}
      </ul>
      <ul className="border-t border-line">
        {ms.slice(0, 6).map((m) => {
          const h = m.h === team;
          return (
            <li key={m.id} className="flex items-center gap-2 px-3.5 py-1.5 text-xs">
              <span className="w-12 text-ink-3">{new Date(m.t * 1000).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</span>
              <span className="text-ink-3">{h ? "v" : "@"}</span>
              <Crest w={w} id={h ? m.a : m.h} size={16} />
              <span className="min-w-0 flex-1 truncate text-ink-2">{clubName(w.teams.get(h ? m.a : m.h)?.name ?? "")}</span>
              <Num className="text-ink">{`${h ? m.s[0] : m.s[1]}-${h ? m.s[1] : m.s[0]}`}</Num>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
