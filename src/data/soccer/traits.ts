/**
 * Strength and weakness labels for a footballer, from this season's appearances. Rates are per 90 minutes
 * and judged against his own position (keepers, defenders, midfielders, forwards with 600+ minutes);
 * "Elite" needs the top tenth. Form compares his last five appearances with the rest, per 90.
 */
import type { Trait } from "@/data/types";
import type { SoccerWorld } from "./world";
import type { App } from "./types";
import { overBy, pickTraits, ranker, underBy, ordinal, type TraitRule } from "@/lib/traits";

type Pos = "G" | "D" | "M" | "F";
const WORD: Record<Pos, string> = { G: "keepers", D: "defenders", M: "midfielders", F: "forwards" };
const KEYS = ["goals", "assists", "shots", "sot", "tackles", "passes", "fouled", "fouls", "yellow", "saves", "xg", "xa"] as const;
type K = (typeof KEYS)[number];

function per90(apps: App[]) {
  const min = apps.reduce((a, x) => a + x.min, 0);
  const tot = Object.fromEntries(KEYS.map((k) => [k, apps.reduce((a, x) => a + (Number.isFinite(x.stats[k]) ? x.stats[k] : 0), 0)])) as Record<K, number>;
  const p = Object.fromEntries(KEYS.map((k) => [k, min ? (tot[k] / min) * 90 : 0])) as Record<K, number>;
  return { min, tot, p };
}

const cache = new WeakMap<SoccerWorld, Map<Pos, Map<number, Record<K, number>>>>();
function pool(w: SoccerWorld, pos: Pos) {
  let m = cache.get(w);
  if (!m) { m = new Map(); cache.set(w, m); }
  let p = m.get(pos);
  if (!p) {
    p = new Map();
    for (const [pid, apps] of w.apps) {
      if ((w.players.get(pid)?.pos ?? "M") !== pos) continue;
      const r = per90(apps);
      if (r.min >= 600) p.set(pid, r.p);
    }
    m.set(pos, p);
  }
  return p;
}

