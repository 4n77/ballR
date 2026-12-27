import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Grade, Injury, InjuryStatus, Returning } from "@/data/types";

/* Tabular figures. The font has no tnum feature, so each digit sits in a fixed-width cell. */
export function Num({ children, className }: { children: ReactNode; className?: string }) {
  const text = String(children);
  // Sora has real tabular figures. Reflow Sans (local only) has none, so its digits get fixed cells.
  if (!__LOCAL_FONT__) return <span className={cn("whitespace-nowrap tabular-nums", className)}>{text}</span>;
  return (
    <span className={cn("whitespace-nowrap", className)} aria-label={text}>
      {text.split("").map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={i} className="tnum-d" aria-hidden>
            {ch}
          </span>
        ) : (
          <span key={i} aria-hidden>
            {ch}
          </span>
        ),
      )}
    </span>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "outline";
  size?: "sm" | "md" | "lg";
};

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = "secondary", size = "md", className, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-md transition-[background-color,color,opacity,transform] duration-150 active:scale-[0.98] disabled:opacity-40",
        size === "sm" && "h-8 px-3 text-xs",
        size === "md" && "h-10 px-4 text-sm",
        size === "lg" && "h-12 px-5 text-base",
        variant === "primary" && "bg-accent text-accent-ink hover:opacity-90",
        variant === "secondary" && "bg-card-2 text-ink hover:bg-card-3",
        variant === "outline" && "border border-line-2 text-ink hover:bg-card-2",
        variant === "ghost" && "text-ink-2 hover:text-ink hover:bg-card-2",
        className,
      )}
      {...rest}
    />
  );
});

export function IconButton({ className, label, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-2 transition-colors duration-150 hover:bg-card-2 hover:text-ink",
        className,
      )}
      {...rest}
    />
  );
}

export function Pill({ active, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[6px] border px-3 text-sm transition-colors duration-150",
        active ? "border-accent text-accent" : "border-line-2 text-ink-2 hover:text-ink",
        className,
      )}
      {...rest}
    />
  );
}

export function Segmented<T extends string>({
  value, options, onChange, size = "md", className,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div role="tablist" className={cn("inline-flex rounded-md border border-line bg-card p-0.5", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-[5px] transition-colors duration-150",
            size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-sm",
            value === o.value ? "bg-card-3 text-ink" : "text-ink-3 hover:text-ink-2",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-10 shrink-0 rounded-full transition-colors duration-200",
        checked ? "bg-accent" : "bg-card-3",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 left-0.5 h-5 w-5 rounded-full transition-transform duration-200 ease-[var(--ease-out)]",
          checked ? "translate-x-4 bg-accent-ink" : "bg-ink-2",
        )}
      />
    </button>
  );
}

export function Select({ value, onChange, options, className, label }: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
  label: string;
}) {
  return (
    <label className={cn("relative inline-flex h-9 items-center rounded-md border border-line bg-card text-sm hover:border-line-2", className)}>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-full w-full appearance-none bg-transparent pr-8 pl-3 outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-card text-ink">
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-2.5 text-ink-3" />
    </label>
  );
}

export function TeamChip({ abbr, className }: { abbr: string; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 items-center rounded-[4px] bg-card-3 px-1.5 text-[10px] tracking-wide text-ink", className)}>
      {abbr}
    </span>
  );
}

export function BookBadge({ code, name, size = 20 }: { code: string; name: string; size?: number }) {
  return (
    <span
      title={name}
      aria-label={name}
      className="inline-flex shrink-0 items-center justify-center rounded-[4px] border border-line-2 bg-card-2 text-ink-2"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {code}
    </span>
  );
}

/** Grade colours run green (A) to lime (B), amber (C) and red (D, F). A+ and A get a moving shine. */
const GRADE_CLASS: Record<Grade, string> = {
  "A+": "grade-shine grade-top text-[#06140c]",
  A: "grade-shine bg-pos text-bg",
  "A-": "bg-pos/25 text-pos ring-1 ring-inset ring-pos/40",
  "B+": "bg-accent/20 text-accent ring-1 ring-inset ring-accent/30",
  B: "bg-accent-soft text-accent",
  "B-": "bg-accent-soft text-accent/80",
  "C+": "bg-warn-soft text-warn",
  C: "bg-warn-soft text-warn/80",
  D: "bg-neg-soft text-neg",
  F: "bg-neg-soft text-neg",
};

