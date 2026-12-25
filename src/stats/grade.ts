import type { Grade } from "@/data/types";

/**
 * Prop grade for one side (over or under) at one line.
 *
 * The grade used to be the opponent's defence rank alone, so any player facing a soft defence got
 * an A+. Now it weighs five things, each scored from -1 (against this side) to +1 (for it):
 *   model    0.33  the model's chance of this side at this line
 *   form     0.30  how often he has landed on this side: last 10, last 5 and the season
 *   matchup  0.22  the opponent's defence against his position for this stat, season and last 10
 *   minutes  0.10  his minutes lately against his season, since more minutes means more chances
 *   h2h      0.05  his record on this side against this opponent, when there are enough games
 * then scales the total down when the sample is small or his minutes swing a lot.
 * A+ also has to clear every gate: a clear model edge, a strong last 10, a favourable matchup
 * and a full sample. A has to avoid a bad matchup and still have a model edge.
 */

export type Side = "over" | "under";

export interface GradeInput {
  side: Side;
  line: number;
  /** His results for this market, newest first. */
  vals: number[];
  /** Minutes in the same games, newest first (optional). */
  mins?: number[];
  /** "snaps" when mins holds snap share (NFL), so the reason reads in per cent. */
  minsUnit?: "min" | "snaps";
  /** Model chance of this side at this line, push excluded from neither side. */
  pSide: number;
  projection?: number;
  yes?: boolean;
  /** Defence rank: 1 allows the least of this stat to his position, nTeams the most. */
  oppRank: number;
  nTeams: number;
  oppRankL10?: number;
  /** His results against this opponent. */
  h2h?: number[];
  /** For the written reasons. */
  oppAbbr?: string;
  posName?: string;
  statName?: string;
  allowed?: number;
  vsLeague?: number;
  /** Replaces the written matchup reason, for sports without team defences (darts). */
  matchupText?: string;
}

export interface GradeFactor {
  key: "model" | "form" | "matchup" | "minutes" | "h2h" | "sample";
  label: string;
  text: string;
  /** -1 to 1, for this side. */
  score: number;
}

export interface GradeResult {
  grade: Grade;
  score: number;
  factors: GradeFactor[];
  /** What capped it, if a gate held it below where the score would put it. */
  capped?: string;
}

const clamp = (x: number) => Math.max(-1, Math.min(1, x));
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const fmt = (x: number) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : x.toFixed(1));
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

const STEPS: [number, Grade][] = [[0.5, "A+"], [0.38, "A"], [0.28, "A-"], [0.19, "B+"], [0.1, "B"], [0.03, "B-"], [-0.04, "C+"], [-0.12, "C"], [-0.25, "D"]];
const ORDER: Grade[] = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "D", "F"];
const fromScore = (s: number): Grade => STEPS.find(([t]) => s >= t)?.[1] ?? "F";
const atMost = (g: Grade, cap: Grade): Grade => (ORDER.indexOf(g) < ORDER.indexOf(cap) ? cap : g);

