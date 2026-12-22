import { createContext, useContext } from "react";
import type { SoccerPlayer, SoccerWorld } from "@/data/soccer/world";
import type { RawFixture, PlayerStatKey } from "@/data/soccer/types";
import type { PlayerProp } from "@/data/soccer/markets";
import type { Filter, FilterCtx, Game, Pos } from "@/data/soccer/analysis";
import type { Side } from "@/store/side";
import type { Team } from "@/data/types";
import { clubName } from "../common";

export interface StatDef { key: PlayerStatKey; label: string; short: string; lines: number[]; max: number }

export interface DefCell { allowed: number; rank: number; n: number; y: number; vsLeague: number }

/** Everything the soccer player page's parts share. */
export interface SoccerView {
  w: SoccerWorld;
  pid: number;
  player?: SoccerPlayer;
  team: number | null;
  pos: Pos;
  stat: StatDef;
  stats: StatDef[];
  setStat: (k: PlayerStatKey) => void;
  line: number;
  defaultLine: number;
  setLine: (n: number) => void;
  side: Side;
  setSide: (s: Side) => void;
  filter: Filter;
  patch: (p: Partial<Filter>) => void;
  reset: () => void;
  /** Every game this season, games in the range, and those that pass every filter. Newest first. */
  all: Game[];
  pool: Game[];
  games: Game[];
  next: RawFixture | null;
  nextOpp: number | null;
  prop?: PlayerProp;
  /** Model chance of the over at the current line in the next match. */
  pOver: number | null;
  /** What an opponent allows the stat on screen to his position, within that competition. */
  def: (team: number, league: number) => DefCell | null;
  ctx: FilterCtx;
  asTeam: (id: number) => Team;
  name: (id: number) => string;
}

export const SoccerViewContext = createContext<SoccerView | null>(null);
export function useSv() {
  const v = useContext(SoccerViewContext);
  if (!v) throw new Error("useSv outside the soccer player page");
  return v;
}

const PREFIX = new Set(["manchester", "real", "west", "crystal", "aston", "nottingham", "sheffield", "queens", "atletico", "athletic", "borussia", "bayer", "paris", "inter", "ac", "as", "ss", "rc", "stade", "olympique", "sporting", "racing", "red", "rb", "vfb", "vfl", "sc", "tsg", "fc", "1.", "union", "werder", "hertha", "eintracht", "deportivo", "celta", "rayo", "western", "central", "melbourne", "newcastle", "wellington", "brisbane", "perth", "adelaide", "macarthur", "sydney", "west", "san", "las", "club", "hamburger", "mainz", "hellas", "san"]);

/** A three-letter code for chart labels: "Aston Villa" AVI, "Manchester City" MCI, "Leeds United" LEE. */
export function abbr(name: string) {
  const words = clubName(name).replace(/[^\p{L}\s.]/gu, "").split(/\s+/).filter(Boolean);
  if (words.length >= 2 && PREFIX.has(words[0].toLowerCase())) return (words[0][0] + words[1].slice(0, 2)).toUpperCase();
  return (words[0] ?? "").slice(0, 3).toUpperCase();
}

/** A stat's name inside a sentence: lower case, but abbreviations such as SOT stay in capitals. */
export const lc = (s: string) => s.split(" ").map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(" ");
