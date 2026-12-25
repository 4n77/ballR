/**
 * Strength and weakness labels for an NHL player from this season's games, judged against his own group
 * (forwards, defencemen, goalies with 15+ games); "Elite" needs the top tenth. Form compares his last
 * five games with the rest, per 60 minutes so a change of line isn't read as form.
 */
import type { Trait } from "@/data/types";
import type { NhlWorld, Skate } from "./world";
import { overBy, pickTraits, ranker, underBy, ordinal, type TraitRule } from "@/lib/traits";

type Grp = "F" | "D" | "G";
const grpOf = (pos: string): Grp => (pos === "G" ? "G" : pos === "D" ? "D" : "F");
const WORD: Record<Grp, string> = { F: "forwards", D: "defencemen", G: "goalies" };
const KEYS = ["goals", "assists", "points", "sog", "hits", "blocks", "ppp", "pim", "toi", "fow", "fol", "take", "give"] as const;
type K = (typeof KEYS)[number];

function per(list: Skate[]) {
  const n = list.length || 1;
  const tot = Object.fromEntries(KEYS.map((k) => [k, list.reduce((a, s) => a + (s[k] ?? 0), 0)])) as Record<K, number>;
  const g = Object.fromEntries(KEYS.map((k) => [k, tot[k] / n])) as Record<K, number>;
  const p60 = (k: K) => (tot.toi ? (tot[k] / tot.toi) * 60 : 0);
  return { n: list.length, tot, g, p60 };
}

const cache = new WeakMap<NhlWorld, Map<Grp, Map<number, Record<K, number>>>>();
function pool(w: NhlWorld, grp: Grp) {
  let m = cache.get(w);
  if (!m) { m = new Map(); cache.set(w, m); }
  let p = m.get(grp);
  if (!p) {
    p = new Map();
    for (const [pid, list] of w.skates) {
      if (grpOf(w.players.get(pid)?.pos ?? "C") !== grp || list.length < 15) continue;
      p.set(pid, per(list).g);
    }
    m.set(grp, p);
  }
  return p;
}

