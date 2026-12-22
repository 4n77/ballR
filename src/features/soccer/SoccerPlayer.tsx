import { useMemo } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Empty, IconButton, Num, PANEL, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { tipOff } from "@/lib/format";
import { cn } from "@/lib/cn";
import { PLAYER_STATS } from "@/data/soccer/markets";
import type { PlayerStatKey } from "@/data/soccer/types";
import { Crest, Face, clubName, propsFor, useOdds, useSoccer } from "./common";

const POS: Record<string, string> = { G: "Goalkeeper", D: "Defender", M: "Midfielder", F: "Forward" };

/** One player's season: a bar per game for the chosen stat against the line, and his next match's chances. */
export function SoccerPlayer() {
  const { id } = useParams();
  const { data: w, loading, error } = useSoccer();
  const [q, setQ] = useSearchParams();
  const nav = useNavigate();
  const tz = useTimeZone();
  const odds = useOdds();
  const pid = Number(id);
  const p = w?.players.get(pid);
  const apps = useMemo(() => w?.apps.get(pid) ?? [], [w, pid]);
  const team = apps[0]?.team ?? p?.team ?? null;
  const stats = PLAYER_STATS.filter((s) => (p?.pos === "G" ? s.key === "saves" || s.key === "yellow" : s.key !== "saves"));
  const def = stats.find((s) => s.key === q.get("stat")) ?? stats[0];
  const line = Number(q.get("line") ?? def.lines[0]);
  const next = useMemo(() => {
    if (!w || team == null) return null;
    const fid = Number(q.get("f"));
    return w.fixture.get(fid) ?? w.fixtures.find((f) => f.h === team || f.a === team) ?? null;
  }, [w, team, q]);
  const prop = useMemo(() => (w && next ? propsFor(w, next).find((x) => x.player === pid && x.stat === def.key) : undefined), [w, next, pid, def.key]);

  if (error) return <Empty title="Couldn't load soccer" body={error.message} />;
  if (loading || !w) return <div className="space-y-3 p-3"><Skeleton className="h-20" /><Skeleton className="h-72" /></div>;
  if (!p && !apps.length) return <Empty title="Player not found" />;

  const set = (stat: PlayerStatKey, ln: number) => {
    const n = new URLSearchParams(q);
    n.set("stat", stat);
    n.set("line", String(ln));
    setQ(n, { replace: true });
  };
  const games = apps.slice(0, 20).slice().reverse();
  const values = games.map((a) => a.stats[def.key]);
  const max = Math.max(line + 1, ...values, 1);
  const rate = (n: number) => {
    const g = apps.slice(0, n);
    return g.length ? { hit: g.filter((a) => a.stats[def.key] > line).length, n: g.length } : null;
  };
  const season = apps.length;
  const avg = season ? apps.reduce((s, a) => s + a.stats[def.key], 0) / season : 0;
  const mins = apps.reduce((s, a) => s + a.min, 0);
  const l = prop?.lines.find((x) => x.line === line);

  return (
    <div className="mx-auto max-w-4xl pb-6">
      <div className="px-2 pt-2"><IconButton label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}><ArrowLeft size={18} /></IconButton></div>
      <header className="flex items-center gap-3 px-4 pb-3">
        <Face w={w} id={pid} team={team ?? undefined} size={56} />
        <div className="min-w-0">
          <h1 className="line-clamp-2 text-xl leading-tight text-ink sm:text-2xl">{p?.name ?? "Player"}</h1>
          <p className="mt-0.5 text-sm text-ink-3">{team != null ? clubName(w.teams.get(team)?.name ?? "") : ""} · {POS[p?.pos ?? ""] ?? p?.pos}</p>
          {p?.inj && <p className="mt-1 text-xs text-neg">{p.inj[0] === "injured" ? "Injured" : p.inj[0]}{p.inj[1] ? `: ${p.inj[1]}` : ""}{p.inj[2] ? `, back ${new Date(p.inj[2]).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}` : ""}</p>}
        </div>
      </header>

      <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 pb-3">
        {stats.map((s) => (
          <button key={s.key} onClick={() => set(s.key, s.lines[0])}
            className={cn("h-8 shrink-0 rounded-full border px-3 text-xs", s.key === def.key ? "border-accent text-accent" : "border-line-2 text-ink-2")}>
            {s.label}
          </button>
        ))}
      </div>

      <div className="space-y-3 px-3">
        <section className={PANEL + " p-3.5"}>
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            {def.lines.map((x) => (
              <button key={x} onClick={() => set(def.key, x)}
                className={cn("h-8 rounded-md border px-3 text-xs", x === line ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2")}>
                {Math.ceil(x)}+ {def.short}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {([["L5", rate(5)], ["L10", rate(10)], ["Season", rate(season)]] as const).map(([k, r]) => (
              <div key={k} className="rounded-lg border border-line bg-card-2 px-2.5 py-2">
                <div className="text-[11px] text-ink-3">{k}</div>
                <div className={cn("text-lg", r && r.hit / r.n >= 0.5 ? "text-pos" : "text-ink")}><Num>{r ? `${Math.round((r.hit / r.n) * 100)}%` : "-"}</Num></div>
                <div className="text-[10px] text-ink-3"><Num>{r ? `${r.hit}/${r.n}` : ""}</Num></div>
              </div>
            ))}
          </div>

          {/* Bars, oldest left. The dashed line is the chosen line. */}
          <div className="relative mt-4 h-44">
            <div className="absolute inset-x-0 border-t border-dashed border-accent" style={{ bottom: `${(line / max) * 100}%` }} />
            <div className="absolute inset-0 flex items-end gap-1">
              {games.map((a, i) => {
                const v = values[i];
                const hit = v > line;
                return (
                  <div key={a.match} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${v} v ${w.teams.get(a.opp)?.name}, ${a.min}'`}>
                    <span className={cn("mb-0.5 text-center text-[10px]", hit ? "text-pos" : "text-ink-3")}>{v}</span>
                    <div className={cn("rounded-t-[3px]", hit ? "bg-pos" : "bg-neg/50")} style={{ height: `${Math.max((v / max) * 100, 1.5)}%` }} />
                  </div>
                );
              })}
            </div>
          </div>
          <div className="mt-1 flex gap-1">
            {games.map((a) => (
              <div key={a.match} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
                <Crest w={w} id={a.opp} size={14} />
                <span className={cn("text-[9px]", a.started ? "text-ink-3" : "text-warn")}>{a.min}'</span>
              </div>
            ))}
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-line bg-line text-center">
            {[["Games", String(season)], ["Average", avg.toFixed(2)], ["Per 90", mins ? ((avg * season) / mins * 90).toFixed(2) : "-"]].map(([k, v]) => (
              <div key={k} className="bg-card px-2 py-1.5"><dt className="text-[10px] text-ink-3">{k}</dt><dd className="text-sm text-ink"><Num>{v}</Num></dd></div>
            ))}
          </dl>
          <p className="mt-2 text-[10px] text-ink-3">Minutes in orange were off the bench.</p>
        </section>

        {next && (
          <section className={PANEL + " p-3.5"}>
            <Link to={`/soccer/match/${next.id}?tab=players&stat=${def.key}&line=${line}`} className="flex items-center gap-2 text-sm text-ink hover:text-accent">
              <Crest w={w} id={next.h} size={20} /> {clubName(w.teams.get(next.h)?.name ?? "")} v {clubName(w.teams.get(next.a)?.name ?? "")} <Crest w={w} id={next.a} size={20} />
              <span className="ml-auto text-xs text-ink-3">{tipOff(new Date(next.t * 1000).toISOString(), tz)}</span>
            </Link>
            {prop && l ? (
              <dl className="mt-3 grid grid-cols-4 gap-px overflow-hidden rounded-md border border-line bg-line text-center">
                {[["Minutes", `~${Math.round(prop.expMin)}'`], ["Expected", prop.mean.toFixed(2)], ["Chance", `${Math.round(l.p * 100)}%`], ["Fair", odds(l.fair)]].map(([k, v]) => (
                  <div key={k} className="bg-card px-2 py-1.5"><dt className="text-[10px] text-ink-3">{k}</dt><dd className="text-sm text-ink"><Num>{v}</Num></dd></div>
                ))}
              </dl>
            ) : <p className="mt-2 text-xs text-ink-3">Not expected to play enough minutes for a price.</p>}
          </section>
        )}
      </div>
    </div>
  );
}
