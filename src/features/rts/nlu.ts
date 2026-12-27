import type { SportId } from "@/data/types";
import type { Leg, Pool } from "./pool";

/**
 * Reads a message without any outside service: words are cleaned, misspellings are forgiven by
 * edit distance, and the request is broken into what it asks (intent) and what it's about
 * (sports, players, teams, stats, a line, a side, how many legs, what odds).
 */

export type Intent = "multi" | "best" | "perfect" | "grade" | "history" | "player" | "games" | "avg" | "help" | "hello" | "thanks" | "unknown";

export interface Parsed {
  raw: string;
  intent: Intent;
  sports: SportId[];
  /** "racing", "afl" and the like: named but not covered. */
  uncovered: string[];
  players: { name: string; sport: SportId; id: string; team: string; href: string }[];
  teams: { name: string; abbr: string; sport: SportId; id: string }[];
  comps: string[];
  stats: string[];
  side: "over" | "under" | null;
  line: number | null;
  legs: number | null;
  odds: number | null;
  when: "today" | "tomorrow" | "week" | null;
  sgm: boolean;
  mode: "safe" | "value" | "longshot" | null;
  props: boolean | null;
}

/* ------------------------------------------------------------ text helpers */

export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9.+%$@ ]+/g, " ").replace(/\s+/g, " ").trim();

/** Optimal string alignment distance, stopping early once it can't come in under `max`. */
export function dist(a: string, b: string, max = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      best = Math.min(best, d[i][j]);
    }
    if (best > max) return max + 1;
  }
  return d[a.length][b.length];
}
/** How many typos a word of this length may carry. */
const slack = (n: number) => (n <= 3 ? 0 : n <= 5 ? 1 : n <= 8 ? 2 : 3);
export const near = (a: string, b: string) => dist(a, b, slack(Math.min(a.length, b.length))) <= slack(Math.min(a.length, b.length));

/** Typos in command words: one slip under eight letters, two from eight up. */
const nearWord = (a: string, b: string) => { const k = Math.min(a.length, b.length) >= 8 ? 2 : 1; return dist(a, b, k) <= k; };

/* ------------------------------------------------------------ vocabulary */

const SPORT_WORDS: [SportId | string, string[]][] = [
  ["nba", ["nba", "basketball", "bball", "hoops", "hoop"]],
  ["euroleague", ["euroleague", "euroleage", "euro league", "euro basketball", "euroball"]],
  ["wnba", ["wnba"]],
  ["nfl", ["nfl", "american football", "gridiron", "nfl football"]],
  ["nhl", ["nhl", "hockey", "ice hockey"]],
  ["soccer", ["soccer", "football", "epl", "premier league", "prem", "la liga", "laliga", "serie a", "bundesliga", "ligue 1", "champions league", "ucl", "a league", "mls"]],
  ["darts", ["darts", "dart", "pdc"]],
  ["racing", ["racing", "horse racing", "horses", "horse", "gallops", "trots", "greyhounds", "dogs"]],
  ["afl", ["afl", "footy", "aussie rules"]],
  ["mlb", ["mlb", "baseball"]],
  ["tennis", ["tennis", "atp", "wta"]],
  ["cricket", ["cricket", "bbl", "big bash"]],
];
const COVERED = new Set(["nba", "euroleague", "wnba", "nfl", "nhl", "soccer", "darts"]);