export function nhlTraits(w: NhlWorld, pid: number): Trait[] {
  const pl = w.players.get(pid);
  const grp = grpOf(pl?.pos ?? "C");
  const f1 = (x: number) => x.toFixed(1), f2 = (x: number) => x.toFixed(2), f0 = (x: number) => x.toFixed(0);

  if (grp === "G") {
    const gs = (w.goalieGames.get(pid) ?? []).filter((g) => g.started);
    if (gs.length < 5) return [];
    const sa = gs.reduce((a, g) => a + g.sa, 0), sv = gs.reduce((a, g) => a + g.saves, 0), ga = gs.reduce((a, g) => a + g.ga, 0);
    const pct = sa ? sv / sa : 0;
    const l5 = gs.slice(0, 5), l5sa = l5.reduce((a, g) => a + g.sa, 0), l5pct = l5sa ? l5.reduce((a, g) => a + g.saves, 0) / l5sa : 0;
    const all = [...w.goalieGames.values()].map((l) => l.filter((g) => g.started)).filter((l) => l.length >= 10)
      .map((l) => { const a = l.reduce((x, g) => x + g.sa, 0); return a ? l.reduce((x, g) => x + g.saves, 0) / a : 0; });
    const r = ranker(all)(pct);
    const busy = sa / gs.length;
    return pickTraits([
      { key: "sv", kind: "strength", label: r.top ? "Elite goalie" : "Reliable in net", on: pct >= 0.912, score: (pct - 0.912) * 100 + (r.top ? 0.6 : 0.2), detail: () => `${(pct * 100).toFixed(1)}% save rate, ${f2((ga / gs.length))} goals against a start${r.of >= 15 ? `, ${ordinal(r.rank)} of ${r.of}` : ""}` },
      { key: "busy", kind: "strength", label: "Faces a lot of shots", on: busy >= 30, score: overBy(busy, 30), detail: () => `${f1(busy)} shots against a start: good for saves props` },
      { key: "hot", kind: "strength", label: "Hot streak", on: l5sa >= 100 && l5pct >= pct + 0.02, score: (l5pct - pct) * 50, detail: () => `${(l5pct * 100).toFixed(1)}% over his last 5 starts, ${(pct * 100).toFixed(1)}% on the season` },
      { key: "leaky", kind: "weakness", label: "Leaky", on: pct < 0.895, score: (0.895 - pct) * 100 + 0.3, detail: () => `${(pct * 100).toFixed(1)}% save rate, ${f2(ga / gs.length)} goals against a start` },
      { key: "cold", kind: "weakness", label: "Form dropping", on: l5sa >= 100 && l5pct <= pct - 0.02, score: (pct - l5pct) * 50 + 0.3, detail: () => `${(l5pct * 100).toFixed(1)}% over his last 5 starts, ${(pct * 100).toFixed(1)}% on the season` },
      { key: "quiet", kind: "weakness", label: "Few shots to face", on: busy < 25, score: underBy(busy, 25), detail: () => `${f1(busy)} shots against a start: caps his saves` },
    ]);
  }

  const list = w.skates.get(pid) ?? [];
  if (list.length < 8) return [];
  const me = per(list), g = me.g;
  const peers = pool(w, grp);
  const rankOf = (k: K) => ranker([...peers.values()].map((x) => x[k]))(g[k]);
  const rw = (k: K) => { const r = rankOf(k); return r.of >= 15 ? `, ${ordinal(r.rank)} of ${r.of} ${WORD[grp]}` : ""; };
  const elite = (k: K) => rankOf(k).top;
  const by = <T,>(x: Record<"F" | "D", T>) => x[grp as "F" | "D"];
  const shPct = me.tot.sog ? (me.tot.goals / me.tot.sog) * 100 : 0;
  const fo = me.tot.fow + me.tot.fol, foPct = fo ? (me.tot.fow / fo) * 100 : 0;
  const l5 = per(list.slice(0, 5)), rest = per(list.slice(5));
  const prod = (x: ReturnType<typeof per>) => x.p60("points") + 0.15 * x.p60("sog");
  const form = list.length >= 12 && prod(rest) > 0.8 ? prod(l5) / prod(rest) - 1 : 0;
  const toi5 = l5.g.toi;
  const pts5 = l5.tot.points;

  const rules: TraitRule[] = [
    { key: "pts", kind: "strength", label: elite("points") ? "Elite producer" : "Point getter", on: g.points >= by({ F: 0.85, D: 0.55 }), score: overBy(g.points, by({ F: 0.85, D: 0.55 })) + (elite("points") ? 0.6 : 0.2), detail: () => `${f2(g.points)} points a game${rw("points")}` },
    { key: "sniper", kind: "strength", label: "Sniper", on: me.tot.goals >= 8 && shPct >= 15, score: overBy(shPct, 15) * 2 + 0.2, detail: () => `${me.tot.goals} goals on ${me.tot.sog} shots, ${f0(shPct)}%` },
    { key: "sog", kind: "strength", label: elite("sog") ? "Shot machine" : "Shoots a lot", on: g.sog >= by({ F: 3.2, D: 2.3 }), score: overBy(g.sog, by({ F: 3.2, D: 2.3 })) + 0.2, detail: () => `${f1(g.sog)} shots on goal a game${rw("sog")}` },
    { key: "pp", kind: "strength", label: "Power-play weapon", on: g.ppp >= 0.3, score: overBy(g.ppp, 0.3) + 0.2, detail: () => `${f2(g.ppp)} power-play points a game${rw("ppp")}` },
    { key: "hits", kind: "strength", label: "Physical", on: g.hits >= by({ F: 2.5, D: 2.5 }), score: overBy(g.hits, 2.5), detail: () => `${f1(g.hits)} hits a game${rw("hits")}` },
    { key: "blk", kind: "strength", label: "Shot blocker", on: g.blocks >= by({ F: 1.1, D: 2 }), score: overBy(g.blocks, by({ F: 1.1, D: 2 })), detail: () => `${f1(g.blocks)} blocks a game${rw("blocks")}` },
    { key: "fo", kind: "strength", label: "Faceoff winner", on: fo / me.n >= 8 && foPct >= 54, score: overBy(foPct, 54) * 3, detail: () => `${f0(foPct)}% on ${f1(fo / me.n)} faceoffs a game` },
    { key: "toi", kind: "strength", label: "Big minutes", on: g.toi >= by({ F: 19, D: 23 }), score: overBy(g.toi, by({ F: 19, D: 23 })), detail: () => `${f1(g.toi)} minutes a game${rw("toi")}` },
    { key: "hot", kind: "strength", label: "Heating up", on: form >= 0.3 || pts5 >= 7, score: Math.max(form, pts5 / 12) + 0.3, detail: () => `${pts5} points and ${l5.tot.sog} shots over his last 5, minutes held level` },
    { key: "take", kind: "strength", label: "Takes the puck away", on: g.take >= 1, score: overBy(g.take, 1), detail: () => `${f1(g.take)} takeaways a game` },

    { key: "form-", kind: "weakness", label: "Form dropping", on: form <= -0.35 && pts5 <= 2, score: -form + 0.3, detail: () => `${pts5} points and ${l5.tot.sog} shots over his last 5, minutes held level` },
    { key: "cold", kind: "weakness", label: "Snakebitten", on: me.tot.sog >= 50 && shPct < 6, score: underBy(shPct, 6) + 0.3, detail: () => `${me.tot.goals} goals on ${me.tot.sog} shots, ${f1(shPct)}%` },
    { key: "few", kind: "weakness", label: "Rarely shoots", on: g.sog < by({ F: 1.5, D: 1 }), score: underBy(g.sog, by({ F: 1.5, D: 1 })), detail: () => `${f1(g.sog)} shots on goal a game` },
    { key: "low", kind: "weakness", label: "Bottom-six minutes", on: grp === "F" && g.toi < 13, score: underBy(g.toi, 13) + 0.2, detail: () => `${f1(g.toi)} minutes a game` },
    { key: "slip", kind: "weakness", label: "Minutes slipping", on: g.toi >= 12 && toi5 <= g.toi - 2, score: (g.toi - toi5) / g.toi + 0.2, detail: () => `${f1(toi5)} minutes over his last 5, ${f1(g.toi)} on the season` },
    { key: "fo-", kind: "weakness", label: "Loses faceoffs", on: fo / me.n >= 8 && foPct < 46, score: underBy(foPct, 46) * 3, detail: () => `${f0(foPct)}% on ${f1(fo / me.n)} faceoffs a game` },
    { key: "pim", kind: "weakness", label: "Penalty prone", on: g.pim >= 1.1, score: overBy(g.pim, 1.1), detail: () => `${f1(g.pim)} penalty minutes a game` },
    { key: "give", kind: "weakness", label: "Coughs it up", on: g.give >= 1.2, score: overBy(g.give, 1.2), detail: () => `${f1(g.give)} giveaways a game` },
    { key: "nopp", kind: "weakness", label: "No power-play role", on: grp === "F" && g.toi >= 14 && g.ppp < 0.05 && me.n >= 15, score: 0.3, detail: () => `${me.tot.ppp} power-play points in ${me.n} games` },
  ];
  return pickTraits(rules);
}
