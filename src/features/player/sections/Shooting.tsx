import { useState } from "react";
import { BAND_LABELS, Card, LeanTag, Num, Segmented, Skeleton, bandColour, rankBand, rankText } from "@/components/ui";
import { useAdapter, useAsync } from "@/data/hooks";
import { cn } from "@/lib/cn";
import type { PlayerDetail, ShotZone } from "@/data/types";

const INSIDE: ShotZone["id"][] = ["ra", "paint", "mid"];
const THREE: ShotZone["id"][] = ["lc3", "rc3", "atb3"];

function weighted(zones: ShotZone[], ids: ShotZone["id"][]) {
  const z = zones.filter((x) => ids.includes(x.id));
  const share = z.reduce((a, b) => a + b.share, 0);
  const rank = z.reduce((a, b) => a + b.share * b.oppRank, 0) / Math.max(0.0001, share);
  const lead = z.slice().sort((a, b) => b.share - a.share)[0];
  return { share, rank, lead };
}
const leanOf = (rank: number) => (rank >= 17 ? "over" : rank <= 11 ? "under" : "none") as "over" | "under" | "none";
const word = (rank: number) => (rank >= 17 ? "favourable" : rank <= 11 ? "tough" : "neutral");

export function ShootingSection({ data }: { data: PlayerDetail }) {
  const adapter = useAdapter();
  const [season, setSeason] = useState("2026");
  const zones = useAsync(() => adapter.getShotProfile(data.player.id, data.opponent.id, season), [data.player.id, season]);
  const plays = useAsync(() => adapter.getPlayTypes(data.player.id, data.opponent.id), [data.player.id]);
  const opp = data.opponent.abbr;

  const z = zones.data;
  const two = z && weighted(z, INSIDE);
  const three = z && weighted(z, THREE);
  const overall = z && z.reduce((a, b) => a + b.share * b.oppRank, 0);

  return (
    <>
      <Card>
        <div className="flex items-center justify-between px-4 pt-4 pb-3">
          <h3 className="text-base text-ink">Shot chart</h3>
          <Segmented size="sm" value={season} onChange={setSeason} options={[{ value: "2026", label: "2026" }, { value: "2025", label: "2025" }]} />
        </div>
        {z ? <Court zones={z} /> : <Skeleton className="mx-4 h-72" />}
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 pt-3 text-xs text-ink-3">
          <span><span className="text-ink">%</span> share of made shots</span>
          <span><span className="text-ink">#</span> {opp} defence rank</span>
        </div>
        <div className="mx-4 mt-3 border-t border-line pt-3 pb-4">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-ink">Defence rank · {opp}</span>
            <span className="text-xs text-ink-3">Lower = tougher</span>
          </div>
          <div className="mt-2 grid grid-cols-5 gap-1.5">
            {BAND_LABELS.map((l, i) => (
              <div key={l} className="text-center">
                <div className="h-2 rounded-[2px]" style={{ background: bandColour(i) }} />
                <div className="mt-1 text-[10px] text-ink-3">{l}</div>
              </div>
            ))}
          </div>
        </div>

        {two && three && overall !== null && overall !== undefined && (
          <div className="divide-y divide-line border-t border-line">
            <Takeaway
              title="Points"
              lean={leanOf(overall)}
              body={`${Math.round(two.share * 100)}% inside / ${Math.round(three.share * 100)}% from three. The 2-point matchup grades ${word(two.rank)} and the 3-point matchup grades ${word(three.rank)}.`}
            />
            <Takeaway
              title="3PT made"
              lean={leanOf(three.rank)}
              body={`${Math.round(three.share * 100)}% of makes from three, led by ${three.lead.label.toLowerCase()} against the #${three.lead.oppRank} defence there. ${three.rank >= 17 ? "Volume plus a soft perimeter points to the over." : three.rank <= 11 ? "This perimeter defence takes away the main source of makes." : "No clear edge from the matchup."}`}
            />
            <Takeaway
              title="2PT made"
              lean={leanOf(two.rank)}
              body={`${Math.round(two.share * 100)}% of makes inside the arc, led by the ${two.lead.label.toLowerCase()} against the #${two.lead.oppRank} defence there.`}
            />
          </div>
        )}
      </Card>

      <Card>
        <div className="px-4 pt-4 pb-3">
          <h3 className="text-base text-ink">Play type analysis</h3>
          <p className="mt-1 text-sm text-ink-3">How {data.player.name.split(" ")[0]} scores, and how {opp} defends it.</p>
        </div>
        {plays.data ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-line text-[11px] text-ink-3">
                <th className="px-4 py-2.5 text-left">Play type</th>
                <th className="px-2 py-2.5 text-right">Freq</th>
                <th className="px-2 py-2.5 text-right">PPP</th>
                <th className="px-4 py-2.5 text-right">{opp} rank</th>
              </tr>
            </thead>
            <tbody>
              {plays.data.map((p) => (
                <tr key={p.name} className="border-b border-line last:border-b-0">
                  <td className="px-4 py-3">
                    <div className="text-ink">{p.name}</div>
                    <div className="mt-1.5 h-1 w-full max-w-[140px] rounded-full bg-card-3">
                      <div className="h-full rounded-full bg-ink-3" style={{ width: `${Math.min(100, p.freq * 250)}%` }} />
                    </div>
                  </td>
                  <td className="px-2 py-3 text-right text-ink-2"><Num>{`${Math.round(p.freq * 100)}%`}</Num></td>
                  <td className="px-2 py-3 text-right text-ink-2"><Num>{p.ppp.toFixed(2)}</Num></td>
                  <td className={cn("px-4 py-3 text-right", rankText(p.oppRank))}>#{p.oppRank}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Skeleton className="mx-4 mb-4 h-48" />
        )}
        <p className="border-t border-line px-4 py-3 text-xs text-ink-3">PPP: points per possession. Rank 30 is the softest defence against that play type.</p>
      </Card>
    </>
  );
}

function Takeaway({ title, lean, body }: { title: string; lean: "over" | "under" | "none"; body: string }) {
  return (
    <div className="px-4 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-base text-ink">{title}</span>
        <LeanTag lean={lean} />
      </div>
      <p className="mt-1.5 text-sm text-ink-2">{body}</p>
    </div>
  );
}

/* Half court, 10 units per foot, hoop at the bottom. */
function Court({ zones }: { zones: ShotZone[] }) {
  const by = Object.fromEntries(zones.map((z) => [z.id, z]));
  const fill = (id: ShotZone["id"]) => bandColour(rankBand(by[id].oppRank));
  const HX = 250, HY = 417.5, R3 = 237.5, CY = 328;
  const twoPt = `M30,470 L30,${CY} A${R3},${R3} 0 0 1 470,${CY} L470,470 Z`;
  const paint = "M170,470 L170,280 L330,280 L330,470 Z";
  const ra = `M210,470 L210,${HY} A40,40 0 0 1 290,${HY} L290,470 Z`;
  const stroke = { stroke: "var(--bg)", strokeWidth: 4 };

  const Label = ({ id, x, y }: { id: ShotZone["id"]; x: number; y: number }) => (
    <g transform={`translate(${x},${y})`}>
      <rect x={-30} y={-24} width={60} height={46} rx={7} fill="var(--card)" fillOpacity="0.92" stroke="var(--line-2)" />
      <text y={-3} textAnchor="middle" fontSize="17" fill="var(--text)">{Math.round(by[id].share * 100)}%</text>
      <text y={15} textAnchor="middle" fontSize="12" fill="var(--text-2)">#{by[id].oppRank}</text>
    </g>
  );

  return (
    <div className="px-4">
      <svg viewBox="0 0 500 470" className="mx-auto block h-auto w-full max-w-[460px] overflow-hidden rounded-md" role="img" aria-label="Shot chart by zone">
        <rect x="0" y="0" width="500" height="470" style={{ fill: fill("atb3"), transition: "fill 200ms" }} />
        <rect x="0" y={CY} width="30" height={470 - CY} style={{ fill: fill("lc3"), ...stroke }} />
        <rect x="470" y={CY} width="30" height={470 - CY} style={{ fill: fill("rc3"), ...stroke }} />
        <path d={twoPt} style={{ fill: fill("mid"), ...stroke }} />
        <path d={paint} style={{ fill: fill("paint"), ...stroke }} />
        <path d={ra} style={{ fill: fill("ra"), ...stroke }} />
        <circle cx={HX} cy={HY} r="7.5" fill="none" stroke="var(--bg)" strokeWidth="3" />
        <line x1="220" x2="280" y1="430" y2="430" stroke="var(--bg)" strokeWidth="3" />
        <Label id="atb3" x={250} y={70} />
        <Label id="mid" x={250} y={225} />
        <Label id="paint" x={250} y={325} />
        <Label id="ra" x={250} y={392} />
        <Label id="lc3" x={46} y={400} />
        <Label id="rc3" x={454} y={400} />
      </svg>
    </div>
  );
}
