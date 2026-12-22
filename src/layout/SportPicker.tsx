import { ArrowUpRight, Lock } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Sheet } from "@/components/Sheet";
import { SPORTS } from "@/data/sports";
import { SportLogo } from "@/components/SportLogo";
import { useSettings } from "@/store/settings";
import { useUi } from "@/store/ui";
import { cn } from "@/lib/cn";

export function SportPicker() {
  const open = useUi((s) => s.sheet === "sport");
  const close = useUi((s) => s.close);
  const sport = useSettings((s) => s.sport);
  const setSport = useSettings((s) => s.setSport);
  const nav = useNavigate();
  return (
    <Sheet open={open} onClose={close} title="Choose a sport" subtitle="More sports are on the way.">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {SPORTS.map((s) => {
          if (s.status === "external" && s.href) return <ExternalSport key={s.id} s={s} onGo={close} />;
          const live = s.status === "live";
          const active = s.id === sport;
          return (
            <button
              key={s.id}
              disabled={!live}
              aria-disabled={!live}
              onClick={() => { setSport(s.id); close(); nav("/"); }}
              className={cn(
                "relative flex h-24 flex-col justify-between rounded-lg border p-3 text-left transition-colors duration-150",
                live && active && "border-accent bg-accent-soft",
                live && !active && "border-line bg-card hover:border-line-2",
                !live && "border-line bg-card",
                !live && !s.starts && "opacity-45",
              )}
            >
              <span className="flex items-center justify-between gap-2"><span className="text-lg text-ink">{s.short}</span><SportLogo sport={s} size={30} /></span>
              <span className="flex items-center justify-between">
                <span className="min-w-0 truncate text-xs text-ink-3">{s.name}</span>
                {live && s.beta ? (
                  <span className="rounded-[4px] bg-[#8b5cf6]/20 px-1.5 py-0.5 text-[10px] tracking-wider text-[#9d7bff]">BETA</span>
                ) : live ? (
                  <span className={cn("text-[10px] tracking-wider", active ? "text-accent" : "text-ink-3")}>
                    {active ? "ACTIVE" : "LIVE"}
                  </span>
                ) : s.starts ? (
                  <span className="shrink-0 rounded-[4px] bg-yellow-soft px-1.5 py-0.5 text-[10px] tracking-wider whitespace-nowrap text-yellow">STARTS {s.starts}</span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] tracking-wider text-ink-3">
                    <Lock size={11} /> SOON
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

/**
 * A sport that lives on a sister site with its own subscription. Styled as a way out, not a tab:
 * its brand, the arrow, and "Take me to" make clear it leaves ballR.
 */
function ExternalSport({ s, onGo }: { s: (typeof SPORTS)[number]; onGo: () => void }) {
  return (
    <a
      href={s.href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onGo}
      aria-label={`${s.name}: take me to ${s.brand}. Opens in a new tab.`}
      className="group relative flex h-24 flex-col justify-between rounded-lg border border-dashed border-line-2 bg-card p-3 text-left transition-colors duration-150 hover:border-accent"
    >
      <span className="flex items-center justify-between gap-2">
        <span className="text-lg text-ink">{s.short}</span>
        <SportLogo sport={s} size={30} />
      </span>
      <span className="flex items-center justify-between gap-1">
        <span className="truncate text-xs text-ink-2 group-hover:text-ink">Open {s.brand}</span>
        <ArrowUpRight size={14} className="shrink-0 text-accent" />
      </span>
    </a>
  );
}