/** Stat concepts: the words people use and the market labels they mean, lower case. */
export const CONCEPTS: { key: string; words: string[]; labels: string[] }[] = [
  { key: "pra", words: ["pra", "p r a", "pts reb ast", "points rebounds assists", "points rebounds and assists"], labels: ["pts+reb+ast"] },
  { key: "pr", words: ["p+r", "pts reb", "points rebounds", "points and rebounds", "pr"], labels: ["pts+reb"] },
  { key: "pa", words: ["p+a", "pts ast", "points assists", "points and assists", "pa"], labels: ["pts+ast"] },
  { key: "ra", words: ["r+a", "reb ast", "rebounds assists", "rebounds and assists", "ra"], labels: ["reb+ast"] },
  { key: "sb", words: ["stocks", "stl blk", "steals blocks", "steals and blocks"], labels: ["stl+blk"] },
  { key: "pts", words: ["points", "point", "pts", "pt", "pnts", "poitns", "scoring"], labels: ["points"] },
  { key: "reb", words: ["rebounds", "rebound", "reb", "rebs", "boards", "board", "rebounding"], labels: ["rebounds"] },
  { key: "ast", words: ["assists", "assist", "ast", "asts", "dimes", "dime", "assits"], labels: ["assists"] },
  { key: "fg3m", words: ["threes", "three", "3s", "3pm", "3pt", "3pts", "3 pointers", "three pointers", "triples", "treys", "3 pt", "3 point", "3pters"], labels: ["threes"] },
  { key: "stl", words: ["steals", "steal", "stl"], labels: ["steals"] },
  { key: "blk", words: ["blocks", "block", "blk", "blocked shots", "blocked"], labels: ["blocks", "blocked shots"] },
  { key: "tov", words: ["turnovers", "turnover", "tov", "tos"], labels: ["turnovers"] },
  { key: "dd", words: ["double double", "dbl dbl", "double dub", "dd"], labels: ["double double"] },
  { key: "td3", words: ["triple double", "trip dub", "triple dub"], labels: ["triple double"] },
  { key: "fgm", words: ["fgm", "field goals made", "field goals", "fg made"], labels: ["field goals made"] },
  { key: "fga", words: ["fga", "field goal attempts", "shot attempts"], labels: ["field goals attempted"] },
  { key: "ftm", words: ["ftm", "free throws", "free throws made", "ft made"], labels: ["ft made"] },
  { key: "fta", words: ["fta", "free throw attempts"], labels: ["ft attempted"] },
  { key: "fantasy", words: ["fantasy", "fantasy score", "fantasy points", "fpts", "prizepicks", "underdog"], labels: ["fantasy score (prizepicks)", "fantasy score (underdog)", "fantasy score (ppr)"] },
  { key: "first", words: ["first basket", "1st basket", "first bucket"], labels: ["first basket"] },
  { key: "pyd", words: ["passing yards", "pass yards", "pass yds", "passing yds", "passing"], labels: ["passing yards"] },
  { key: "ptd", words: ["passing tds", "passing touchdowns", "pass td", "pass tds"], labels: ["passing tds"] },
  { key: "cmp", words: ["completions", "completion", "comps"], labels: ["completions"] },
  { key: "att", words: ["pass attempts", "attempts"], labels: ["pass attempts"] },
  { key: "int", words: ["interceptions", "interception", "ints", "picks thrown"], labels: ["interceptions"] },
  { key: "ryd", words: ["rushing yards", "rush yards", "rush yds", "rushing yds", "rushing"], labels: ["rushing yards"] },
  { key: "rr", words: ["rush rec", "rush+rec", "rushing and receiving", "scrimmage yards"], labels: ["rush+rec yards"] },
  { key: "pr2", words: ["pass rush", "pass+rush"], labels: ["pass+rush yards"] },
  { key: "car", words: ["carries", "carry", "rush attempts"], labels: ["rush attempts"] },
  { key: "rec", words: ["receptions", "reception", "catches", "catch", "recs"], labels: ["receptions"] },
  { key: "recyd", words: ["receiving yards", "rec yards", "rec yds", "receiving yds", "receiving", "reciving yards"], labels: ["receiving yards"] },
  { key: "td", words: ["touchdowns", "touchdown", "tds", "anytime td", "anytime touchdown", "to score a td"], labels: ["touchdowns"] },
  { key: "td2", words: ["2+ tds", "2 tds", "two touchdowns"], labels: ["2+ tds"] },
  { key: "tgt", words: ["targets", "target", "tgts"], labels: ["targets"] },
  { key: "sack", words: ["sacks", "sack"], labels: ["to record a sack", "sacks taken"] },
  { key: "goals", words: ["goals", "goal", "anytime goal", "anytime scorer", "goalscorer", "goal scorer", "to score"], labels: ["goals"] },
  { key: "ga", words: ["goal or assist", "goal assist", "g+a", "score or assist", "goal contribution"], labels: ["goal or assist"] },
  { key: "shots", words: ["shots", "shot", "shots on goal", "sog"], labels: ["shots", "shots on goal"] },
  { key: "sot", words: ["shots on target", "sot", "on target"], labels: ["shots on target", "outside the box sot"] },
  { key: "saves", words: ["saves", "save", "svs"], labels: ["saves"] },
  { key: "hits", words: ["hits"], labels: ["hits"] },
  { key: "ppp", words: ["power play points", "powerplay points", "ppp"], labels: ["power-play points"] },
  { key: "fow", words: ["faceoffs", "faceoff", "faceoffs won", "fow"], labels: ["faceoffs won"] },
  { key: "gaa", words: ["goals against", "ga"], labels: ["goals against"] },
  { key: "so", words: ["shutout", "shut out", "clean sheet"], labels: ["shutout"] },
  { key: "cards", words: ["card", "cards", "yellow", "yellow card", "booked", "booking", "carded"], labels: ["yellow card"] },
  { key: "fouls", words: ["fouls", "foul", "fouls committed"], labels: ["fouls"] },
  { key: "tackles", words: ["tackles", "tackle"], labels: ["tackles"] },
  { key: "fouled", words: ["fouled", "times fouled", "fouls won", "fouls drawn"], labels: ["times fouled"] },
  { key: "d180", words: ["180s", "180", "one eighties"], labels: ["180s"] },
  { key: "davg", words: ["3 dart average", "3 dart avg", "dart average"], labels: ["3-dart average"] },
  { key: "dco", words: ["checkout", "checkout %", "checkouts", "check out"], labels: ["checkout %"] },
  { key: "dhc", words: ["highest checkout", "high checkout", "big finish"], labels: ["highest checkout"] },
  { key: "d140", words: ["140s", "140+", "140"], labels: ["140+ visits"] },
  { key: "d100", words: ["100s", "100+", "tons", "ton"], labels: ["100+ visits"] },
];
/** Game-market words: results, totals, both teams to score, corners. */
const GAME_WORDS: [string, string[]][] = [
  ["win", ["win", "winner", "moneyline", "ml", "h2h", "result", "to win", "match winner", "beat"]],
  ["total", ["total", "totals", "over under", "goals total"]],
  ["btts", ["btts", "both teams to score", "both score", "gg"]],
  ["corners", ["corners", "corner"]],
];

