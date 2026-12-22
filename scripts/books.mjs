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
const norm = (s) => String(s ?? "").toLowerCase().trim();
export const isGlobal = (name) => GLOBAL.includes(norm(name));

/** Best price among global books, falling back to every book only if no global one prices it. */
export function bestOf(prices) {
  const pool = prices.filter((x) => isGlobal(x.by));
  const list = pool.length ? pool : prices;
  return list.reduce((a, b) => (b.p > a.p ? b : a));
}
