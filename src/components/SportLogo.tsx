import { useState } from "react";
import type { SportMeta } from "@/data/types";
import { useSettings } from "@/store/settings";

/** League logo, or the sport's emoji when there is no logo or it fails to load. */
export function SportLogo({ sport, size = 28 }: { sport: SportMeta; size?: number }) {
  const [failed, setFailed] = useState(false);
  const dark = useSettings((s) => s.theme) === "dark";
  const src = dark && sport.logoDark ? sport.logoDark : sport.logo;
  if (src && !failed) {
    return (
      <img src={src} alt="" width={size} height={size} loading="lazy" onError={() => setFailed(true)}
        className="shrink-0 object-contain" style={{ width: size, height: size }} />
    );
  }
  return <span aria-hidden className="inline-flex shrink-0 items-center justify-center leading-none" style={{ width: size, height: size, fontSize: size * 0.8 }}>{sport.emoji}</span>;
}
