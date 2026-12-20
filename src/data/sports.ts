import type { SportMeta } from "./types";

/** Sport registry. Flip status to "live" once an adapter is registered in adapters/index.ts. */
export const SPORTS: SportMeta[] = [
  { id: "nba", name: "Basketball", short: "NBA", status: "live" },
  { id: "nfl", name: "American football", short: "NFL", status: "soon" },
  { id: "tennis", name: "Tennis", short: "Tennis", status: "soon" },
  { id: "soccer", name: "Soccer", short: "Soccer", status: "soon" },
  { id: "afl", name: "Aussie rules", short: "AFL", status: "soon" },
  { id: "nhl", name: "Ice hockey", short: "NHL", status: "soon" },
  { id: "mlb", name: "Baseball", short: "MLB", status: "soon" },
  { id: "cricket", name: "Cricket", short: "Cricket", status: "soon" },
];