export function soccerTraits(w: SoccerWorld, pid: number): Trait[] {
  const apps = w.apps.get(pid) ?? [];
  const pos = (["G", "D", "M", "F"].includes(w.players.get(pid)?.pos ?? "") ? w.players.get(pid)!.pos : "M") as Pos;
  const me = per90(apps);
  if (apps.length < 5 || me.min < 300) return [];
  const { p, tot, min } = me;
  const peers = pool(w, pos);
  const rankOf = (k: K) => ranker([...peers.values()].map((x) => x[k]))(p[k]);
  // Ranks only once he has the minutes the pool needs: small samples make per-90 rates jumpy.
  const ranked = min >= 600;
  const rankWord = (k: K) => { const r = rankOf(k); return ranked && r.of >= 15 && r.rank <= r.of / 4 ? `, ${ordinal(r.rank)} of ${r.of} ${WORD[pos]}` : ""; };
  const elite = (k: K) => ranked && rankOf(k).top;
  const f1 = (x: number) => x.toFixed(1), f2 = (x: number) => x.toFixed(2), f0 = (x: number) => x.toFixed(0);
  const by = <T,>(x: Record<Pos, T>) => x[pos];

  const starts = apps.filter((a) => a.started);
  const startMin = starts.length ? starts.reduce((a, x) => a + x.min, 0) / starts.length : 0;
  const startShare = apps.length ? starts.length / apps.length : 0;
  const finish = tot.goals - tot.xg;
  const onTarget = tot.shots ? Math.round((tot.sot / tot.shots) * 100) : 0;
  const l5 = per90(apps.slice(0, 5)), rest = per90(apps.slice(5));
  const att = (x: Record<K, number>) => x.shots + 2 * (x.xg + x.xa);
  const form = apps.length >= 10 && rest.min >= 450 && l5.min >= 250 && att(rest.p) >= 1.6 ? att(l5.p) / att(rest.p) - 1 : 0;
  const ga5 = apps.slice(0, 5).reduce((a, x) => a + x.stats.goals + x.stats.assists, 0);

  const rules: TraitRule[] = pos === "G" ? [
    { key: "saves", kind: "strength", label: elite("saves") ? "Elite shot stopper" : "Busy keeper", on: p.saves >= 3.2, score: overBy(p.saves, 3.2) + 0.3, detail: () => `${f1(p.saves)} saves a game${rankWord("saves")}` },
    { key: "quiet", kind: "weakness", label: "Few saves to make", on: p.saves < 2.2, score: underBy(p.saves, 2.2), detail: () => `${f1(p.saves)} saves a game: his defence keeps shots away` },
  ] : [
    { key: "fin", kind: "strength", label: "Clinical finisher", on: tot.goals >= 4 && finish >= 2, score: finish / 3 + 0.4, detail: () => `${tot.goals} goals from ${f1(tot.xg)} xG, ${f1(finish)} above` },
    { key: "goals", kind: "strength", label: elite("goals") ? "Elite goalscorer" : "Regular scorer", on: p.goals >= by({ G: 9, D: 0.15, M: 0.3, F: 0.5 }), score: overBy(p.goals, by({ G: 9, D: 0.15, M: 0.3, F: 0.5 })) + (elite("goals") ? 0.6 : 0.2), detail: () => `${f2(p.goals)} goals a game, ${f2(p.xg)} xG${rankWord("goals")}` },
    { key: "shots", kind: "strength", label: elite("shots") ? "Shot monster" : "Shoots on sight", on: p.shots >= by({ G: 9, D: 1.3, M: 2.2, F: 3.2 }), score: overBy(p.shots, by({ G: 9, D: 1.3, M: 2.2, F: 3.2 })) + 0.2, detail: () => `${f1(p.shots)} shots a game${rankWord("shots")}` },
    { key: "acc", kind: "strength", label: "Hits the target", on: tot.shots >= 20 && onTarget >= 45, score: overBy(onTarget, 45) * 2, detail: () => `${onTarget}% of his ${tot.shots} shots on target` },
    { key: "xa", kind: "strength", label: elite("xa") ? "Elite chance creator" : "Chance creator", on: p.xa >= by({ G: 9, D: 0.12, M: 0.2, F: 0.2 }), score: overBy(p.xa, by({ G: 9, D: 0.12, M: 0.2, F: 0.2 })) + 0.2, detail: () => `${f2(p.xa)} expected assists a game, ${tot.assists} assists${rankWord("xa")}` },
    { key: "tkl", kind: "strength", label: elite("tackles") ? "Elite ball winner" : "Ball winner", on: p.tackles >= by({ G: 9, D: 2.4, M: 2.4, F: 1.4 }), score: overBy(p.tackles, by({ G: 9, D: 2.4, M: 2.4, F: 1.4 })) + 0.1, detail: () => `${f1(p.tackles)} tackles a game${rankWord("tackles")}` },
    { key: "pass", kind: "strength", label: "Metronome", on: p.passes >= by({ G: 99, D: 72, M: 65, F: 40 }), score: overBy(p.passes, by({ G: 99, D: 72, M: 65, F: 40 })), detail: () => `${f0(p.passes)} passes a game${rankWord("passes")}` },
    { key: "drawn", kind: "strength", label: "Draws fouls", on: min >= 450 && p.fouled >= 2.4, score: overBy(p.fouled, 2.2), detail: () => `Fouled ${f1(p.fouled)} times a game${rankWord("fouled")}` },
    { key: "hot", kind: "strength", label: "In form", on: form >= 0.4 || ga5 >= 4, score: Math.max(form, ga5 / 8) + 0.3, detail: () => `${ga5} goals and assists and ${f1(l5.p.shots)} shots a game over his last 5${rest.min >= 450 ? `, ${f1(rest.p.shots)} shots before` : ""}` },
    { key: "iron", kind: "strength", label: "Ever-present", on: apps.length >= 8 && startShare >= 0.9 && startMin >= 85, score: 0.3, detail: () => `Started ${starts.length} of ${apps.length}, ${f0(startMin)} minutes a start` },

    { key: "waste", kind: "weakness", label: "Wasteful finisher", on: tot.xg >= 3 && finish <= -2, score: -finish / 3 + 0.4, detail: () => `${tot.goals} goals from ${f1(tot.xg)} xG, ${f1(-finish)} below` },
    { key: "off", kind: "weakness", label: "Off target", on: tot.shots >= 20 && onTarget <= 28, score: underBy(onTarget, 28) * 2 + 0.2, detail: () => `${onTarget}% of his ${tot.shots} shots on target` },
    { key: "quiet", kind: "weakness", label: "Quiet in front of goal", on: pos === "F" && p.shots < 1.8, score: underBy(p.shots, 1.8) + 0.3, detail: () => `${f1(p.shots)} shots a game, low for a forward` },
    { key: "form-", kind: "weakness", label: "Form dropping", on: form <= -0.35, score: -form + 0.3, detail: () => `${f1(l5.p.shots)} shots and ${f2(l5.p.xg)} xG a game over his last 5, ${f1(rest.p.shots)} and ${f2(rest.p.xg)} before` },
    { key: "cards", kind: "weakness", label: "Card magnet", on: tot.yellow >= 4 && p.yellow >= 0.4, score: overBy(p.yellow, 0.4) + 0.2, detail: () => `${tot.yellow} yellows in ${f0(min / 90)} full games` },
    { key: "fouls", kind: "weakness", label: "Gives away fouls", on: min >= 450 && p.fouls >= 2.1, score: overBy(p.fouls, 2.1), detail: () => `${f1(p.fouls)} fouls a game` },
    { key: "rot", kind: "weakness", label: "Rotation risk", on: apps.length >= 8 && startShare < 0.5, score: underBy(startShare, 0.6) + 0.2, detail: () => `Started ${starts.length} of ${apps.length} appearances` },
    { key: "early", kind: "weakness", label: "Subbed early", on: starts.length >= 5 && startMin < 70, score: underBy(startMin, 70) + 0.2, detail: () => `${f0(startMin)} minutes a start: props that need 90 are at risk` },
  ];
  return pickTraits(rules);
}
