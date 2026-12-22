import type { SoccerWorld } from "./world";
import type { App } from "./types";

export interface GameNote { title: string; body: string }

const mm = (x: number) => `${Math.floor(x)}'`;

/**
 * Why one of his matches might not count like the others, from the card minutes and his minutes:
 * sent off; taken off soon after a team-mate's red; booked in the first half then off at half-time;
 * taken off early and then missed the next match or now listed injured (likely an injury); or off before 40'.
 * A starter's minutes are when he went off. Matches without card data only get the minutes-based notes.
 */
export function soccerNote(w: SoccerWorld, pid: number, a: App, apps: App[]): GameNote | undefined {
  const m = w.match.get(a.match);
  if (!m) return undefined;
  const home = a.home ? 1 : 0;
  const cards = m.cd ?? [];
  const off = a.min; // for a starter, the minute he went off
  const subbed = a.started && off < 85;

  const red = cards.find((c) => c[1] === pid && c[2] > 0);
  if (red) return { title: "Sent off", body: `Sent off at ${mm(red[0])} (${red[2] === 1 ? "second yellow" : "straight red"}). Played ${a.min} min.` };

  const mateRed = cards.find((c) => c[3] === home && c[1] !== pid && c[2] > 0 && subbed && off >= c[0] && off <= c[0] + 15);
  if (mateRed) {
    const who = w.players.get(mateRed[1])?.short ?? "a team-mate";
    return { title: "Off after a red card", body: `Taken off at ${mm(off)}, ${Math.max(0, Math.round(off - mateRed[0]))} min after ${who}'s red card at ${mm(mateRed[0])}, most likely to reshape the side with ten men.` };
  }

  const booked = cards.find((c) => c[1] === pid && c[2] === 0 && c[0] < 46);
  if (booked && a.started && off >= 44 && off <= 47) {
    return { title: "Booked, off at half-time", body: `Booked at ${mm(booked[0])} and taken off at half-time, most likely to avoid a second yellow.` };
  }

  if (a.started && off < 70) {
    // Did he miss his team's next match? And is he on the injury list now, with this his latest match?
    const next = (w.byTeam.get(a.team) ?? []).filter((x) => x.t > a.t).sort((x, y) => x.t - y.t)[0];
    const missedNext = next ? !apps.some((x) => x.match === next.id) : false;
    const latest = apps[0]?.match === a.match;
    const inj = latest ? w.players.get(pid)?.inj : null;
    if (inj || missedNext) {
      const listed = inj ? ` He is now listed ${inj[0].toLowerCase()}${inj[1] ? ` (${inj[1].toLowerCase()})` : ""}.` : "";
      return { title: inj?.[1] ? `Likely injury: ${inj[1]}` : "Likely injury", body: `Taken off at ${mm(off)}${missedNext ? " and missed the next match" : ""}, with no card to explain it.${listed}` };
    }
    if (off < 40) return { title: "Off early", body: `Taken off at ${mm(off)}. No card, and he played the next match, so most likely tactical or a knock.` };
  }
  return undefined;
}
