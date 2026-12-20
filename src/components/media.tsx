import { useState } from "react";
import { cn } from "@/lib/cn";
import type { Player, Team } from "@/data/types";

/* Images that failed once (error, or a 1x1 "missing" blank) are skipped for the rest of the session. */
const failed = new Set<string>();

/** First source that has not failed. Moves to the next on error or on a blank 1x1 image. */
function useSources(sources: (string | null | undefined)[]) {
  const [, bump] = useState(0);
  const src = sources.find((s): s is string => !!s && !failed.has(s)) ?? null;
  const fail = () => {
    if (src) failed.add(src);
    bump((n) => n + 1);
  };
  return {
    src,
    onError: fail,
    onLoad: (e: React.SyntheticEvent<HTMLImageElement>) => {
      if (e.currentTarget.naturalWidth <= 1) fail();
    },
  };
}

function Silhouette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden className={className}>
      <circle cx="20" cy="15" r="7.5" fill="currentColor" />
      <path d="M5 40c0-9 6.7-14.5 15-14.5S35 31 35 40z" fill="currentColor" />
    </svg>
  );
}

/** Team logo, with the abbreviation as the last fallback. */
export function TeamLogo({ team, size = 20, className }: { team?: Team | null; size?: number; className?: string }) {
  const img = useSources([team?.logo, team?.logoAlt]);
  if (!team) return <span className={cn("inline-block shrink-0", className)} style={{ width: size, height: size }} />;
  return img.src ? (
    <img
      key={img.src}
      src={img.src}
      alt={team.abbr}
      title={`${team.city} ${team.name}`}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={img.onError}
      onLoad={img.onLoad}
      className={cn("inline-block shrink-0 object-contain", className)}
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      title={`${team.city} ${team.name}`}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-[4px] bg-card-3 text-ink-2", className)}
      style={{ width: size, height: size, fontSize: Math.max(7, size * 0.34) }}
    >
      {team.abbr}
    </span>
  );
}

/** Headshot with the team badge in the corner. Falls back to a silhouette. */
export function PlayerFace({ player, team, size = 40, badge = true, className }: {
  player?: Pick<Player, "name" | "photo" | "photoAlt"> | null;
  team?: Team | null;
  size?: number;
  badge?: boolean;
  className?: string;
}) {
  const img = useSources([player?.photo, player?.photoAlt]);
  const b = Math.round(size * 0.44);
  return (
    <span className={cn("relative inline-block shrink-0", className)} style={{ width: size, height: size }}>
      <span className="absolute inset-0 overflow-hidden rounded-full border border-line bg-card-2">
        {img.src ? (
          <img
            key={img.src}
            src={img.src}
            alt={player!.name}
            loading="lazy"
            decoding="async"
            onError={img.onError}
            onLoad={img.onLoad}
            className="absolute inset-0 h-full w-full object-cover object-top"
          />
        ) : (
          <Silhouette className="absolute inset-x-0 bottom-0 h-[88%] w-full text-ink-3/60" />
        )}
      </span>
      {badge && team && (
        <span
          className="absolute -right-1 -bottom-1 flex items-center justify-center rounded-full border border-line bg-bg"
          style={{ width: b, height: b }}
        >
          <TeamLogo team={team} size={Math.round(b * 0.8)} />
        </span>
      )}
    </span>
  );
}
