import type { GameRecord } from "@/stats/engine";
import type { StatLine } from "./types";

/**
 * Words and columns that differ between the sports sharing the basketball pages. Basketball is the
 * default; the NFL counts snap share where basketball counts minutes, kicks off instead of tipping
 * off, and plays weekly, so rest is a short week or a bye.
 */
export interface SportUi {
  /** What GameRecord.minutes holds. */
  min: { label: string; short: string; unit: string; max: number; regular: number };
  start: string;
  night: string;
  rest: { key: string; label: string; chip: string }[];
  restWord: (days: number, short: boolean) => string;
  shortRest: string;
  offenceLabel: string;
  dvpPace: { head: string; title: string };
  usage: string;
  overlays: { key: string; label: string }[];
  log: { key: string; label: string; get: (g: GameRecord) => number; fmt?: (g: GameRecord) => string }[];
  box: { label: string; get: (s: StatLine) => string | number }[];
  cells: (s: StatLine, g: GameRecord) => [string, string][];
  depthCols: [string, string, string];
  hiddenTabs: string[];
  /** Extra keys for "at least N" filters. */
  thresholdKeys: string[];
  venue: string;
}

/** Fouls, with how many came in the first quarter and half where play-by-play has them: "4 (Q1 2, 1H 3)". */
export const foulText = (s: StatLine) => (s.q1pf != null ? `${s.pf ?? 0} (Q1 ${s.q1pf}, 1H ${s.h1pf ?? 0})` : String(s.pf ?? 0));

/** Foul trouble: two in the first quarter, three by half-time, or five or more in the game. */
export const foulTrouble = (s: StatLine) => (s.q1pf ?? 0) >= 2 || (s.h1pf ?? 0) >= 3 || (s.pf ?? 0) >= 5;

const st = (k: string) => (g: GameRecord) => g.stats[k] ?? 0;

const BASKET: SportUi = {
  min: { label: "Minutes", short: "Min", unit: " min", max: 48, regular: 15 },
  start: "Tip-off",
  night: "Night",
  rest: [{ key: "b2b", label: "Back-to-back", chip: "B2B" }, { key: "1", label: "1 day", chip: "1 rest" }, { key: "2", label: "2 days", chip: "2 rest" }, { key: "3+", label: "3+ days", chip: "3+ rest" }],
  restWord: (d, short) => (short ? "Back-to-back" : `${d} day${d === 1 ? "" : "s"}`),
  shortRest: "Back-to-back",
  offenceLabel: "Pace",
  dvpPace: { head: "PACE", title: "Possessions a game" },
  usage: "usage",
  overlays: [{ key: "min", label: "Minutes" }, { key: "usg", label: "Usage %" }, { key: "fga", label: "FGA" }, { key: "fg3a", label: "3PA" }, { key: "dvp", label: "Opp DvP rank" }],
  log: [
    { key: "min", label: "MIN", get: (g) => g.minutes },
    { key: "pts", label: "PTS", get: st("pts") },
    { key: "reb", label: "REB", get: st("reb") },
    { key: "ast", label: "AST", get: st("ast") },
    { key: "fg3m", label: "3PM", get: st("fg3m"), fmt: (g) => `${g.stats.fg3m ?? 0}-${g.stats.fg3a ?? 0}` },
    { key: "fgm", label: "FG", get: st("fgm"), fmt: (g) => `${g.stats.fgm ?? 0}-${g.stats.fga ?? 0}` },
    { key: "ftm", label: "FT", get: st("ftm"), fmt: (g) => `${g.stats.ftm ?? 0}-${g.stats.fta ?? 0}` },
    { key: "stl", label: "STL", get: st("stl") },
    { key: "blk", label: "BLK", get: st("blk") },
    { key: "tov", label: "TO", get: st("tov") },
    { key: "pf", label: "PF", get: st("pf") },
    { key: "usg", label: "USG%", get: st("usg"), fmt: (g) => (g.stats.usg ?? 0).toFixed(0) },
  ],
  box: [
    { label: "MIN", get: (s) => Math.round(s.min ?? 0) }, { label: "PTS", get: (s) => s.pts ?? 0 }, { label: "REB", get: (s) => s.reb ?? 0 }, { label: "AST", get: (s) => s.ast ?? 0 },
    { label: "FG", get: (s) => `${s.fgm ?? 0}-${s.fga ?? 0}` }, { label: "3P", get: (s) => `${s.fg3m ?? 0}-${s.fg3a ?? 0}` }, { label: "FT", get: (s) => `${s.ftm ?? 0}-${s.fta ?? 0}` },
    { label: "STL", get: (s) => s.stl ?? 0 }, { label: "BLK", get: (s) => s.blk ?? 0 }, { label: "TO", get: (s) => s.tov ?? 0 }, { label: "PF", get: (s) => s.pf ?? 0 },
  ],
  cells: (s, g) => [["Min", String(g.minutes)], ["Usage", `${(s.usg ?? 0).toFixed(0)}%`], ["FG", `${s.fgm ?? 0}/${s.fga ?? 0}`], ["3P", `${s.fg3m ?? 0}/${s.fg3a ?? 0}`], ["Fouls", String(s.pf ?? 0)]],
  depthCols: ["Starter", "2nd", "3rd"],
  hiddenTabs: [],
  thresholdKeys: ["fga", "fg3a", "usg"],
  venue: "arena",
};

