import { cn } from "@/lib/cn";
import { gradeSummary, type GradeResult } from "@/stats/grade";
import { GradeBadge } from "./ui";

const tone = (s: number) => (s > 0.15 ? "bg-pos" : s < -0.15 ? "bg-neg" : "bg-ink-3");
const text = (s: number) => (s > 0.15 ? "text-pos" : s < -0.15 ? "text-neg" : "text-ink-2");

/** The grade, a one-line verdict, then each factor behind it: green helps this side, red works against it. */
export function GradeWhy({ result, side, className, extra }: { result: GradeResult; side: "over" | "under"; className?: string; extra?: React.ReactNode }) {
  const order = ["model", "form", "matchup", "minutes", "h2h", "sample"];
  const factors = [...result.factors].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return (
    <div className={cn("rounded-lg bg-card-2 p-2.5", className)}>
      <div className="flex items-center gap-2">
        <GradeBadge grade={result.grade} />
        <div className="min-w-0 text-xs leading-snug">
          <div className="text-ink">Grade for the {side}</div>
          <div className="text-ink-3">{gradeSummary(result)}</div>
        </div>
      </div>
      <ul className="mt-2 space-y-1.5">
        {factors.map((f) => (
          <li key={f.key} className="flex gap-2 text-xs leading-snug">
            <span className={cn("mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full", tone(f.score))} aria-hidden />
            <span className={cn("w-[74px] shrink-0", text(f.score))}>{f.label}</span>
            <span className="min-w-0 text-ink-2">{f.text}</span>
          </li>
        ))}
        {extra}
      </ul>
      {result.capped && <p className="mt-2 text-[11px] text-ink-3">{result.capped}</p>}
    </div>
  );
}
