import { useState } from "react";
import { Empty, Num, PANEL, Segmented, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Person } from "@/data/racing/data";
import { useRacing } from "./RacingHome";

/** Jockeys and trainers in form: wins and places from settled rides in the last 14 or 30 days, with today's rides. */
export function RacingForm() {
  const { data: w, error } = useRacing();
  const [who, setWho] = useState<"jockeys" | "trainers">("jockeys");
  const [win, setWin] = useState<"d14" | "d30">("d30");
  if (error) return <Empty title="Couldn't load racing" body={error.message} />;
  if (!w) return <Skeleton className="m-4 h-96" />;
  const people = w[who];
  const now = Date.now() / 1000;
  const rides = new Map<string, number>();
  for (const r of w.races) if (r.t > now) for (const x of r.runners) {
    const id = who === "jockeys" ? x.jockey : x.trainer;
    if (id != null) rides.set(String(id), (rides.get(String(id)) ?? 0) + 1);
  }
  const rows = Object.entries(people).filter((e): e is [string, Person] => !!e[1] && e[1][win][0] >= 5)
    .sort((a, b) => b[1][win][1] / b[1][win][0] - a[1][win][1] / a[1][win][0] || b[1][win][1] - a[1][win][1]).slice(0, 60);
  return (
    <div className="space-y-3 px-4 pt-4">
      <h1 className="text-2xl text-ink">In form</h1>
      <div className="flex flex-wrap gap-2">
        <Segmented size="sm" value={who} onChange={setWho} options={[{ value: "jockeys", label: "Jockeys" }, { value: "trainers", label: "Trainers" }]} />
        <Segmented size="sm" value={win} onChange={setWin} options={[{ value: "d14", label: "14 days" }, { value: "d30", label: "30 days" }]} />
      </div>
      {rows.length === 0 ? <Empty title="Not enough settled rides yet" body="Form builds up from results in the data." /> : (
        <section className={cn(PANEL, "overflow-hidden")}>
          <table className="w-full text-xs">
            <thead><tr className="border-b border-line text-[10px] text-ink-3 uppercase">
              <th className="py-2 pl-4 text-left font-normal">{who === "jockeys" ? "Jockey" : "Trainer"}</th>
              <th className="text-right font-normal">Rides</th><th className="text-right font-normal">Wins</th><th className="text-right font-normal">Top 3</th>
              <th className="px-2 text-right font-normal">Strike</th><th className="pr-4 text-right font-normal">Upcoming</th>
            </tr></thead>
            <tbody>
              {rows.map(([id, p]) => {
                const [n, wins, top] = p[win];
                const sr = wins / n;
                return (
                  <tr key={id} className="border-b border-line last:border-b-0">
                    <td className="py-2 pl-4 text-ink">{p.n}</td>
                    <td className="text-right text-ink-2"><Num>{String(n)}</Num></td>
                    <td className="text-right text-ink"><Num>{String(wins)}</Num></td>
                    <td className="text-right text-ink-2"><Num>{String(top)}</Num></td>
                    <td className="px-2 text-right">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-card-3 sm:block"><span className={cn("block h-full rounded-full", sr >= 0.2 ? "bg-pos" : sr >= 0.1 ? "bg-ink-3" : "bg-neg")} style={{ width: `${Math.min(100, sr * 250)}%` }} /></span>
                        <Num className={sr >= 0.2 ? "text-pos" : sr < 0.1 ? "text-neg" : "text-ink-2"}>{`${Math.round(sr * 100)}%`}</Num>
                      </span>
                    </td>
                    <td className="pr-4 text-right text-ink-2"><Num>{String(rides.get(id) ?? 0)}</Num></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      <p className="text-[11px] text-ink-3">At least five settled rides in the window. Strike rate is wins from rides.</p>
    </div>
  );
}
