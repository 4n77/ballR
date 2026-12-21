import type { Team } from "../../types";

/** NBA team ids, used only to build logo URLs on the league's public CDN. */
const NBA_TEAM_IDS: Record<string, number> = {
  ATL: 1610612737, BOS: 1610612738, CLE: 1610612739, NOP: 1610612740, CHI: 1610612741, DAL: 1610612742,
  DEN: 1610612743, GSW: 1610612744, HOU: 1610612745, LAC: 1610612746, LAL: 1610612747, MIA: 1610612748,
  MIL: 1610612749, MIN: 1610612750, BKN: 1610612751, NYK: 1610612752, ORL: 1610612753, IND: 1610612754,
  PHI: 1610612755, PHX: 1610612756, POR: 1610612757, SAC: 1610612758, SAS: 1610612759, OKC: 1610612760,
  TOR: 1610612761, UTA: 1610612762, MEM: 1610612763, WAS: 1610612764, DET: 1610612765, CHA: 1610612766,
};

function logoUrl(abbr: string) {
  const id = NBA_TEAM_IDS[abbr];
  return id ? `https://cdn.nba.com/logos/nba/${id}/primary/L/logo.svg` : undefined;
}

export const headshotUrl = (nbaId: number | null) => (nbaId ? `https://cdn.nba.com/headshots/nba/latest/260x190/${nbaId}.png` : null);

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
].map(([abbr, city, name]) => ({ id: abbr.toLowerCase(), abbr, city, name, logo: logoUrl(abbr) }));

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

/** Each team's home time zone, to place a tip-off in local time (day or night game). */
export const TEAM_TZ: Record<string, string> = {
  atl: "America/New_York", bos: "America/New_York", bkn: "America/New_York", cha: "America/New_York", chi: "America/Chicago",
  cle: "America/New_York", dal: "America/Chicago", den: "America/Denver", det: "America/Detroit", gsw: "America/Los_Angeles",
  hou: "America/Chicago", ind: "America/Indiana/Indianapolis", lac: "America/Los_Angeles", lal: "America/Los_Angeles",
  mem: "America/Chicago", mia: "America/New_York", mil: "America/Chicago", min: "America/Chicago", nop: "America/Chicago",
  nyk: "America/New_York", okc: "America/Chicago", orl: "America/New_York", phi: "America/New_York", phx: "America/Phoenix",
  por: "America/Los_Angeles", sac: "America/Los_Angeles", sas: "America/Chicago", tor: "America/Toronto", uta: "America/Denver",
  was: "America/New_York",
};
