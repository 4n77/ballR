import { useState } from "react";
import { Link } from "react-router-dom";
import { Num, PANEL, Segmented } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useTimeZone } from "@/store/settings";
import { shortDate } from "@/lib/format";
import type { NhlWorld } from "@/data/nhl/world";
import type { RawFixture } from "@/data/nhl/types";
import { depthChart, type GoalieSlot, type Slot } from "@/data/nhl/depth";
import { AWAY_C, HOME_C } from "@/features/soccer/match/parts";
import { Crest, Face, nick } from "../common";

const ROLE: Record<string, string> = {
  LW: "Left wing: works the boards on the left, chases rebounds, backchecks.",
  C: "Centre: takes faceoffs and links defence and attack through the middle.",
  RW: "Right wing: works the boards on the right, chases rebounds, backchecks.",
  LD: "Left defence: protects the net, blocks shots, starts the breakout.",
  RD: "Right defence: protects the net, blocks shots, starts the breakout.",
  G: "Goalie: stops shots, controls rebounds and freezes play.",
};

/** Projected depth chart for both teams: four forward lines, three defence pairs, goalies. */
export function Lineups({ w, f }: { w: NhlWorld; f: RawFixture }) {
  const [team, setTeam] = useState<number>(f.a);
  return (
    <div className="space-y-3 px-3">
      <div className="lg:hidden">
        <Segmented
          value={String(team)}
          onChange={(v) => setTeam(Number(v))}
          options={[f.a, f.h].map((t) => ({ value: String(t), label: <span className="inline-flex items-center gap-1.5"><Crest w={w} id={t} size={16} />{nick(w, t)}</span> }))}
        />
      </div>
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        {[f.a, f.h].map((t) => (
          <div key={t} className={cn(t !== team && "hidden lg:block")}>
            <TeamDepth w={w} team={t} color={t === f.h ? HOME_C : AWAY_C} />
          </div>
        ))}
      </div>
      <p className="text-[11px] leading-snug text-ink-3">
        The feed has no official line combinations, so these are projected: who dressed in each team's last game, still fit, ranked by ice time over the last five games. Centres by ice time, then wingers two to a line, defence in pairs with left shots on the left. <span className="text-yellow">Off</span> marks a player on his off side or out of position. Minutes are his average over the last five.
      </p>
    </div>
  );
}