const INTENTS: [Intent, string[]][] = [
  ["multi", ["multi", "multis", "mutli", "muti", "parlay", "parlays", "parley", "acca", "accumulator", "sgm", "same game", "combo", "slip", "bet builder", "betbuilder", "build", "builder", "legs", "leg", "fold", "legger"]],
  ["perfect", ["100%", "100 %", "perfect", "never missed", "every game", "hit every", "hits every", "unbeaten", "streak", "streaks", "flawless", "hasnt missed", "cashed every"]],
  ["grade", ["grade", "rate", "rating", "sus", "viable", "viability", "worth", "good bet", "bad bet", "should i", "would you", "thoughts", "likely", "chance", "chances", "verdict", "legit", "safe bet", "is it good", "analyse", "analyze", "check", "assess"]],
  ["history", ["history", "h2h", "head to head", "against", "matchup", "match up", "record", "past games", "previous", "last time", "vs", "v"]],
  ["best", ["best", "top", "value", "edge", "edges", "good bets", "picks", "pick", "locks", "lock", "safest", "safe", "strongest", "bets", "plays", "recommend", "suggest", "what should", "who should", "tips", "tip", "smash", "hammer"]],
  ["avg", ["average", "averages", "avg", "averaging", "how many", "how much", "per game"]],
  ["games", ["games", "schedule", "fixtures", "whos playing", "who is playing", "what games", "slate", "matches", "playing tonight", "on tonight"]],
  ["help", ["help", "what can you do", "how do i", "how does this work", "commands", "examples", "options"]],
  ["hello", ["hi", "hey", "hello", "yo", "sup", "gday", "hiya", "morning", "evening"]],
  ["thanks", ["thanks", "thank you", "thx", "ty", "cheers", "legend", "goat"]],
];

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, double: 2, treble: 3, trixie: 3 };