export function GradeBadge({ grade, className }: { grade: Grade; className?: string }) {
  return (
    <span className={cn("relative inline-flex h-6 min-w-8 items-center justify-center overflow-hidden rounded-[5px] px-1.5 text-xs", GRADE_CLASS[grade], className)}>
      {grade}
    </span>
  );
}

/** Marks a rotation player missing from recent box scores. Not an official injury status. */
export function AbsentTag({ missed }: { missed: number }) {
  return (
    <span className="inline-flex h-5 items-center rounded-[4px] bg-warn-soft px-1.5 text-[10px] tracking-wider text-warn">
      {missed === 1 ? "MISSED LAST" : `MISSED ${missed}`}
    </span>
  );
}

/**
 * Teams in the current league (30 in the NBA, about 20 in the EuroLeague, 15 in the WNBA). Ranks are
 * shown as they are, but bands and colours read them on a 30-team scale so every league looks alike.
 */
export let leagueTeams = 30;
export const setLeagueTeams = (n: number) => { if (n > 1) leagueTeams = n; };
/** A rank on the 30-team scale. */
export const r30 = (rank: number) => (rank * 30) / leagueTeams;

export type Strength = "TOUGH" | "SOLID" | "NEUTRAL" | "SOFT";
export const strengthFromRank = (raw: number): Strength => { const rank = r30(raw); return (
  rank <= 6 ? "TOUGH" : rank <= 12 ? "SOLID" : rank <= 20 ? "NEUTRAL" : "SOFT"); };

export function StrengthTag({ value }: { value: Strength }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-[5px] px-2 text-[10px] tracking-[0.08em]",
        value === "TOUGH" && "bg-neg-soft text-neg",
        value === "SOLID" && "bg-warn-soft text-warn",
        value === "NEUTRAL" && "bg-card-3 text-ink-2",
        value === "SOFT" && "bg-pos-soft text-pos",
      )}
    >
      {value}
    </span>
  );
}

export function LeanTag({ lean }: { lean: "over" | "under" | "none" }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-[5px] px-2 text-[10px] tracking-[0.08em]",
        lean === "over" && "bg-pos-soft text-pos",
        lean === "under" && "bg-neg-soft text-neg",
        lean === "none" && "bg-card-3 text-ink-3",
      )}
    >
      {lean === "over" ? "LEAN OVER" : lean === "under" ? "LEAN UNDER" : "NO LEAN"}
    </span>
  );
}

/** Rank 1 = toughest. Five bands, tough to soft. */
export function rankBand(raw: number) {
  const rank = r30(raw);
  return rank <= 6 ? 0 : rank <= 10 ? 1 : rank <= 15 ? 2 : rank <= 21 ? 3 : 4;
}
export const BAND_LABELS = ["#1-6", "#7-10", "#11-15", "#16-21", "#22-30"];
export const bandColour = (band: number) =>
  ["var(--neg)", "color-mix(in srgb, var(--neg) 55%, var(--card-3))", "var(--card-3)", "color-mix(in srgb, var(--pos) 55%, var(--card-3))", "var(--pos)"][band];
export const rankText = (rank: number) => {
  const b = rankBand(rank);
  return b <= 1 ? "text-neg" : b === 2 ? "text-ink-2" : "text-pos";
};

/** A rounded, bordered panel. Sections stack as panels with a small gap between them. */
export const PANEL = "overflow-hidden rounded-xl border border-line bg-card";

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLElement>) {
  return (
    <section className={cn(PANEL, "mx-3 mb-3", className)} {...rest}>
      {children}
    </section>
  );
}

/** A panel with an optional small heading row. */
export function Panel({ title, action, children, className, bodyClass }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cn(PANEL, className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 px-3.5 pt-3">
          {title && <h3 className="text-sm text-ink-2">{title}</h3>}
          {action}
        </div>
      )}
      <div className={cn("p-3.5", bodyClass)}>{children}</div>
    </section>
  );
}

