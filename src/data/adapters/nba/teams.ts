import type { Team } from "../../types";

export const NBA_TEAMS: Team[] = [
  ["ATL", "Atlanta", "Hawks"], ["BOS", "Boston", "Celtics"], ["BKN", "Brooklyn", "Nets"],
  ["CHA", "Charlotte", "Hornets"], ["CHI", "Chicago", "Bulls"], ["CLE", "Cleveland", "Cavaliers"],
  ["DAL", "Dallas", "Mavericks"], ["DEN", "Denver", "Nuggets"], ["DET", "Detroit", "Pistons"],
  ["GSW", "Golden State", "Warriors"], ["HOU", "Houston", "Rockets"], ["IND", "Indiana", "Pacers"],
  ["LAC", "LA", "Clippers"], ["LAL", "Los Angeles", "Lakers"], ["MEM", "Memphis", "Grizzlies"],
  ["MIA", "Miami", "Heat"], ["MIL", "Milwaukee", "Bucks"], ["MIN", "Minnesota", "Timberwolves"],
  ["NOP", "New Orleans", "Pelicans"], ["NYK", "New York", "Knicks"], ["OKC", "Oklahoma City", "Thunder"],
  ["ORL", "Orlando", "Magic"], ["PHI", "Philadelphia", "76ers"], ["PHX", "Phoenix", "Suns"],
  ["POR", "Portland", "Trail Blazers"], ["SAC", "Sacramento", "Kings"], ["SAS", "San Antonio", "Spurs"],
  ["TOR", "Toronto", "Raptors"], ["UTA", "Utah", "Jazz"], ["WAS", "Washington", "Wizards"],
].map(([abbr, city, name]) => ({ id: abbr.toLowerCase(), abbr, city, name }));

export const VENUES: Record<string, string> = {
  atl: "State Farm Arena", bos: "TD Garden", bkn: "Barclays Center", cha: "Spectrum Center",
  chi: "United Center", cle: "Rocket Arena", dal: "American Airlines Center", den: "Ball Arena",
  det: "Little Caesars Arena", gsw: "Chase Center", hou: "Toyota Center", ind: "Gainbridge Fieldhouse",
  lac: "Intuit Dome", lal: "Crypto.com Arena", mem: "FedExForum", mia: "Kaseya Center",
  mil: "Fiserv Forum", min: "Target Center", nop: "Smoothie King Center", nyk: "Madison Square Garden",
  okc: "Paycom Center", orl: "Kia Center", phi: "Wells Fargo Center", phx: "PHX Arena",
  por: "Moda Center", sac: "Golden 1 Center", sas: "Frost Bank Center", tor: "Scotiabank Arena",
  uta: "Delta Center", was: "Capital One Arena",
};

export const BOOKS = [
  { id: "bet365", name: "Bet365", code: "B3" },
  { id: "sportsbet", name: "Sportsbet", code: "SB" },
  { id: "tab", name: "TAB", code: "TB" },
  { id: "ladbrokes", name: "Ladbrokes", code: "LB" },
  { id: "pointsbet", name: "PointsBet", code: "PB" },
  { id: "neds", name: "Neds", code: "ND" },
  { id: "prizepicks", name: "PrizePicks", code: "PP" },
  { id: "underdog", name: "Underdog", code: "UD" },
];