/** Words that never start a player or team name. */
const STOP = new Set(["the", "a", "an", "me", "my", "i", "you", "u", "ur", "for", "to", "of", "on", "in", "at", "and", "or", "with", "from", "is", "are", "be", "it", "its", "this", "that", "what", "whats", "who", "whos", "how", "can", "could", "would", "should", "do", "does", "will", "give", "get", "find", "show", "make", "build", "need", "want", "some", "any", "all", "today", "tonight", "tomorrow", "game", "games", "bet", "bets", "odds", "line", "over", "under", "o", "u", "more", "less", "than", "leg", "legs", "multi", "please", "pls", "plz", "mate", "bro", "good", "bad", "best", "top", "vs", "v", "against", "history", "his", "her", "their", "player", "players", "team", "teams", "props", "prop", "grade", "rate", "sus", "chance", "likely", "worth", "hit", "rates", "rate", "graph", "chart", "stats", "stat", "next", "last", "season", "safe", "value", "lock", "locks", "week", "weekend", "across", "sports", "sport", "mix", "both", "each", "every", "per", "same", "slip", "fold", "picks", "pick", "about", "think", "thoughts", "go", "back", "take", "him", "them", "up", "out", "new", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "edge", "edges", "matchup", "win", "wins", "winner", "total", "goals", "score", "scorer", "points", "shots", "saves", "assists", "rebounds", "card", "cards"]);

/** Every word the vocabulary knows. A message word that is one of these is taken at face value, never as a typo of something else. */
const VOCAB = new Set<string>([
  ...STOP, "safer", "riskier", "bigger", "longer", "tonight", "today", "tomorrow", "week", "weekend", "legs", "leg", "bets", "bet", "best", "same", "mix", "multi", "multis", "sgm",
  ...[...SPORT_WORDS.flatMap(([, w]) => w), ...CONCEPTS.flatMap((c) => c.words), ...GAME_WORDS.flatMap(([, w]) => w), ...INTENTS.flatMap(([, w]) => w)].flatMap((w) => w.split(" ")),
]);

/* ------------------------------------------------------------ matching */

function phraseIn(text: string, toks: string[], phrase: string): boolean {
  if (phrase.includes(" ")) {
    if (text.includes(phrase)) return true;
    const ps = phrase.split(" ");
    for (let i = 0; i + ps.length <= toks.length; i++) if (ps.every((p, j) => p === toks[i + j] || (p.length > 3 && !VOCAB.has(toks[i + j]) && nearWord(p, toks[i + j])))) return true;
    return false;
  }
  if (/[^a-z]/.test(phrase) || phrase.length <= 3) return toks.includes(phrase);
  return toks.some((t) => t === phrase || (t.length > 3 && !VOCAB.has(t) && nearWord(t, phrase)));
}