export function SectionHeader({ title, right, sub }: { title: ReactNode; right?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2.5">
      <div className="min-w-0">
        <h3 className="text-base text-ink">{title}</h3>
        {sub && (typeof sub === "string" ? <p className="mt-0.5 text-xs text-ink-3">{sub}</p> : <div className="mt-1.5 flex flex-wrap gap-1.5">{sub}</div>)}
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  );
}

export function Chip({ tone = "neutral", children }: { tone?: "pos" | "neg" | "neutral" | "accent"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-[5px] px-2 text-xs",
        tone === "pos" && "bg-pos-soft text-pos",
        tone === "neg" && "bg-neg-soft text-neg",
        tone === "neutral" && "bg-card-3 text-ink-2",
        tone === "accent" && "bg-accent-soft text-accent",
      )}
    >
      {children}
    </span>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 h-10 w-10 rounded-md border border-dashed border-line-2" />
      <p className="text-base text-ink">{title}</p>
      {body && <p className="mt-1.5 max-w-xs text-sm text-ink-3">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-card-2", className)} />;
}

const INJURY_TAG: Record<InjuryStatus, { full: string; short: string; cls: string; box: string }> = {
  Out: { full: "OUT", short: "O", cls: "bg-neg-soft text-neg", box: "bg-neg" },
  Doubtful: { full: "DOUBT", short: "D", cls: "bg-neg-soft text-neg", box: "bg-neg" },
  Questionable: { full: "QUES", short: "Q", cls: "bg-yellow-soft text-yellow", box: "bg-yellow" },
  Probable: { full: "PROB", short: "P", cls: "bg-pos-soft text-pos", box: "bg-pos" },
};

/** Square with a white plus, in the status colour. */
export function InjuryCross({ status, size = 12 }: { status: InjuryStatus; size?: number }) {
  return (
    <span aria-hidden className={cn("relative inline-block shrink-0 rounded-[2px]", INJURY_TAG[status].box)} style={{ width: size, height: size }}>
      <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white" style={{ width: size * 0.6, height: Math.max(1.5, size * 0.18) }} />
      <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white" style={{ height: size * 0.6, width: Math.max(1.5, size * 0.18) }} />
    </span>
  );
}

/** Status from the official injury report: OUT and DOUBT red, QUES yellow, PROB green. */
/** Blue: back after missing games. Full: "Returning after 6-game absence · Knee"; tiny: "Back after 6 · Knee". */
export function ReturnTag({ ret, tiny }: { ret: Returning | undefined | null; tiny?: boolean }) {
  if (!ret) return null;
  const why = ret.short && ret.short !== "Injury" ? ret.short : null;
  const text = tiny ? `Back after ${ret.games}` : `Returning after ${ret.games}-game absence`;
  return (
    <span title={`Returning after missing ${ret.games} straight games${ret.short ? ` (${ret.short})` : ""}${ret.status ? `. Listed ${ret.status.toLowerCase()}` : ""}`}
      className={cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] bg-[#3b82f6]/15 text-[#7fb2ff]", tiny ? "h-4 px-1 text-[9px]" : "h-5 px-1.5 text-[11px]")}>
      {text}
      {why && <span className="opacity-85">· {why}</span>}
    </span>
  );
}

export function InjuryTag({ injury, reason = true, tiny }: { injury: Injury | undefined | null; reason?: boolean; tiny?: boolean }) {
  if (!injury) return null;
  const t = INJURY_TAG[injury.status];
  return (
    <span
      title={`${injury.status}${injury.reason ? `: ${injury.reason}` : ""}`}
      className={cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] tracking-wider", tiny ? "h-4 px-1 text-[9px]" : "h-5 px-1.5 text-[10px]", t.cls)}
    >
      <InjuryCross status={injury.status} size={tiny ? 10 : 12} />
      {tiny ? t.short : t.full}
      {reason && injury.short && <span className="tracking-normal opacity-85">· {injury.short}</span>}
    </span>
  );
}