export function gradeProp(i: GradeInput): GradeResult {
  const over = i.side === "over";
  const hit = (v: number) => (i.yes ? (over ? v > 0.5 : v < 0.5) : over ? v > i.line : v < i.line);
  const rate = (a: number[]) => (a.length ? a.filter(hit).length / a.length : 0.5);
  const n = i.vals.length;
  const l10 = i.vals.slice(0, 10), l5 = i.vals.slice(0, 5);
  const word = i.yes ? (over ? "yes" : "no") : `${i.side} ${fmt(i.line)}`;
  const factors: GradeFactor[] = [];

  // Model chance of this side.
  const model = clamp((i.pSide - 0.5) * 3);
  factors.push({
    key: "model", label: "Model", score: model,
    text: i.yes
      ? `Model gives ${pct(i.pSide)} for ${word}.`
      : `Projects ${i.projection != null ? fmt(i.projection) : "-"} against a line of ${fmt(i.line)}: a ${pct(i.pSide)} chance of the ${i.side}.`,
  });

  // Form on this side.
  const r10 = rate(l10), r5 = rate(l5), rs = rate(i.vals);
  const form = n ? clamp(((0.45 * r10 + 0.2 * r5 + 0.35 * rs) - 0.5) * 2.5) : 0;
  factors.push({
    key: "form", label: "Form", score: form,
    text: n ? `${word[0].toUpperCase()}${word.slice(1)} in ${l10.filter(hit).length} of his last ${l10.length}, ${l5.filter(hit).length} of 5, and ${i.vals.filter(hit).length} of ${n} this season.` : "No games yet this season.",
  });

  // Matchup: soft defence helps overs, tough helps unders.
  const soft = (r: number) => (r - (i.nTeams + 1) / 2) / ((i.nTeams - 1) / 2);
  const mRaw = i.oppRankL10 != null ? 0.7 * soft(i.oppRank) + 0.3 * soft(i.oppRankL10) : soft(i.oppRank);
  const matchup = clamp(over ? mRaw : -mRaw);
  const softRank = i.nTeams + 1 - i.oppRank;
  const where = i.oppRank > i.nTeams / 2 ? `${ordinal(softRank)} softest` : `${ordinal(i.oppRank)} toughest`;
  const allowed = i.allowed != null && i.statName ? `allow ${fmt(i.allowed)} ${i.statName} a game to ${i.posName ?? "his position"}` : `rank ${where} against ${i.posName ?? "his position"}`;
  const vs = i.vsLeague != null && Math.round(i.vsLeague * 100) !== 0 ? `, ${Math.abs(Math.round(i.vsLeague * 100))}% ${i.vsLeague > 0 ? "more" : "less"} than average` : "";
  const trend = i.oppRankL10 != null && Math.abs(i.oppRankL10 - i.oppRank) >= 6
    ? ` Over their last 10 they rank ${i.oppRankL10 > i.nTeams / 2 ? `${ordinal(i.nTeams + 1 - i.oppRankL10)} softest` : `${ordinal(i.oppRankL10)} toughest`}.` : "";
  factors.push({
    key: "matchup", label: "Matchup", score: matchup,
    text: i.matchupText ?? `${i.oppAbbr ?? "They"} ${allowed}${vs} (${where} of ${i.nTeams}).${trend}`,
  });

  // Minutes trend and steadiness.
  let minutes = 0, swing = 0;
  if (i.mins && i.mins.length >= 5) {
    const played = i.mins.filter((m) => m > 0);
    const season = mean(played), recent = mean(played.slice(0, 5));
    const sd = Math.sqrt(mean(played.map((m) => (m - season) ** 2)));
    swing = season ? sd / season : 0;
    const ratio = season ? recent / season - 1 : 0;
    minutes = clamp((over ? ratio : -ratio) * 3);
    const steady = swing < 0.18 ? "steady" : swing < 0.3 ? "a little up and down" : "up and down";
    factors.push({
      key: "minutes", label: "Minutes", score: minutes,
      text: i.minsUnit === "snaps"
        ? `${Math.round(recent)}% of snaps over his last 5, against ${Math.round(season)}% this season; his snap share is ${steady}.`
        : `${fmt(recent)} min a game over his last 5, against ${fmt(season)} this season; his minutes are ${steady}.`,
    });
  }

  // Head to head.
  let h2h = 0, h2hW = 0;
  if (i.h2h && i.h2h.length >= 2) {
    const r = rate(i.h2h);
    h2h = clamp((r - 0.5) * 2) * Math.min(1, i.h2h.length / 5);
    h2hW = 0.05;
    factors.push({ key: "h2h", label: "Head to head", score: h2h, text: `${i.h2h.filter(hit).length} of ${i.h2h.length} on the ${i.yes ? word : i.side} against ${i.oppAbbr ?? "them"}.` });
  }

  const w = { model: 0.33, form: 0.3, matchup: 0.22, minutes: i.mins && i.mins.length >= 5 ? 0.1 : 0 };
  let score = (w.model * model + w.form * form + w.matchup * matchup + w.minutes * minutes + h2hW * h2h) / (w.model + w.form + w.matchup + w.minutes + h2hW);

  // Less sure with a short record or swinging minutes.
  let conf = 1;
  if (n < 8) conf *= 0.6; else if (n < 15) conf *= 0.85;
  if (swing >= 0.3) conf *= 0.85;
  if (conf < 1) {
    factors.push({ key: "sample", label: "Sample", score: -(1 - conf), text: n < 15 ? `Only ${n} games this season, so the grade is held back.` : "His minutes swing a lot, so the grade is held back." });
  }
  score *= conf;

  let grade = fromScore(score);
  let capped: string | undefined;
  if (grade === "A+") {
    const miss = i.pSide < 0.6 ? "the model edge is not big enough" : r10 < 0.7 ? "his last 10 is not strong enough" : matchup < 0.2 ? "the matchup is not favourable enough" : n < 15 ? "the sample is too small" : null;
    if (miss) { grade = "A"; capped = `Not A+: ${miss}.`; }
  }
  if (grade === "A") {
    const miss = i.pSide < 0.56 ? "the model edge is small" : matchup < -0.2 ? "the matchup works against it" : null;
    if (miss) { grade = atMost(grade, "A-"); capped = `Held to A-: ${miss}.`; }
  }
  return { grade, score, factors, capped };
}

/** One line on why: the strongest point for it and, if there is one, the main point against. */
export function gradeSummary(r: GradeResult): string {
  const real = r.factors.filter((f) => f.key !== "sample");
  const best = [...real].sort((a, b) => b.score - a.score)[0];
  const worst = [...real].sort((a, b) => a.score - b.score)[0];
  const up = best && best.score > 0.15 ? `${best.label} is the main reason for it` : "Nothing stands out for it";
  const down = worst && worst.score < -0.15 ? `; ${worst.label.toLowerCase()} is the main worry` : "";
  return `${up}${down}.`;
}

/** A prop's grade for the side being viewed. */
export function gradeOf(p: { grade: Grade; grades?: Record<Side, GradeResult> }, side: Side): Grade {
  return p.grades?.[side]?.grade ?? p.grade;
}
/** Sort key for "best grade first" on a side. */
export function gradeScore(p: { oppRank: number; grades?: Record<Side, GradeResult> }, side: Side): number {
  return p.grades?.[side]?.score ?? (side === "over" ? p.oppRank : -p.oppRank) / 30;
}
