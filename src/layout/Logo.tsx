import { WORD_RUNTHE, WORD_SLANT, WORD_STATS, WORD_VIEWBOX } from "./logoPaths";

/** The runthestats wordmark. "runthe" in ink, "stats" in the accent, both slanted forward. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox={WORD_VIEWBOX} role="img" aria-label="runthestats" className={className ?? "h-[17px] w-auto sm:h-5"}>
      <g transform={WORD_SLANT}>
        <path d={WORD_RUNTHE} className="fill-ink" />
        <path d={WORD_STATS} className="fill-accent" />
      </g>
    </svg>
  );
}
