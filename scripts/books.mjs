/**
 * Bookmakers that trade worldwide under one brand. The best price shown comes only from these, so
 * a regional skin (Unibet NL, LeoVegas SE, bet365.us) or an Asian or crypto book doesn't set it.
 * Medians still use every book.
 */
const GLOBAL = [
  "bet365", "pinnacle", "betfair", "betfair exchange", "william hill", "unibet", "888sport", "betway", "betvictor",
  "paddypower", "paddy power", "skybet", "sky bet", "ladbrokes", "coral", "1xbet", "betsson", "bwin", "marathonbet",
  "10bet", "smarkets", "matchbook", "betmgm", "draftkings", "fanduel", "sportsbet", "tab", "neds", "pointsbet", "betano",
];
const key = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const KEYS = new Set(GLOBAL.map(key));
/** Never a bookmaker: averages and aggregators. */
const SKIP = /consensus|average|oddssafari/i;
export const isGlobal = (name) => KEYS.has(key(name));

const PRETTY = {
  bet365: "bet365", pinnacle: "Pinnacle", betfair: "Betfair", betfairexchange: "Betfair Exchange", williamhill: "William Hill",
  unibet: "Unibet", "888sport": "888sport", betway: "Betway", betvictor: "BetVictor", paddypower: "Paddy Power", skybet: "Sky Bet",
  ladbrokes: "Ladbrokes", coral: "Coral", "1xbet": "1xBet", betsson: "Betsson", bwin: "bwin", marathonbet: "Marathonbet",
  "10bet": "10bet", smarkets: "Smarkets", matchbook: "Matchbook", betmgm: "BetMGM", draftkings: "DraftKings", fanduel: "FanDuel",
  sportsbet: "Sportsbet", tab: "TAB", neds: "Neds", pointsbet: "PointsBet", betano: "Betano",
};
export const pretty = (name) => PRETTY[key(name)] ?? String(name);

/** Best price among global books (named tidily), falling back to any real book only if no global one prices it. */
export function bestOf(prices) {
  const real = prices.filter((x) => !SKIP.test(String(x.by)));
  const pool = real.filter((x) => isGlobal(x.by));
  if (!real.length) return null;
  const list = pool.length ? pool : real;
  const b = list.reduce((a, c) => (c.p > a.p ? c : a));
  return { p: b.p, by: pretty(b.by) };
}