/** Players and teams the message names, allowing for typos, nicknames and surnames alone. */
function findPeople(toks: string[], pool: Pool, sports: SportId[], original: string) {
  const withLegs = new Set(pool.legs.filter((l) => l.kind === "prop").map((l) => `${l.sport}|${l.whoId}`));
  const cand: { i: number; j: number; s: string }[] = [];
  for (let i = 0; i < toks.length; i++) {
    if (VOCAB.has(toks[i]) || /^[\d.+%$@]+$/.test(toks[i])) continue;
    for (let n = 1; n <= 3 && i + n <= toks.length; n++) {
      const span = toks.slice(i, i + n);
      if (span.some((t) => /^[\d.+%$@]+$/.test(t))) break;
      if (n > 1 && VOCAB.has(span[n - 1])) break;
      cand.push({ i, j: i + n, s: span.join(" ") });
    }
  }
  type Hit = { name: string; sport: SportId; id: string; team: string; href: string; score: number; i: number; j: number };
  const hits: Hit[] = [];
  const inSport = (s: SportId) => !sports.length || sports.includes(s);
  for (const p of pool.names) {
    const full = norm(p.name);
    const parts = full.split(" ");
    const last = parts[parts.length - 1];
    for (const c of cand) {
      let score = 0;
      if (c.s === full) score = 100;
      else if (c.s.length >= 5 && c.s.includes(" ") && near(c.s, full)) score = 90 - dist(c.s, full);
      else if (!c.s.includes(" ") && c.s.length >= 4 && last.length >= 4) {
        const allow = c.s.length >= 8 ? 2 : c.s.length >= 5 ? 1 : 0;
        if (c.s === last) score = 70;
        else if (allow && dist(c.s, last, allow) <= allow) score = 62 - dist(c.s, last, allow) * 4;
        else if (parts.length > 1 && c.s === parts[0] && c.s.length >= 5) score = 56;
      } else if (c.s.includes(" ") && parts.length >= 2) {
        // "lebron james" against "LeBron James Jr." or a two-word surname
        const tail = parts.slice(-c.s.split(" ").length).join(" ");
        if (near(c.s, tail)) score = 80;
      }
      if (!score) continue;
      if (withLegs.has(`${p.sport}|${p.id}`)) score += 12;
      if (!inSport(p.sport)) score -= 30;
      hits.push({ ...p, score, i: c.i, j: c.j });
    }
  }
  hits.sort((a, b) => b.score - a.score || (b.j - b.i) - (a.j - a.i));
  const taken = new Set<number>();
  const players: Hit[] = [];
  for (const h of hits) {
    if (h.score < 55) break;
    let clash = false;
    for (let k = h.i; k < h.j; k++) if (taken.has(k)) clash = true;
    if (clash) continue;
    // Several people share a surname: keep the best one, and only if it clearly leads.
    const rivals = hits.filter((x) => x.i === h.i && x.j === h.j && x.score === h.score && x.id !== h.id);
    if (rivals.length >= 3 && h.score < 80) continue;
    for (let k = h.i; k < h.j; k++) taken.add(k);
    players.push(h);
  }

  const teams: Parsed["teams"] = [];
  const upper = new Set((original.match(/\b[A-Z]{2,4}\b/g) ?? []).map((x) => x.toLowerCase()));
  for (const t of pool.teams) {
    if (!inSport(t.sport) && sports.length) continue;
    const name = norm(t.name), abbr = t.abbr.toLowerCase();
    const words = name.split(" ");
    const nick = words[words.length - 1];
    let hit = false;
    for (let i = 0; i < toks.length && !hit; i++) {
      if (taken.has(i)) continue;
      const tk = toks[i];
      if (VOCAB.has(tk) && tk !== abbr && tk !== nick) continue;
      if (abbr.length <= 4 && (abbr.length >= 3 ? tk === abbr && !STOP.has(tk) : upper.has(abbr) && tk === abbr)) hit = true;
      else if (tk.length >= 4 && nick.length >= 4 && !["city", "united", "town", "real", "club", "sport", "sporting", "athletic", "fc", "rovers", "wanderers", "albion", "county", "athletico"].includes(nick) && (tk === nick || (tk.length >= 6 && dist(tk, nick, 1) <= 1))) hit = true;
      else if (words.length > 1) {
        const span = toks.slice(i, i + words.length).join(" ");
        if (span.length >= 6 && near(span, name)) hit = true;
        const two = toks.slice(i, i + 2).join(" ");
        if (!hit && words.length > 2 && two.length >= 6 && near(two, words.slice(0, 2).join(" "))) hit = true;
      } else if (tk.length >= 5 && (tk === name || (tk.length >= 6 && dist(tk, name, 1) <= 1))) hit = true;
    }
    if (hit && !teams.some((x) => x.sport === t.sport && x.id === t.id)) teams.push(t);
  }
  return { players: players.map(({ score: _s, i: _i, j: _j, ...p }) => p), teams };
}

/* ------------------------------------------------------------ parse */

