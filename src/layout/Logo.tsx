import { RTS_PATH, RTS_TRANSFORM, WORD_RUNTHE, WORD_TRANSFORM, WORD_STATS, WORD_VIEWBOX } from "./logoPaths";

/** The rts mark: black letters on a lime tile. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1254 1254" aria-hidden className={className ?? "h-7 w-7"}>
      <rect width={1254} height={1254} rx={260} fill="var(--logo-tile)" stroke="rgb(0 0 0 / 0.08)" strokeWidth={14} />
      <g transform={RTS_TRANSFORM}><path d={RTS_PATH} fill="#0b0b0b" /></g>
    </svg>
  );
}

/** The mark, then the runthestats wordmark ("runthe" in ink, "stats" in the accent) from small screens up. */
export function Logo({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="runthestats" className={className ?? "flex items-center gap-2"}>
      <LogoMark className="h-7 w-7 shrink-0" />
      <svg viewBox={WORD_VIEWBOX} aria-hidden className="hidden h-[18px] w-auto sm:block sm:h-[22px]">
        <g transform={WORD_TRANSFORM}>
          <path d={WORD_RUNTHE} className="fill-ink" />
          <path d={WORD_STATS} fill="var(--logo-stats)" />
        </g>
      </svg>
    </span>
  );
}