function TeamDepth({ w, team, color }: { w: NhlWorld; team: number; color: string }) {
  const tz = useTimeZone();
  const d = depthChart(w, team);
  return (
    <section className={PANEL}>
      <header className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
        <span className="h-4 w-1 rounded-full" style={{ background: color }} />
        <Crest w={w} id={team} size={20} />
        <h2 className="text-sm text-ink">{w.teams.get(team)?.name}</h2>
        {d.from != null && <span className="ml-auto text-[10px] text-ink-3">From {shortDate(new Date(d.from * 1000).toISOString(), tz)}</span>}
      </header>

      <Block title="Forwards" cols={["LW", "C", "RW"]}>
        {d.lines.map((l, i) => (
          <Row key={i} label={`L${i + 1}`} cells={l} w={w} team={team} top={i === 0} />
        ))}
      </Block>
      <Block title="Defence" cols={["LD", "RD"]}>
        {d.pairs.map((p, i) => (
          <Row key={i} label={`P${i + 1}`} cells={p} w={w} team={team} top={i === 0} />
        ))}
      </Block>

      <div className="border-t border-line px-3.5 py-2.5">
        <div className="mb-1.5 flex items-baseline justify-between">
          <span className="text-[11px] tracking-wider text-ink-3" title={ROLE.G}>GOALIES</span>
          <span className="text-[10px] text-ink-3">Starts in last 5</span>
        </div>
        <ul className="space-y-1.5">
          {d.goalies.map((g, i) => <GoalieRow key={g.id} w={w} g={g} team={team} starter={i === 0} />)}
        </ul>
      </div>

      {(d.extras.length > 0 || d.out.length > 0) && (
        <div className="space-y-2 border-t border-line px-3.5 py-2.5 text-xs">
          {d.extras.length > 0 && (
            <p className="text-ink-3">Extras: {d.extras.map((s, i) => <span key={s.id}>{i ? ", " : ""}<Link to={`/nhl/player/${s.id}`} className="text-ink-2 hover:text-accent">{w.players.get(s.id)?.short}</Link></span>)}</p>
          )}
          {d.out.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {d.out.map((o) => {
                const dtd = /day-to-day|questionable|probable/i.test(o.status);
                return (
                  <Link key={o.id} to={`/nhl/player/${o.id}`} className={cn("inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[11px]", dtd ? "bg-yellow-soft text-yellow" : "bg-neg-soft text-neg")}>
                    {w.players.get(o.id)?.short} <span className="opacity-75">{w.players.get(o.id)?.pos}</span> · {dtd ? "DTD" : "Out"}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Block({ title, cols, children }: { title: string; cols: string[]; children: React.ReactNode }) {
  const grid = cols.length === 3 ? "grid-cols-[22px_1fr_1fr_1fr]" : "grid-cols-[22px_1fr_1fr]";
  return (
    <div className="border-t border-line px-2.5 py-2.5 first-of-type:border-t-0 sm:px-3.5">
      <div className={cn("grid gap-1.5 pb-1.5 text-center text-[10px] tracking-wider text-ink-3", grid)}>
        <span className="text-left">{title === "Forwards" ? "F" : "D"}</span>
        {cols.map((c) => <span key={c} title={ROLE[c]}>{c}</span>)}
      </div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function Row({ label, cells, w, team, top }: { label: string; cells: (Slot | null)[]; w: NhlWorld; team: number; top: boolean }) {
  const grid = cells.length === 3 ? "grid-cols-[22px_1fr_1fr_1fr]" : "grid-cols-[22px_1fr_1fr]";
  return (
    <div className={cn("grid items-stretch gap-1.5", grid)}>
      <span className={cn("flex items-center text-[11px]", top ? "text-accent" : "text-ink-3")}>{label}</span>
      {cells.map((s, i) => <Cell key={i} s={s} w={w} team={team} />)}
    </div>
  );
}

function Cell({ s, w, team }: { s: Slot | null; w: NhlWorld; team: number }) {
  if (!s) return <span className="flex min-h-[74px] items-center justify-center rounded-md border border-dashed border-line text-[10px] text-ink-3">-</span>;
  const p = w.players.get(s.id);
  return (
    <Link to={`/nhl/player/${s.id}`} className="flex min-w-0 flex-col items-center gap-1 rounded-md bg-card-2 px-1 py-1.5 text-center transition-colors hover:bg-card-3">
      <Face w={w} id={s.id} team={team} size={30} />
      <span className="w-full truncate text-[11px] leading-tight text-ink">{p?.short ?? "?"}</span>
      <span className="flex flex-wrap items-center justify-center gap-x-1 text-[10px] leading-tight text-ink-3">
        <Num>{`${s.toi.toFixed(1)}m`}</Num>
        <span>·</span>
        <Num className="text-ink-2">{`${s.points}P`}</Num>
        {s.off && <span className="rounded-[3px] bg-yellow-soft px-1 text-[9px] text-yellow">Off</span>}
        {s.dtd && <span className="rounded-[3px] bg-yellow-soft px-1 text-[9px] text-yellow">DTD</span>}
      </span>
    </Link>
  );
}

function GoalieRow({ w, g, team, starter }: { w: NhlWorld; g: GoalieSlot; team: number; starter: boolean }) {
  const p = w.players.get(g.id);
  return (
    <li>
      <Link to={`/nhl/player/${g.id}?stat=saves`} className="flex items-center gap-2.5 rounded-md bg-card-2 px-2.5 py-1.5 hover:bg-card-3">
        <Face w={w} id={g.id} team={team} size={30} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-ink">{p?.short ?? "?"} {starter && <span className="ml-1 rounded-[3px] bg-accent-soft px-1 text-[9px] tracking-wider text-accent">LIKELY</span>}{g.dtd && <span className="ml-1 rounded-[3px] bg-yellow-soft px-1 text-[9px] text-yellow">DTD</span>}</span>
          <span className="block text-[11px] text-ink-3"><Num>{`${g.gp} GP`}</Num>{g.sv != null && <> · <Num>{g.sv.toFixed(3).replace(/^0/, "")}</Num> SV%</>}{g.gaa != null && <> · <Num>{g.gaa.toFixed(2)}</Num> GAA</>}</span>
        </span>
        <span className="flex gap-0.5" aria-label={`${g.starts5} of the last 5 starts`}>
          {[0, 1, 2, 3, 4].map((i) => <span key={i} className={cn("h-3 w-1.5 rounded-[1px]", i < g.starts5 ? "bg-accent" : "bg-card-3")} />)}
        </span>
      </Link>
    </li>
  );
}
