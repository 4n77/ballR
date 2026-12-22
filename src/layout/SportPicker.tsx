import { ArrowUpRight, Lock } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Sheet } from "@/components/Sheet";
import { SPORTS } from "@/data/sports";
import { SportLogo } from "@/components/SportLogo";
import { useSettings } from "@/store/settings";
import { useUi } from "@/store/ui";
import { cn } from "@/lib/cn";

/** Live sports first, then the sister site, then dated launches, then the rest. */
const RANK = (s: (typeof SPORTS)[number]) => (s.status === "live" ? 0 : s.status === "external" ? 1 : s.starts ? 2 : 3);
const ORDERED = SPORTS.map((s, i) => ({ s, i })).sort((a, b) => RANK(a.s) - RANK(b.s) || a.i - b.i).map((x) => x.s);

export function SportPicker() {
  const open = useUi((s) => s.sheet === "sport");
  const close = useUi((s) => s.close);
  const sport = useSettings((s) => s.sport);
  const setSport = useSettings((s) => s.setSport);
  const nav = useNavigate();
  return (
    <Sheet open={open} onClose={close} title="Choose a sport" subtitle="More sports are on the way." size="lg">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {ORDERED.map((s) => {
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
                "relative flex min-h-24 flex-col justify-between gap-2 rounded-lg border p-3 text-left transition-colors duration-150",
                live && active && "border-accent bg-accent-soft",
                live && !active && "border-line bg-card hover:border-line-2",
                !live && "border-line bg-card",
                !live && !s.starts && "opacity-45",
              )}
            >
              <span className="flex items-center justify-between gap-2"><span className={cn("min-w-0 truncate text-ink", s.short.length > 8 ? "text-sm tracking-tight sm:text-lg sm:tracking-normal" : "text-lg")}>{s.short}</span><span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center overflow-hidden"><SportLogo sport={s} size={26} /></span></span>
              <span className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1">
                <span className="text-[11px] leading-tight text-ink-3">{s.name}</span>
                {live && s.beta ? (
                  <span className="shrink-0 rounded-[3px] bg-[#8b5cf6]/20 px-1 py-px text-[9px] tracking-wider text-[#9d7bff]">BETA</span>
                ) : live ? (
                  <span className={cn("shrink-0 text-[9px] tracking-wider", active ? "text-accent" : "text-ink-3")}>
                    {active ? "ACTIVE" : "LIVE"}
                  </span>
                ) : s.starts ? (
                  <span className="shrink-0 rounded-[3px] bg-yellow-soft px-1 py-px text-[9px] tracking-wider whitespace-nowrap text-yellow">{s.offseason ? `BACK ${s.starts}` : `STARTS ${s.starts}`}</span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-[9px] tracking-wider text-ink-3">
                    <Lock size={10} /> SOON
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
 * its brand, the arrow, and "Take me to" make clear it leaves runthestats.
 */
function ExternalSport({ s, onGo }: { s: (typeof SPORTS)[number]; onGo: () => void }) {
  return (
    <a
      href={s.href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onGo}
      aria-label={`${s.name}: take me to ${s.brand}. Opens in a new tab.`}
      className="group relative flex min-h-24 flex-col justify-between gap-2 rounded-lg border border-dashed border-line-2 bg-card p-3 text-left transition-colors duration-150 hover:border-accent"
    >
      <span className="flex items-center justify-between gap-2">
        <span className="text-lg text-ink">{s.short}</span>
        <SportLogo sport={s} size={30} />
      </span>
      <span className="flex items-center justify-between gap-1">
        <span className="text-[11px] leading-tight text-ink-2 group-hover:text-ink">Open {s.brand}</span>
        <ArrowUpRight size={13} className="shrink-0 text-accent" />
      </span>
    </a>
  );
}
