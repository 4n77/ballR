import { RTS_PATH, RTS_TRANSFORM, WORD_RUNTHE, WORD_SLANT, WORD_STATS, WORD_VIEWBOX } from "./logoPaths";

/** The rts mark: black letters on a lime tile. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="80 80 1094 1094" aria-hidden className={className ?? "h-7 w-7"}>
      <rect x={80} y={80} width={1094} height={1094} rx={230} className="fill-accent" />
      <g transform={RTS_TRANSFORM}><path d={RTS_PATH} fill="#0b0b0b" /></g>
    </svg>
  );
}

/** The mark, then the runthestats wordmark ("runthe" in ink, "stats" in the accent) from small screens up. */
export function Logo({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="runthestats" className={className ?? "flex items-center gap-2"}>
      <LogoMark className="h-7 w-7 shrink-0" />
      <svg viewBox={WORD_VIEWBOX} aria-hidden className="hidden h-[18px] w-auto sm:block sm:h-5">
        <g transform={WORD_SLANT}>
          <path d={WORD_RUNTHE} className="fill-ink" />
          <path d={WORD_STATS} className="fill-accent" />
        </g>
      </svg>
    </span>
  );
}
