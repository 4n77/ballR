import { useState } from "react";
import { Link } from "react-router-dom";
import { Gauge, ShieldAlert } from "lucide-react";
import { Num, PANEL, Segmented } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { SoccerWorld } from "@/data/soccer/world";
import type { RawFixture } from "@/data/soccer/types";
import { expectedLineup, type Expected, type TeamLineup } from "@/data/soccer/lineup";
import { Crest, Face, clubName } from "../common";
import { AWAY_C, HOME_C } from "./parts";

const pctTone = (p: number) => (p >= 0.75 ? "bg-pos-soft text-pos" : p >= 0.45 ? "bg-yellow-soft text-yellow" : "bg-neg-soft text-neg");

/** Expected lineups for both sides: XI on a pitch, bench, doubts, and how much the game matters. */
export function Lineups({ w, f }: { w: SoccerWorld; f: RawFixture }) {
  const [team, setTeam] = useState<number>(f.h);
  return (
    <div className="space-y-3 px-3">
      <div className="lg:hidden">
        <Segmented
          value={String(team)}
          onChange={(v) => setTeam(Number(v))}
          options={[f.h, f.a].map((t) => ({ value: String(t), label: <span className="inline-flex items-center gap-1.5"><Crest w={w} id={t} size={16} />{clubName(w.teams.get(t)?.name ?? "")}</span> }))}
        />
      </div>
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        {[f.h, f.a].map((t) => (
          <div key={t} className={cn("space-y-3", t !== team && "hidden lg:block")}>
            <TeamPanel w={w} L={expectedLineup(w, f, t)} color={t === f.h ? HOME_C : AWAY_C} />
          </div>
        ))}
      </div>
      <p className="text-[11px] leading-snug text-ink-3">
        A confirmed XI from the feed is used as it is. Otherwise each player's start chance is his recent start rate (recent games count more), weighted towards past games that mattered about as much as this one: the opponent's table place, how close the odds are, rest since the last game and whether a bigger game follows within three days. Inside three days of kick-off the feed's predicted XI counts for 30%. Bench is the chance he comes on when he doesn't start, with his usual minutes.
      </p>
    </div>
  );
}

