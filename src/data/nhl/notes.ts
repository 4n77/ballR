import type { NhlWorld } from "./world";
import type { Game } from "./analysis";

export interface GameNote { title: string; body: string }

const clock = (m: number) => `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, "0")}`;

/**
 * Why one of his games might not count like the others, from ice time against his usual and the box score:
 * a goalie pulled or hurt; a skater cut short by a misconduct or major, by a likely injury (missed the
 * team's next game, or listed now after his latest game) or, failing those, a benching or a knock.
 */
export function nhlNote(w: NhlWorld, pid: number, g: Game, all: Game[], usual: number, goalie: boolean): GameNote | undefined {
  if (g.toi <= 0) return undefined;
  const next = (w.byTeam.get(g.team) ?? []).filter((x) => x.t > g.t).sort((x, y) => x.t - y.t)[0];
  const missedNext = next ? !all.some((x) => x.game === next.id) : false;
  const latest = all[0]?.game === g.game;
  const inj = latest ? w.players.get(pid)?.inj : null;
  // The listing's note is a news line; keep only the body part it names, e.g. "(lower body)".
  const part = inj?.[1] ? /\(([a-z ]{3,24})\)/i.exec(inj[1])?.[1] ?? null : null;
  const listed = inj ? ` He is now listed ${inj[0].toLowerCase()}${part ? ` (${part})` : ""}.` : "";
  const hurtTitle = (base: string) => (part ? `${base}: ${part[0].toUpperCase()}${part.slice(1)}` : base);

  if (goalie) {
    if (g.stats.started !== 1 || g.toi >= 50) return undefined;
    const ga = g.stats.ga ?? 0, sa = g.stats.sa ?? 0;
    if (ga >= 3) return { title: "Pulled", body: `Pulled after ${clock(g.toi)}, having let in ${ga} on ${sa} shots.${missedNext ? " Didn't start the next game." : ""}` };
    if ((missedNext || inj) && g.toi < usual * 0.6) return { title: hurtTitle("Likely injury"), body: `Left after ${clock(g.toi)} with only ${ga} against, then ${missedNext ? "missed the next game" : "hasn't played since"}.${listed}` };
    return { title: "Left early", body: `Played ${clock(g.toi)} of the game with ${ga} against, so most likely a knock or a change of goalie.` };
  }

  if (usual < 10 || g.toi >= usual * 0.8) return undefined;
  const decided = Math.abs(g.gf - g.ga) >= 4;
  if (g.toi >= usual * 0.6 && !decided) return undefined;
  const head = `Played ${clock(g.toi)}, against his usual ${clock(usual)}.`;
  const pim = g.stats.pim ?? 0;
  if (pim >= 10) return { title: "Misconduct", body: `${head} Took ${pim} penalty minutes, including a misconduct, which kept him off the ice.` };
  if (pim >= 5) return { title: "Major penalty", body: `${head} Took a major (${pim} penalty minutes in all), most likely a fight.` };
  if (missedNext || inj) return { title: hurtTitle("Likely injury"), body: `${head} ${missedNext ? "Missed the team's next game" : "Hasn't played since"}, with no penalty trouble to explain it.${listed}` };
  const margin = Math.abs(g.gf - g.ga);
  if (margin >= 4 && g.toi < usual * 0.8) {
    return { title: "Blowout", body: `${g.gf > g.ga ? "Won" : "Lost"} ${Math.max(g.gf, g.ga)}-${Math.min(g.gf, g.ga)}. ${head} Top lines often get less ice once a game is decided.` };
  }
  if (latest && next == null) return undefined; // too soon to say
  return { title: "Short night", body: `${head} No penalty trouble and he played the next game, so more likely a benching or a knock.` };
}
