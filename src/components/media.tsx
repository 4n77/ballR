import { useState } from "react";
import { cn } from "@/lib/cn";
import type { Player, Team } from "@/data/types";

/* Images that failed once are not requested again this session; the browser caches the rest. */
const failed = new Set<string>();

function useImage(src: string | null | undefined) {
  const [, bump] = useState(0);
  const ok = !!src && !failed.has(src);
  return {
    ok,
    onError: () => {
      if (src) failed.add(src);
      bump((n) => n + 1);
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

/** Team logo, with the abbreviation as fallback. */
export function TeamLogo({ team, size = 20, className }: { team?: Team | null; size?: number; className?: string }) {
  const img = useImage(team?.logo);
  if (!team) return <span className={cn("inline-block shrink-0", className)} style={{ width: size, height: size }} />;
  return img.ok ? (
    <img
      src={team.logo}
      alt={team.abbr}
      title={`${team.city} ${team.name}`}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={img.onError}
      className={cn("inline-block shrink-0 object-contain", className)}
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      title={`${team.city} ${team.name}`}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-[4px] bg-card-3 text-ink-2", className)}
      style={{ width: size, height: size, fontSize: Math.max(8, size * 0.36) }}
    >
      {team.abbr}
    </span>
  );
}

/** Headshot with the team badge in the corner. Falls back to a silhouette. */
export function PlayerFace({ player, team, size = 40, badge = true, className }: {
  player?: Pick<Player, "name" | "photo"> | null;
  team?: Team | null;
  size?: number;
  badge?: boolean;
  className?: string;
}) {
  const img = useImage(player?.photo);
  const b = Math.round(size * 0.42);
  return (
    <span className={cn("relative inline-block shrink-0", className)} style={{ width: size, height: size }}>
      <span className="absolute inset-0 overflow-hidden rounded-full border border-line bg-card-2">
        {img.ok ? (
          <img
            src={player!.photo!}
            alt={player!.name}
            loading="lazy"
            decoding="async"
            onError={img.onError}
            className="absolute bottom-0 left-1/2 h-[112%] max-w-none -translate-x-1/2 object-cover object-top"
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
          <TeamLogo team={team} size={Math.round(b * 0.78)} className="rounded-full" />
        </span>
      )}
    </span>
  );
}
