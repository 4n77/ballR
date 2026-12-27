import { useState } from "react";
import { Num } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ordinal } from "@/lib/format";
import { RankChip, rankTone } from "./NextCard";
import type { WebAxis } from "@/data/types";

export type { WebAxis };


const BANDS: [number, number, string][] = [
  [75, 100, "var(--pos)"],
  [50, 75, "var(--pos)"],
  [25, 50, "var(--neg)"],
  [0, 25, "var(--neg)"],
];
const bandOpacity = (lo: number) => (lo >= 75 ? 0.1 : lo >= 50 ? 0.04 : lo >= 25 ? 0.03 : 0.08);
const fmtV = (x: number | undefined, fmt?: "dec" | "pct") => (x == null ? "-" : fmt === "pct" ? `${x.toFixed(1)}%` : x >= 100 ? x.toFixed(0) : x.toFixed(1));

/**
 * Radar of percentiles over shaded bands (bottom quarter red, top quarter green), with ranks against the
 * league beside each spoke and a table underneath. Hover or tap a spoke or a row to light it up.
 */
export function StatWeb({
  axes, pool, teams, me = "Him", them, poolLabel, note,
}: {
  axes: WebAxis[];
  /** Players in the comparison pool. */
  pool?: number;
  /** Teams in the league. */
  teams: number;
  me?: string;
  /** The opponent's short name; leave out for a defence-only web. */
  them?: string;
  poolLabel?: string;
  note?: string;
}) {
  const [hot, setHot] = useState<string | null>(null);
  const hasMe = axes.every((a) => a.playerPct != null);
  const hasDef = axes.every((a) => a.defPct != null);
  const [show, setShow] = useState<"both" | "me" | "def">("both");
  const drawMe = hasMe && show !== "def";
  const drawDef = hasDef && show !== "me";
  const n = axes.length;
  const S = 360, C = S / 2, R = 120;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, pct: number) => {
    const r = (Math.max(3, Math.min(100, pct)) / 100) * R;
    return [C + Math.cos(ang(i)) * r, C + Math.sin(ang(i)) * r] as const;
  };
  const ring = (pct: number) => axes.map((_, i) => pt(i, pct).join(",")).join(" ");
  const poly = (k: "playerPct" | "defPct") => axes.map((a, i) => pt(i, a[k] ?? 0).join(",")).join(" ");
  // A wedge from the centre halfway to each neighbouring spoke, for the highlight.
  const wedge = (i: number) => {
    const a0 = ang(i) - Math.PI / n, a1 = ang(i) + Math.PI / n;
    const p = (a: number) => `${C + Math.cos(a) * R},${C + Math.sin(a) * R}`;
    return `M${C},${C} L${p(a0)} A${R},${R} 0 0 1 ${p(a1)} Z`;
  };

  const strong = axes.filter((a) => (a.playerPct ?? 0) >= 75).length;
  const soft = axes.filter((a) => (a.defPct ?? 0) >= 66).length;
  const fits = axes.filter((a) => (a.playerPct ?? 0) >= 60 && (a.defPct ?? 0) >= 60);

  return (
    <div>
      {(hasMe || hasDef) && (
        <div className="flex flex-wrap items-center gap-2 px-4 pb-2">
          {hasMe && <Pill tone="accent" big={`${strong}/${n}`} small={`top-25% ${hasDef ? "for him" : ""}`} />}
          {hasDef && <Pill tone="def" big={`${soft}/${n}`} small={them ? `soft spots in ${them}` : "soft spots"} />}
          {hasMe && hasDef && (
            <Pill tone={fits.length >= 2 ? "pos" : "muted"} big={String(fits.length)} small={fits.length ? `fit: ${fits.map((a) => a.label.toLowerCase()).slice(0, 3).join(", ")}` : "no clear fit"} />
          )}
          {hasMe && hasDef && (
            <div className="ml-auto flex rounded-[6px] bg-card-2 p-0.5 text-[11px]">
              {(["both", "me", "def"] as const).map((k) => (
                <button key={k} type="button" onClick={() => setShow(k)} className={cn("rounded-[4px] px-2 py-0.5", show === k ? "bg-card-3 text-ink" : "text-ink-3 hover:text-ink-2")}>
                  {k === "both" ? "Both" : k === "me" ? me : them}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {/* Side by side only when its own box is wide enough, so it also works in half a page. */}
      <div className="@container">
      <div className={cn("grid grid-cols-1 items-center gap-3 px-4 pb-4", n >= 3 && "@2xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)]")}>
        {n >= 3 && <svg viewBox={`-40 -4 ${S + 80} ${S + 8}`} className="mx-auto w-full max-w-[420px] overflow-visible" role="img" aria-label="Stat web">
          {/* Bands behind: bottom quarter red, top quarter green. */}
          {BANDS.map(([lo, hi, c]) => (
            <path key={lo} d={`M${ring(hi).split(" ").map((p, i) => (i ? "L" : "") + p).join(" ")} Z M${ring(Math.max(lo, 0.01)).split(" ").reverse().map((p, i) => (i ? "L" : "") + p).join(" ")} Z`} fill={c} fillOpacity={bandOpacity(lo)} fillRule="evenodd" />
          ))}
          {axes.map((a, i) => hot === a.key && <path key={`w${a.key}`} d={wedge(i)} fill="var(--ink, var(--text))" fillOpacity={0.07} />)}
          {[25, 50, 75, 100].map((p) => (
            <polygon key={p} points={ring(p)} fill="none" stroke="var(--line-2)" strokeWidth={p === 50 ? 1.2 : 0.8} strokeDasharray={p === 50 ? "3 3" : undefined} />
          ))}
          <text x={C + 3} y={C - R * 0.75 - 2} className="fill-[var(--text-3)] text-[8px]">75th</text>
          <text x={C + 3} y={C - R * 0.5 - 2} className="fill-[var(--text-3)] text-[8px]">50th</text>
          {axes.map((a, i) => {
            const [x, y] = pt(i, 100);
            return <line key={a.key} x1={C} y1={C} x2={x} y2={y} stroke="var(--line)" />;
          })}
          {drawDef && <polygon points={poly("defPct")} fill="var(--def)" fillOpacity={0.14} stroke="var(--def)" strokeWidth={1.6} strokeLinejoin="round" />}
          {drawMe && <polygon points={poly("playerPct")} fill="var(--accent)" fillOpacity={0.2} stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" />}
          {axes.map((a, i) => (
            <g key={`d${a.key}`}>
              {drawDef && (() => { const [x, y] = pt(i, a.defPct!); return <circle cx={x} cy={y} r={hot === a.key ? 4.5 : 3} fill="var(--def)" />; })()}
              {drawMe && (() => {
                const [x, y] = pt(i, a.playerPct!);
                const glow = a.playerPct! >= 75 ? "var(--pos)" : a.playerPct! <= 25 ? "var(--neg)" : null;
                return <>{glow && <circle cx={x} cy={y} r={9} fill={glow} fillOpacity={0.25} />}<circle cx={x} cy={y} r={hot === a.key ? 5 : 3.5} fill="var(--accent)" stroke="var(--card)" strokeWidth={1} /></>;
              })()}
            </g>
          ))}
          {axes.map((a, i) => {
            const [lx, ly] = pt(i, 122);
            const anchor = Math.abs(lx - C) < 10 ? "middle" : lx > C ? "start" : "end";
            const sub = hasMe && drawMe && a.playerRank != null ? `#${a.playerRank}` : a.defRank != null ? `#${a.defRank}` : a.vsLeague != null ? `${a.vsLeague > 0 ? "+" : ""}${Math.round(a.vsLeague * 100)}%` : "";
            const subTone = drawMe && a.playerPct != null ? (a.playerPct >= 75 ? "var(--pos)" : a.playerPct <= 25 ? "var(--neg)" : "var(--text-3)")
              : a.defPct != null ? (a.defPct >= 66 ? "var(--pos)" : a.defPct <= 33 ? "var(--neg)" : "var(--text-3)") : "var(--text-3)";
            return (
              <g key={`l${a.key}`} onPointerEnter={() => setHot(a.key)} onPointerLeave={() => setHot(null)} onClick={() => setHot(hot === a.key ? null : a.key)} className="cursor-default">
                <text x={lx} y={ly - 5} textAnchor={anchor} dominantBaseline="middle" className={cn("text-[12px]", hot === a.key ? "fill-[var(--text)]" : "fill-[var(--text-2)]")}>{a.label}</text>
                <text x={lx} y={ly + 8} textAnchor={anchor} dominantBaseline="middle" fontSize="11" fill={subTone}>{sub}</text>
              </g>
            );
          })}
        </svg>}

        <div className="min-w-0">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[10px] text-ink-3 uppercase">
                <th className="py-1 text-left font-normal">{hasMe ? "A game" : "Allowed a game"}</th>
                {hasMe && <th className="px-1 text-left font-normal text-accent">{me} · rank</th>}
                {hasDef && <th className="px-1 text-left font-normal text-def">{them ? `${them} allows` : "Allows"} · rank</th>}
              </tr>
            </thead>
            <tbody>
              {axes.map((a) => (
                <tr key={a.key} onPointerEnter={() => setHot(a.key)} onPointerLeave={() => setHot(null)} className={cn("border-t border-line transition-colors", hot === a.key && "bg-card-2")}>
                  <td className="py-1.5 pr-2 text-ink-2">{a.label}</td>
                  {hasMe && (
                    <td className="px-1 py-1.5">
                      <div className="flex items-center gap-1.5">
                        <Num className="w-10 text-ink">{fmtV(a.player, a.fmt)}</Num>
                        <Bar pct={a.playerPct!} colour="var(--accent)" />
                        <Num className={cn("w-16 text-[10px]", a.playerPct! >= 75 ? "text-pos" : a.playerPct! <= 25 ? "text-neg" : "text-ink-3")}>
                          {a.playerRank != null && pool ? `#${a.playerRank} of ${pool}` : ordinal(Math.round(a.playerPct!))}
                        </Num>
                      </div>
                    </td>
                  )}
                  {hasDef && (
                    <td className="px-1 py-1.5">
                      <div className="flex items-center gap-1.5">
                        <Num className={cn("w-10", rankTone(a.defRank, teams))}>{fmtV(a.def, a.fmt)}</Num>
                        <Bar pct={a.defPct!} colour="var(--def)" />
                        {a.defRank != null ? <RankChip rank={a.defRank} n={teams} /> : null}
                        {a.vsLeague != null && <Num className={cn("text-[10px]", a.vsLeague > 0.03 ? "text-pos" : a.vsLeague < -0.03 ? "text-neg" : "text-ink-3")}>{`${a.vsLeague > 0 ? "+" : ""}${Math.round(a.vsLeague * 100)}%`}</Num>}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[10px] leading-snug text-ink-3">
            {note ?? "Per game this season."}{hasMe && pool ? ` ${me}: against ${pool} ${poolLabel ?? "regulars"}, #1 is the most.` : ""}{hasDef ? ` Defence: #1 of ${teams} gives up the least; further out on the web is softer.` : ""}
          </p>
        </div>
      </div>
      </div>
    </div>
  );
}

function Bar({ pct, colour }: { pct: number; colour: string }) {
  return (
    <span className="relative hidden h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-card-3 sm:inline-block">
      <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(4, pct)}%`, background: colour }} />
      <span className="absolute inset-y-0 left-1/2 w-px bg-card" />
    </span>
  );
}

function Pill({ big, small, tone }: { big: string; small: string; tone: "accent" | "def" | "pos" | "muted" }) {
  const c = tone === "accent" ? "text-accent" : tone === "def" ? "text-def" : tone === "pos" ? "text-pos" : "text-ink-2";
  return (
    <span className="inline-flex max-w-full items-baseline gap-1.5 rounded-[6px] bg-card-2 px-2 py-1">
      <Num className={cn("text-sm", c)}>{big}</Num>
      <span className="truncate text-[11px] text-ink-3">{small}</span>
    </span>
  );
}

/** The surname for a short label, skipping suffixes such as Jr. */
export function surname(name?: string) {
  const parts = (name ?? "").split(" ").filter((p) => !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(p));
  return parts[parts.length - 1] ?? "";
}