export function parse(raw: string, pool: Pool): Parsed {
  // Split "o25.5", "u2.5", "25+", "3leg" and "$10" into parts first.
  let text = norm(raw)
    .replace(/\b([ou])(\d+(?:\.\d+)?)\b/g, (_, s, n) => `${s === "o" ? "over" : "under"} ${n}`)
    .replace(/\b(\d+)\s*-?\s*(leg|legs|legger|fold|folds|picks?|teams?)\b/g, "$1 legs")
    .replace(/\b(\d+(?:\.\d+)?)\s*x\b/g, "odds $1")
    .replace(/\s+/g, " ");
  const toks = text.split(" ").filter(Boolean);
  const has = (p: string) => phraseIn(text, toks, p);

  const sports: SportId[] = [];
  const uncovered: string[] = [];
  for (const [id, words] of SPORT_WORDS) {
    if (words.some(has)) {
      if (COVERED.has(id)) sports.push(id as SportId); else uncovered.push(id);
    }
  }
  // "football" means soccer here unless American football or the NFL came up.
  if (sports.includes("nfl") && sports.includes("soccer") && !/soccer|epl|premier|liga|serie|bundesliga|ligue|champions|ucl|mls|prem/.test(text)) sports.splice(sports.indexOf("soccer"), 1);

  const comps = pool.comps.filter((c) => { const n = norm(c.name); return n.length >= 5 && (text.includes(n) || (n.split(" ").length === 1 && toks.some((t) => t.length >= 5 && near(t, n)))); }).map((c) => c.name);
  if (comps.length && !sports.includes("soccer") && pool.comps.some((c) => comps.includes(c.name) && c.sport === "soccer")) sports.push("soccer");

  const stats = CONCEPTS.filter((c) => c.words.some(has)).map((c) => c.key);
  // Combos win over their parts: "points rebounds assists" is PRA, not three stats.
  if (stats.includes("pra")) for (const k of ["pts", "reb", "ast", "pr", "pa", "ra"]) stats.splice(stats.indexOf(k), stats.includes(k) ? 1 : 0);
  for (const [combo, parts] of [["pr", ["pts", "reb"]], ["pa", ["pts", "ast"]], ["ra", ["reb", "ast"]], ["rr", ["ryd", "recyd"]], ["sot", ["shots"]], ["ga", ["goals", "ast"]], ["td2", ["td"]], ["dhc", ["dco"]], ["fouled", ["fouls"]], ["gaa", ["goals"]]] as const) {
    if (stats.includes(combo)) for (const k of parts) if (stats.includes(k)) stats.splice(stats.indexOf(k), 1);
  }
  if (/hits? (every|rate|in)|hit rates?|hitting/.test(text) && stats.includes("hits")) stats.splice(stats.indexOf("hits"), 1);
  const gameWords = GAME_WORDS.filter(([, ws]) => ws.some(has)).map(([k]) => k);

  let side: Parsed["side"] = null;
  if (/\b(over|overs|more than|at least|plus|\d+\+)/.test(text) || toks.includes("o")) side = "over";
  if (/\b(under|unders|less than|fewer than|at most)\b/.test(text) || toks.includes("u")) side = side ? null : "under";

  // Legs: "3 legs", "three leg", "treble".
  let legs: number | null = null;
  const lm = text.match(/\b(\d{1,2}) legs\b/);
  if (lm) legs = Number(lm[1]);
  else for (const [w, n] of Object.entries(NUMBER_WORDS)) if (new RegExp(`\\b${w}\\s*(leg|legs|legger|fold|picks?)\\b`).test(text) || (["double", "treble", "trixie"].includes(w) && toks.includes(w))) legs = n;
  if (legs != null) legs = Math.max(2, Math.min(15, legs));

  // Target odds: "$10", "@5", "odds of 4", "pays 8", "+300", "10/1".
  let odds: number | null = null;
  const om = text.match(/(?:\$|@|odds(?: of| at| around| about)?|pay(?:s|ing|out)?|returns?|around|at)\s*(\d+(?:\.\d+)?)/);
  const am = text.match(/(?:^|\s)\+(\d{3,4})\b/);
  const fm = text.match(/\b(\d+)\s*(?:\/|to)\s*1\b/);
  if (am) odds = 1 + Number(am[1]) / 100;
  else if (fm) odds = Number(fm[1]) + 1;
  else if (om && !(stats.length && Number(om[1]) < 1.01)) odds = Number(om[1]);
  if (odds != null && (odds < 1.1 || odds > 5000)) odds = null;

  // A line: a number next to over/under or a stat, or "25+" (meaning 24.5 and over).
  let line: number | null = null;
  const plus = text.match(/\b(\d+(?:\.\d+)?)\+/);
  const ou = text.match(/\b(?:over|under|more than|less than|at least)\s+(\d+(?:\.\d+)?)/);
  if (ou) line = Number(ou[1]);
  else if (plus && !am) { line = Number(plus[1]) - 0.5; side = "over"; }
  else if (stats.length) {
    const nums = [...text.matchAll(/\b(\d+(?:\.\d+)?)\b/g)].map((m) => Number(m[1])).filter((n) => n !== legs && n !== odds && n < 500);
    if (nums.length) line = nums[0];
  }

  const when: Parsed["when"] = /\btomorrow|tmrw|tmr|2moro\b/.test(text) ? "tomorrow" : /\btonight|today|tonite|2nite|this arvo|now\b/.test(text) ? "today" : /\bweek|weekend|this round|upcoming\b/.test(text) ? "week" : null;
  const sgm = /\bsgm\b|same game|same match|bet builder|betbuilder|one game|single game/.test(text);
  const mode: Parsed["mode"] = /\b(safe|safest|lock|locks|banker|bankers|low risk|sure|certain|likely)\b/.test(text) ? "safe"
    : /\b(value|edge|edges|ev|overlay|mispriced)\b/.test(text) ? "value"
    : /\b(long ?shot|lotto|roughie|big odds|massive|huge|moonshot)\b/.test(text) ? "longshot" : null;
  const props = /\bprops?\b|player/.test(text) ? true : gameWords.length && !stats.length ? false : null;

  const { players, teams } = findPeople(toks, pool, sports, raw);

  // What's being asked, most specific first.
  const scoreOf = (words: string[]) => words.filter(has).length;
  const sc = Object.fromEntries(INTENTS.map(([k, w]) => [k, scoreOf(w)])) as Record<Intent, number>;
  let intent: Intent = "unknown";
  const perfectAsk = sc.perfect > 0 || /\b100\s*%|100 percent/.test(raw.toLowerCase());
  if (perfectAsk && legs == null && !/multi|parlay|acca|sgm|slip|build|make/.test(text)) intent = "perfect";
  else if (sc.multi && (legs != null || odds != null || sgm || /multi|parlay|parley|acca|accumulator|sgm|combo|slip|mutli|muti|builder|treble|double/.test(text) || (sc.multi && !players.length))) intent = "multi";
  else if (legs != null || (odds != null && !players.length)) intent = "multi";
  else if (sc.perfect || /\b100\s*%|100 percent/.test(raw.toLowerCase())) intent = "perfect";
  else if (players.length && (line != null || sc.grade)) intent = "grade";
  else if (sc.history && (players.length || teams.length) && /history|h2h|head to head|matchup|match up|record|past|previous|last time|against|vs\b| v /.test(text)) intent = "history";
  else if (players.length && sc.avg) intent = "avg";
  else if (players.length) intent = "player";
  else if (sc.best || (sc.grade && !players.length) || stats.length || mode) intent = "best";
  else if (sc.games) intent = "games";
  else if (sc.help) intent = "help";
  else if (sc.thanks) intent = "thanks";
  else if (sc.hello) intent = "hello";
  else if (teams.length || sports.length || comps.length) intent = "best";
  if (intent === "multi" && players.length && (line != null || /grade|sus|rate|check|viab|worth/.test(text)) && !legs && !/build|make|give|find|suggest|create/.test(text)) intent = "grade";

  return { raw, intent, sports, uncovered, players, teams, comps, stats: [...stats, ...gameWords.map((g) => `game:${g}`)], side, line, legs, odds, when, sgm, mode, props };
}

/** Does a leg match the stat concepts asked for? */
export function legMatchesStats(l: Leg, stats: string[]) {
  const prop = stats.filter((s) => !s.startsWith("game:"));
  const game = stats.filter((s) => s.startsWith("game:")).map((s) => s.slice(5));
  if (!prop.length && !game.length) return true;
  if (l.kind === "prop") {
    if (!prop.length) return false;
    const lab = l.statLabel.toLowerCase();
    return prop.some((k) => CONCEPTS.find((c) => c.key === k)?.labels.includes(lab));
  }
  if (!game.length) return prop.length === 0;
  const t = l.statLabel.toLowerCase();
  return game.some((g) => (g === "win" ? /winner|result|moneyline|1x2|regulation|match winner/.test(t) && !/half|period|set|double|draw no/.test(t)
    : g === "total" ? /total|goals/.test(t) && !/team|half|period|corners|cards/.test(t)
    : g === "btts" ? /both teams/.test(t)
    : g === "corners" ? /corner/.test(t) : false));
}

export function conceptLabel(key: string) {
  const c = CONCEPTS.find((x) => x.key === key);
  return c ? c.words[0] : key.replace("game:", "");
}