const NFL: SportUi = {
  min: { label: "Snap share", short: "Snap %", unit: "%", max: 100, regular: 35 },
  start: "Kick-off",
  night: "Prime time",
  rest: [{ key: "short", label: "Short week", chip: "Short week" }, { key: "normal", label: "Normal week", chip: "Normal week" }, { key: "bye", label: "Off a bye", chip: "Off a bye" }],
  restWord: (d, short) => (short ? "Short week" : d >= 10 ? "Off a bye" : `${d} days`),
  shortRest: "Short week",
  offenceLabel: "Points scored",
  dvpPace: { head: "PA/G", title: "Points allowed a game" },
  usage: "target share",
  overlays: [{ key: "min", label: "Snap %" }, { key: "tgt", label: "Targets" }, { key: "car", label: "Carries" }, { key: "att", label: "Pass att" }, { key: "dvp", label: "Opp DvP rank" }],
  log: [
    { key: "min", label: "SNAP%", get: (g) => g.minutes },
    { key: "cmp", label: "C/ATT", get: st("cmp"), fmt: (g) => `${g.stats.cmp ?? 0}/${g.stats.att ?? 0}` },
    { key: "pyd", label: "PASS YD", get: st("pyd") },
    { key: "ptd", label: "PASS TD", get: st("ptd") },
    { key: "int", label: "INT", get: st("int") },
    { key: "car", label: "CAR", get: st("car") },
    { key: "ryd", label: "RUSH YD", get: st("ryd") },
    { key: "tgt", label: "TGT", get: st("tgt") },
    { key: "rec", label: "REC", get: st("rec") },
    { key: "recyd", label: "REC YD", get: st("recyd") },
    { key: "td", label: "TD", get: st("td") },
    { key: "fpts", label: "FPTS", get: st("fpts"), fmt: (g) => (g.stats.fpts ?? 0).toFixed(1) },
  ],
  box: [
    { label: "SNAP%", get: (s) => Math.round(s.min ?? 0) }, { label: "C/ATT", get: (s) => (s.att ? `${s.cmp}/${s.att}` : "-") }, { label: "PASS", get: (s) => (s.att ? s.pyd : "-") },
    { label: "CAR", get: (s) => s.car ?? 0 }, { label: "RUSH", get: (s) => s.ryd ?? 0 }, { label: "TGT", get: (s) => s.tgt ?? 0 }, { label: "REC", get: (s) => s.rec ?? 0 },
    { label: "REC YD", get: (s) => s.recyd ?? 0 }, { label: "TD", get: (s) => (s.td ?? 0) + (s.ptd ?? 0) }, { label: "INT", get: (s) => (s.att ? s.int : "-") },
  ],
  cells: (s, g) => s.att >= 5
    ? [["Snap", `${g.minutes}%`], ["C/ATT", `${s.cmp}/${s.att}`], ["Pass", `${s.pyd} yd`], ["Rush", `${s.car}-${s.ryd}`]]
    : [["Snap", `${g.minutes}%`], ["Tgt", String(s.tgt ?? 0)], ["Catches", `${s.rec ?? 0} for ${s.recyd ?? 0}`], ["Rush", `${s.car ?? 0}-${s.ryd ?? 0}`]],
  depthCols: ["1st", "2nd", "3rd"],
  hiddenTabs: ["shooting"],
  thresholdKeys: ["tgt", "car", "att", "tshare"],
  venue: "stadium",
};

export const sportUi = (sport: string): SportUi => (sport === "nfl" ? NFL : BASKET);
