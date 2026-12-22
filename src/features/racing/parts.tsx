import { useState } from "react";
import { cn } from "@/lib/cn";
import { figClass, type FormView, type Person, type Runner } from "@/data/racing/data";

/** The jockey's colours, or the saddle-cloth number when there's no image. */
export function Silk({ r, size = 28 }: { r: Pick<Runner, "silk" | "no">; size?: number }) {
  const [bad, setBad] = useState(false);
  if (r.silk && !bad) return <img src={r.silk} alt="" loading="lazy" onError={() => setBad(true)} className="shrink-0 object-contain" style={{ width: size, height: size }} />;
  return <span className="inline-flex shrink-0 items-center justify-center rounded-md bg-card-3 text-ink-2" style={{ width: size, height: size, fontSize: size * 0.42 }}>{r.no ?? "?"}</span>;
}

/** Last six runs as coloured boxes, newest on the left: 1st lime, 2nd green, 3rd yellow, unplaced grey, falls red. */
export function FormBoxes({ form, size = 18 }: { form: FormView; size?: number }) {
  if (!form.figs.length) return <span className="text-[10px] text-ink-3">First run</span>;
  return (
    <span className="inline-flex gap-0.5">
      {form.figs.map((x, i) => (
        <span key={i} title={`${x.run[0]} ${x.run[1]}: ${x.pos != null ? `${x.pos}${x.run[6] ? ` of ${x.run[6]}` : ""}` : x.run[9] ?? "did not finish"}`}
          className={cn("inline-flex items-center justify-center rounded-[4px] font-medium", figClass(x.f))} style={{ width: size, height: size, fontSize: size * 0.55 }}>
          {x.f}
        </span>
      ))}
    </span>
  );
}

/** Wins from rides in the last 30 days, coloured by strike rate. */
export function PersonChip({ p, label }: { p: Person | undefined | null; label: string }) {
  if (!p) return null;
  const [rides, wins] = p.d30;
  const rate = rides ? wins / rides : 0;
  return (
    <span className={cn("rounded-[4px] px-1 text-[9px]", !rides ? "bg-card-2 text-ink-3" : rate >= 0.2 ? "bg-pos-soft text-pos" : rate >= 0.1 ? "bg-card-3 text-ink-2" : "bg-neg-soft text-neg")}
      title={`${label}: ${wins} wins from ${rides} rides in 30 days`}>
      {rides ? `${wins}/${rides}` : "-"}
    </span>
  );
}
