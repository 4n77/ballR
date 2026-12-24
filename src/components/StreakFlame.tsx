import { cn } from "@/lib/cn";

/** Hits in a row on this side at this line, counting back from his latest game. A push or a miss ends it. */
export function sideStreak(valsNewestFirst: number[], line: number, side: "over" | "under"): number {
  let n = 0;
  for (const v of valsNewestFirst) {
    if (side === "over" ? v > line : v < line) n++;
    else break;
  }
  return n;
}

/** A flame with the streak in a small badge on its top right. Shows from three in a row. */
export function StreakFlame({ n, side, className }: { n: number; side: "over" | "under"; className?: string }) {
  if (n < 3) return null;
  const label = `${n} ${side === "over" ? "overs" : "unders"} in a row at this line`;
  return (
    <span role="img" aria-label={label} title={label} className={cn("relative inline-flex h-6 w-6 shrink-0 items-center justify-center", className)}>
      <span className="text-[17px] leading-none" aria-hidden>🔥</span>
      <span aria-hidden className="absolute -top-1 -right-1.5 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-[#ff5a1f] px-[3px] text-[9px] leading-none text-white tabular-nums ring-2 ring-card">
        {n}
      </span>
    </span>
  );
}
