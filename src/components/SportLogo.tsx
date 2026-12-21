import { useState } from "react";
import type { SportMeta } from "@/data/types";

/** League logo, or the sport's emoji when there is no logo or it fails to load. */
export function SportLogo({ sport, size = 28 }: { sport: SportMeta; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (sport.logo && !failed) {
    return (
      <img src={sport.logo} alt="" width={size} height={size} loading="lazy" onError={() => setFailed(true)}
        className="shrink-0 object-contain" style={{ width: size, height: size }} />
    );
  }
  return <span aria-hidden className="inline-flex shrink-0 items-center justify-center leading-none" style={{ width: size, height: size, fontSize: size * 0.8 }}>{sport.emoji}</span>;
}