function TeamPanel({ w, L, color }: { w: SoccerWorld; L: TeamLineup; color: string }) {
  const imp = L.importance.score;
  const label = imp >= 0.7 ? "Full strength expected" : imp >= 0.45 ? "Usual side" : "Rotation likely";
  const tone = imp >= 0.7 ? "text-pos" : imp >= 0.45 ? "text-ink" : "text-yellow";
  return (
    <>
      <section className={PANEL}>
        <header className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
          <span className="h-4 w-1 rounded-full" style={{ background: color }} />
          <Crest w={w} id={L.team} size={20} />
          <h2 className="min-w-0 truncate text-sm text-ink">{clubName(w.teams.get(L.team)?.name ?? "")}</h2>
          <span className="ml-auto shrink-0 text-xs text-ink-2"><Num>{L.formation}</Num></span>
          <span className={cn("shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10px] tracking-wider",
            L.status === "confirmed" ? "bg-pos-soft text-pos" : L.status === "predicted" ? "bg-accent-soft text-accent" : "bg-card-3 text-ink-2")}>
            {L.status.toUpperCase()}
          </span>
        </header>
        <div className="flex items-center gap-3 px-3.5 py-2.5">
          <Gauge size={18} className={tone} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className={cn("text-sm", tone)}>{label}</span>
              <span className="text-[11px] text-ink-3">Importance <Num className="text-ink-2">{`${Math.round(imp * 100)}`}</Num></span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-card-3">
              <div className="h-full rounded-full" style={{ width: `${imp * 100}%`, background: imp >= 0.7 ? "var(--pos)" : imp >= 0.45 ? "var(--accent)" : "var(--yellow)" }} />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {L.importance.reasons.map((r) => (
                <span key={r.text} className={cn("rounded-[4px] px-1.5 py-0.5 text-[10px]", r.up ? "bg-pos-soft text-pos" : "bg-yellow-soft text-yellow")}>{r.text}</span>
              ))}
              <span className="rounded-[4px] bg-card-3 px-1.5 py-0.5 text-[10px] text-ink-2">
                <Num>{String(L.changes)}</Num> {L.changes === 1 ? "change" : "changes"} from the last XI
              </span>
            </div>
          </div>
        </div>
        <Pitch w={w} L={L} />
      </section>

      <section className={PANEL}>
        <header className="flex items-baseline justify-between border-b border-line px-3.5 py-2">
          <h3 className="text-sm text-ink">Starters</h3>
          <span className="text-[10px] text-ink-3">Last 5 · start · mins</span>
        </header>
        <ul className="divide-y divide-line">{L.xi.map((x) => <PlayerRow key={x.id} w={w} x={x} team={L.team} mode="start" />)}</ul>
      </section>

      <section className={PANEL}>
        <header className="flex items-baseline justify-between border-b border-line px-3.5 py-2">
          <h3 className="text-sm text-ink">Likely subs</h3>
          <span className="text-[10px] text-ink-3">Last 5 · comes on · mins</span>
        </header>
        {L.bench.length ? <ul className="divide-y divide-line">{L.bench.map((x) => <PlayerRow key={x.id} w={w} x={x} team={L.team} mode="sub" />)}</ul>
          : <p className="px-3.5 py-3 text-xs text-ink-3">No regular subs this season.</p>}
      </section>

      {(L.doubts.length > 0 || L.out.length > 0) && (
        <section className={PANEL + " space-y-2.5 px-3.5 py-2.5"}>
          {L.doubts.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] text-ink-3">Could start instead</div>
              <div className="flex flex-wrap gap-1.5">
                {L.doubts.map((x) => (
                  <Link key={x.id} to={`/soccer/player/${x.id}`} className="inline-flex items-center gap-1 rounded-[5px] bg-card-2 px-1.5 py-0.5 text-[11px] text-ink-2 hover:text-accent">
                    {w.players.get(x.id)?.short} <Num className="text-yellow">{`${Math.round(x.pStart * 100)}%`}</Num>
                  </Link>
                ))}
              </div>
            </div>
          )}
          {L.out.length > 0 && (
            <div>
              <div className="mb-1 flex items-center gap-1 text-[11px] text-ink-3"><ShieldAlert size={12} className="text-neg" /> Out</div>
              <div className="flex flex-wrap gap-1.5">
                {L.out.map((o) => (
                  <span key={o.id} title={o.why} className="rounded-[5px] bg-neg-soft px-1.5 py-0.5 text-[11px] text-neg">{w.players.get(o.id)?.short}</span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}

/** XI on a half pitch, keeper at the bottom. */
function Pitch({ w, L }: { w: SoccerWorld; L: TeamLineup }) {
  const rows = (["F", "M", "D", "G"] as const).map((p) => L.xi.filter((x) => x.pos === p)).filter((r) => r.length);
  return (
    <div className="relative mx-3.5 mb-3.5 overflow-hidden rounded-lg border border-line" style={{ background: "linear-gradient(180deg, color-mix(in srgb, var(--pos) 16%, var(--card-2)), color-mix(in srgb, var(--pos) 8%, var(--card-2)))" }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full opacity-30">
        <rect x="1" y="1" width="98" height="98" fill="none" stroke="var(--text-3)" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
        <line x1="1" y1="1" x2="99" y2="1" stroke="var(--text-3)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <rect x="25" y="82" width="50" height="17" fill="none" stroke="var(--text-3)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <rect x="39" y="93" width="22" height="6" fill="none" stroke="var(--text-3)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="relative flex flex-col gap-3 px-1.5 py-3">
        {rows.map((r, i) => (
          <div key={i} className="flex justify-around gap-1">
            {r.map((x) => <Chip key={x.id} w={w} x={x} team={L.team} />)}
          </div>
        ))}
      </div>
    </div>
  );
}

function Chip({ w, x, team }: { w: SoccerWorld; x: Expected; team: number }) {
  const p = w.players.get(x.id);
  return (
    <Link to={`/soccer/player/${x.id}`} className="flex w-[19%] min-w-0 max-w-20 flex-col items-center gap-0.5 text-center">
      <Face w={w} id={x.id} team={team} size={32} />
      <span className="w-full truncate text-[10px] leading-tight text-ink">{p?.short ?? "?"}</span>
      <Num className={cn("rounded-[3px] px-1 text-[9px] leading-tight", pctTone(x.pStart))}>{`${Math.round(x.pStart * 100)}%`}</Num>
    </Link>
  );
}

function PlayerRow({ w, x, team, mode }: { w: SoccerWorld; x: Expected; team: number; mode: "start" | "sub" }) {
  const p = w.players.get(x.id);
  const pr = mode === "start" ? x.pStart : x.pSub;
  const mins = mode === "start" ? x.minStart : x.minSub;
  return (
    <li>
      <Link to={`/soccer/player/${x.id}`} className="grid grid-cols-[1fr_auto_44px_40px] items-center gap-x-2.5 px-3.5 py-1.5 hover:bg-card-2">
        <span className="flex min-w-0 items-center gap-2">
          <Face w={w} id={x.id} team={team} size={28} />
          <span className="min-w-0">
            <span className="block truncate text-sm text-ink">{p?.short ?? "?"} <span className="text-[10px] text-ink-3">{x.pos}</span>{x.doubt && <span className="ml-1 rounded-[3px] bg-yellow-soft px-1 text-[9px] text-yellow">DOUBT</span>}</span>
            <span className="block text-[10px] text-ink-3">
              <Num>{`${x.starts} starts, ${x.apps} apps`}</Num>
              {mode === "start" && x.offAt != null && x.pOff >= 0.3 ? <> · off ~<Num>{`${x.offAt}'`}</Num> in <Num>{`${Math.round(x.pOff * 100)}%`}</Num></> : null}
            </span>
          </span>
        </span>
        <span className="flex gap-0.5" aria-label="Last five games">
          {x.last5.map((r, i) => (
            <span key={i} title={r === "S" ? "Started" : r === "B" ? "Off the bench" : "Did not play"}
              className={cn("flex h-4 w-4 items-center justify-center rounded-[3px] text-[8px]", r === "S" ? "bg-pos-soft text-pos" : r === "B" ? "bg-yellow-soft text-yellow" : "bg-card-3 text-ink-3")}>{r}</span>
          ))}
        </span>
        <Num className={cn("rounded-[4px] px-1 py-0.5 text-center text-xs", pctTone(pr))}>{`${Math.round(pr * 100)}%`}</Num>
        <Num className="text-right text-xs text-ink-2">{`${Math.round(mins)}'`}</Num>
      </Link>
    </li>
  );
}
