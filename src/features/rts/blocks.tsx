import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Check, ChevronDown, Copy } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatOdds } from "@/lib/format";
import { useSettings } from "@/store/settings";
import { sportName, type Leg } from "./pool";
import { assess, combo, gradeOf, hitsIn, isHit, when, type Assessment, type Block, type HistRow, type Tone } from "./brain";

/* ------------------------------------------------------------ small parts */

const TONE_TEXT: Record<Tone, string> = { pos: "text-pos", neg: "text-neg", mid: "text-ink-2" };
const TONE_BG: Record<Tone, string> = { pos: "bg-pos-soft text-pos", neg: "bg-neg-soft text-neg", mid: "bg-card-3 text-ink-2" };
const pct = (x: number) => `${Math.round(x * 100)}%`;
const n1 = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

/** **bold** inside plain text. */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return <>{parts.map((p, i) => (p.startsWith("**") ? <strong key={i} className="font-semibold text-ink">{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>))}</>;
}

function useOdds() {
  const fmt = useSettings((s) => s.oddsFormat);
  return (d: number) => formatOdds(d, fmt);
}

function SportTag({ leg }: { leg: Leg }) {
  return <span className="rounded-[3px] bg-[#8b5cf6]/15 px-1 py-px text-[9px] leading-none tracking-wider text-[#b69cff] uppercase">{sportName(leg.sport)}</span>;
}

export function GradeChip({ a, big }: { a: Assessment; big?: boolean }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-[5px] font-semibold tabular-nums", TONE_BG[a.tone], big ? "h-7 min-w-9 px-1.5 text-sm" : "h-5 min-w-7 px-1 text-[11px]")}>
      {a.grade}
    </span>
  );
}

/** One square per recent game, oldest first: green landed, red missed. */
function HitStrip({ leg, n = 10 }: { leg: Leg; n?: number }) {
  const xs = leg.recent.slice(-n);
  if (!xs.length) return null;
  return (
    <span className="flex items-center gap-[2px]" aria-label={`${xs.filter((v) => isHit(leg, v)).length} of last ${xs.length}`}>
      {xs.map((v, i) => <span key={i} className={cn("h-2.5 w-[5px] rounded-[1px]", isHit(leg, v) ? "bg-pos" : "bg-neg/70")} />)}
    </span>
  );
}

/** The last games against the line: bars, a dashed line, and the value on each. */
function MiniBars({ leg, values, labels, line, height = 92 }: { leg: Leg; values?: number[]; labels?: string[]; line?: number | null; height?: number }) {
  const xs = (values ?? leg.recent).slice(-15);
  const lb = (labels ?? leg.recentOpp).slice(-xs.length);
  const L = line === undefined ? leg.line : line;
  if (!xs.length) return null;
  const max = Math.max(...xs, L ?? 0, 1) * 1.15;
  const W = 100, H = 100;
  // A short history keeps bars a normal width, centred, rather than stretching two bars across the card.
  const slots = Math.max(xs.length, 8);
  const off = (slots - xs.length) / 2;
  const bw = W / slots;
  const y = (v: number) => H - (v / max) * H;
  return (
    <div>
      <div className="relative" style={{ height }}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {xs.map((v, i) => (
            <rect key={i} x={(i + off) * bw + bw * 0.14} width={bw * 0.72} y={y(Math.max(v, max * 0.012))} height={H - y(Math.max(v, max * 0.012))} rx={0.8} className={isHit(leg, v) ? "fill-pos" : "fill-neg/75"} />
          ))}
          {L != null && <line x1={0} x2={W} y1={y(L)} y2={y(L)} stroke="var(--accent)" strokeWidth={1.4} strokeDasharray="3 2.5" vectorEffect="non-scaling-stroke" />}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex">
          {off > 0 && <div style={{ flex: off }} />}
          {xs.map((v, i) => (
            <div key={i} className="relative flex-1">
              <span className="absolute inset-x-0 text-center text-[9px] leading-none text-ink-2 tabular-nums" style={{ bottom: `${(v / max) * 100}%`, marginBottom: 2 }}>{n1(v)}</span>
            </div>
          ))}
          {off > 0 && <div style={{ flex: off }} />}
        </div>
      </div>
      {lb.some(Boolean) && (
        <div className="mt-1 flex">
          {off > 0 && <div style={{ flex: off }} />}
          {lb.map((t, i) => <span key={i} className="flex-1 truncate text-center text-[8px] leading-none text-ink-3">{t.length > 4 ? t.slice(0, 3).toUpperCase() : t}</span>)}
          {off > 0 && <div style={{ flex: off }} />}
        </div>
      )}
    </div>
  );
}

/** A half ring filled to the score, grade in the middle. */
function Gauge({ a }: { a: Assessment }) {
  const r = 34, c = Math.PI * r;
  const col = a.tone === "pos" ? "var(--pos)" : a.tone === "neg" ? "var(--neg)" : "var(--text-2)";
  return (
    <div className="relative h-[52px] w-[88px] shrink-0">
      <svg viewBox="0 0 88 52" className="h-full w-full">
        <path d="M10 46 A34 34 0 0 1 78 46" fill="none" stroke="var(--card-3)" strokeWidth={7} strokeLinecap="round" />
        <path d="M10 46 A34 34 0 0 1 78 46" fill="none" stroke={col} strokeWidth={7} strokeLinecap="round" strokeDasharray={`${(a.score / 100) * c} ${c}`} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center leading-none">
        <span className={cn("text-lg font-semibold", TONE_TEXT[a.tone])}>{a.grade}</span>
        <span className="mt-0.5 text-[9px] tracking-wide text-ink-3 uppercase">{a.verdict}</span>
      </div>
    </div>
  );
}

function Tile({ k, v, sub, tone }: { k: string; v: string; sub?: string; tone?: Tone }) {
  return (
    <div className="min-w-0 rounded-md bg-card-2 px-2 py-1.5">
      <div className="text-[9px] tracking-wide text-ink-3 uppercase">{k}</div>
      <div className={cn("text-sm leading-tight font-semibold tabular-nums", tone ? TONE_TEXT[tone] : "text-ink")}>{v}</div>
      {sub && <div className="truncate text-[9px] text-ink-3 tabular-nums">{sub}</div>}
    </div>
  );
}
const rateTone = (h: number, n: number): Tone => (!n ? "mid" : h / n >= 0.7 ? "pos" : h / n <= 0.4 ? "neg" : "mid");

function OpenLink({ to, children, onGo }: { to: string; children: ReactNode; onGo?: () => void }) {
  return (
    <Link to={to} onClick={onGo} className="inline-flex items-center gap-1 text-[11px] text-[#b69cff] hover:text-[#d4c4ff]">
      {children}<ArrowUpRight size={12} />
    </Link>
  );
}

/* ------------------------------------------------------------ a bet in full */

export function BetCard({ leg, note, onGo, flat }: { leg: Leg; note?: string; onGo?: () => void; flat?: boolean }) {
  const a = assess(leg);
  const odds = useOdds();
  const name = leg.kind === "prop" ? leg.who : leg.label;
  return (
    <div className={cn(!flat && "rounded-xl border border-line bg-card", "p-3")}>
      {note && <div className="mb-1.5 text-[10px] tracking-wide text-[#b69cff] uppercase">{note}</div>}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5"><SportTag leg={leg} /><span className="truncate text-[10px] text-ink-3">{leg.gameLabel} · {when(leg.startMs)}</span></div>
          <div className="mt-1 truncate text-[15px] leading-tight font-semibold text-ink">{name}</div>
          {leg.kind === "prop" && <div className="truncate text-sm text-ink-2">{leg.label}</div>}
          <div className="mt-1.5 flex items-center gap-2 text-xs tabular-nums">
            <span className="text-ink">{pct(leg.p)}</span>
            <span className="text-ink-3">fair {odds(leg.fair)}</span>
            {leg.price && <span className={cn(leg.ev != null && leg.ev > 0 ? "text-pos" : "text-ink-3")}>best {odds(leg.price)}{leg.book ? ` ${leg.book}` : ""}</span>}
          </div>
        </div>
        <Gauge a={a} />
      </div>

      {leg.recent.length > 0 && (
        <>
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {a.l5 && <Tile k="L5" v={a.l5[1] ? pct(a.l5[0] / a.l5[1]) : "-"} sub={`${a.l5[0]}/${a.l5[1]}`} tone={rateTone(...a.l5)} />}
            {a.l10 && <Tile k="L10" v={a.l10[1] ? pct(a.l10[0] / a.l10[1]) : "-"} sub={`${a.l10[0]}/${a.l10[1]}`} tone={rateTone(...a.l10)} />}
            {a.l20 && <Tile k={`L${a.l20[1]}`} v={a.l20[1] ? pct(a.l20[0] / a.l20[1]) : "-"} sub={`${a.l20[0]}/${a.l20[1]}`} tone={rateTone(...a.l20)} />}
            <Tile k={`v ${leg.opp.length > 5 ? leg.opp.slice(0, 3).toUpperCase() : leg.opp}`} v={leg.h2h ? pct(leg.h2h.hits / leg.h2h.n) : "-"} sub={leg.h2h ? `${leg.h2h.hits}/${leg.h2h.n}` : "no games"} tone={leg.h2h ? rateTone(leg.h2h.hits, leg.h2h.n) : undefined} />
          </div>
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-[10px] text-ink-3">
              <span>Last {Math.min(15, leg.recent.length)} games</span>
              {leg.line != null && <span className="flex items-center gap-1"><span className="inline-block h-0 w-3 border-t border-dashed border-accent" />{leg.line} line</span>}
            </div>
            <MiniBars leg={leg} />
          </div>
        </>
      )}

      <ul className="mt-3 space-y-1">
        {a.reasons.map((r, i) => (
          <li key={i} className="flex items-start gap-2 text-xs leading-snug text-ink-2">
            <span className={cn("mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full", r.tone === "pos" ? "bg-pos" : r.tone === "neg" ? "bg-neg" : "bg-ink-3")} />
            {r.text}
          </li>
        ))}
      </ul>
      <div className="mt-2.5 flex justify-end"><OpenLink to={leg.href} onGo={onGo}>{leg.kind === "prop" ? "Full player page" : "Full match page"}</OpenLink></div>
    </div>
  );
}

/* ------------------------------------------------------------ a list of legs */

export function LegRow({ leg, onGo, perfect }: { leg: Leg; onGo?: () => void; perfect?: boolean }) {
  const [open, setOpen] = useState(false);
  const a = assess(leg);
  const odds = useOdds();
  const [h, n] = hitsIn(leg, 10);
  return (
    <li className="border-b border-line last:border-b-0">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-card-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <SportTag leg={leg} />
            <span className="truncate text-[13px] leading-tight text-ink">{leg.kind === "prop" ? leg.who : leg.gameLabel}</span>
          </div>
          <div className="mt-0.5 truncate text-xs text-ink-2">{leg.label}</div>
          {leg.recent.length > 0 && (
            <div className="mt-1 flex items-center gap-1.5">
              <HitStrip leg={leg} />
              <span className={cn("text-[10px] tabular-nums", perfect && h === n ? "text-pos" : "text-ink-3")}>{h}/{n}</span>
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <GradeChip a={a} />
          <span className="text-[11px] text-ink-2 tabular-nums">{pct(leg.p)} · {odds(leg.price ?? leg.fair)}</span>
        </div>
        <ChevronDown size={14} className={cn("shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="border-t border-line bg-bg/40"><BetCard leg={leg} onGo={onGo} flat /></div>}
    </li>
  );
}

function LegList({ title, sub, legs, onGo, perfect }: { title: string; sub?: string; legs: Leg[]; onGo?: () => void; perfect?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <div className="flex items-baseline justify-between gap-2 border-b border-line px-3 py-2">
        <span className="text-[11px] font-semibold tracking-wide text-ink uppercase">{title}</span>
        <span className="text-[10px] text-ink-3">{sub ?? `${legs.length} · tap for detail`}</span>
      </div>
      <ul>{legs.map((l) => <LegRow key={l.id} leg={l} onGo={onGo} perfect={perfect} />)}</ul>
    </div>
  );
}

/* ------------------------------------------------------------ a slip */

function Slip({ title, legs, note, onGo }: { title: string; legs: Leg[]; note?: string; sgm: boolean; onGo?: () => void }) {
  const odds = useOdds();
  const c = combo(legs);
  const [copied, setCopied] = useState(false);
  // Chance the slip is still alive after each leg, in kick-off order.
  let run = 1;
  const ladder = legs.map((l) => (run *= l.p));
  const avgGrade = Math.round(legs.reduce((s, l) => s + assess(l).score, 0) / legs.length);
  const copy = () => {
    const txt = [title, ...legs.map((l) => `${l.kind === "prop" ? `${l.who} ` : ""}${l.label} (${l.gameLabel}) @ ${odds(l.price ?? l.fair)}`), `Pays ${odds(c.book ?? c.fair)}`].join("\n");
    navigator.clipboard?.writeText(txt).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
  };
  return (
    <div className="overflow-hidden rounded-xl border border-[#8b5cf6]/35 bg-card shadow-[0_0_0_1px_rgb(139_92_246/0.08),0_12px_40px_-18px_rgb(139_92_246/0.55)]">
      <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-[#8b5cf6]/20 to-transparent px-3 py-2.5">
        <span className="min-w-0 truncate text-[12px] font-semibold tracking-wide text-ink uppercase">{title}</span>
        <button onClick={copy} className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line-2 px-2 py-1 text-[10px] text-ink-2 hover:text-ink">
          {copied ? <Check size={11} /> : <Copy size={11} />}{copied ? "Copied" : "Copy"}
        </button>
      </div>
      <ul>{legs.map((l) => <LegRow key={l.id} leg={l} onGo={onGo} />)}</ul>
      <div className="border-t border-line px-3 pt-3 pb-3">
        <div className="grid grid-cols-4 gap-1.5">
          <Tile k="Chance" v={pct(c.p)} tone={c.p >= 0.4 ? "pos" : c.p < 0.15 ? "neg" : "mid"} />
          <Tile k="Fair" v={odds(c.fair)} />
          <Tile k={c.book ? "Best" : "Book"} v={c.book ? odds(c.book) : "-"} sub={c.book ? undefined : "not all priced"} tone={c.ev != null ? (c.ev > 0 ? "pos" : "neg") : undefined} />
          <Tile k="Avg grade" v={gradeOf(avgGrade)} sub={`${avgGrade}/100`} />
        </div>
        {/* The chance ladder: how likely the slip is still alive after each leg. */}
        <div className="mt-3">
          <div className="mb-1.5 text-[10px] text-ink-3">Chance still alive after each leg</div>
          <div className="space-y-1">
            {ladder.map((p, i) => (
              <div key={legs[i].id} className="flex items-center gap-2">
                <span className="w-4 shrink-0 text-right text-[10px] text-ink-3 tabular-nums">{i + 1}</span>
                <div className="relative h-3.5 flex-1 overflow-hidden rounded-[3px] bg-card-3">
                  <div className="h-full rounded-[3px] bg-gradient-to-r from-[#6d28d9] to-[#a78bfa]" style={{ width: `${Math.max(2, p * 100)}%` }} />
                </div>
                <span className="w-9 shrink-0 text-right text-[10px] text-ink-2 tabular-nums">{pct(p)}</span>
              </div>
            ))}
          </div>
        </div>
        {note && <p className="mt-2.5 text-[10px] leading-snug text-ink-3">{note}</p>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ history */

function History({ title, sub, rows, line, leg }: { title: string; sub: string; rows: HistRow[]; line: number | null; leg?: Leg }) {
  const chrono = rows.slice().sort((a, b) => a.date.localeCompare(b.date));
  const hits = rows.filter((r) => r.hit).length;
  const avg = rows.reduce((s, r) => s + r.value, 0) / Math.max(1, rows.length);
  const fmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "2-digit" });
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <div className="flex items-baseline justify-between gap-2 border-b border-line px-3 py-2">
        <span className="text-[11px] font-semibold tracking-wide text-ink uppercase">{title}</span>
        <span className="text-[10px] text-ink-3">{sub}</span>
      </div>
      <div className="grid grid-cols-3 gap-1.5 px-3 pt-3">
        <Tile k="Landed" v={`${hits}/${rows.length}`} tone={rateTone(hits, rows.length)} />
        <Tile k="Average" v={n1(avg)} tone={line == null ? undefined : (leg?.side === "under" ? avg < line : avg > line) ? "pos" : "neg"} />
        <Tile k="Line" v={line == null ? "-" : String(line)} />
      </div>
      {leg && <div className="px-3 pt-3"><MiniBars leg={leg} values={chrono.map((r) => r.value)} labels={chrono.map((r) => fmt.format(new Date(r.date)).replace(/ \d\d$/, ""))} line={line} height={80} /></div>}
      <ul className="mt-2 border-t border-line">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-xs last:border-b-0">
            <span className="w-20 shrink-0 text-ink-3 tabular-nums">{fmt.format(new Date(r.date))}</span>
            <span className="min-w-0 flex-1 truncate text-ink-2">{r.home === false ? "@ " : r.home ? "v " : ""}{r.opp}</span>
            <span className="w-10 text-right font-semibold text-ink tabular-nums">{n1(r.value)}</span>
            <span className={cn("w-2 shrink-0 text-right", r.hit ? "text-pos" : "text-neg")}>●</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function H2H({ title, sub, rows, wins, names }: { title: string; sub: string; rows: { date: string; a: string; b: string; sa: number; sb: number }[]; wins: [number, number, number]; names: [string, string] }) {
  const tot = wins[0] + wins[1] + wins[2] || 1;
  const fmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "2-digit" });
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <div className="flex items-baseline justify-between gap-2 border-b border-line px-3 py-2">
        <span className="text-[11px] font-semibold tracking-wide text-ink uppercase">{title}</span>
        <span className="text-[10px] text-ink-3">{sub}</span>
      </div>
      <div className="px-3 pt-3">
        <div className="flex h-3 overflow-hidden rounded-[3px]">
          <div className="bg-[#8b5cf6]" style={{ width: `${(wins[0] / tot) * 100}%` }} />
          <div className="bg-card-3" style={{ width: `${(wins[1] / tot) * 100}%` }} />
          <div className="bg-accent" style={{ width: `${(wins[2] / tot) * 100}%` }} />
        </div>
        <div className="mt-1 flex justify-between text-[11px] tabular-nums">
          <span className="text-[#b69cff]">{names[0]} {wins[0]}</span>
          {wins[1] > 0 && <span className="text-ink-3">Draws {wins[1]}</span>}
          <span className="text-accent">{wins[2]} {names[1]}</span>
        </div>
      </div>
      <ul className="mt-2 border-t border-line">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-xs last:border-b-0">
            <span className="w-20 shrink-0 text-ink-3 tabular-nums">{fmt.format(new Date(r.date))}</span>
            <span className="min-w-0 flex-1 truncate text-ink-2">{r.a}</span>
            <span className="font-semibold text-ink tabular-nums">{r.sa} - {r.sb}</span>
            <span className="min-w-0 flex-1 truncate text-right text-ink-2">{r.b}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Games({ rows, ask }: { rows: { sport: Leg["sport"]; label: string; start: number; n: number; comp?: string }[]; ask: (t: string) => void }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <ul>
        {rows.map((g, i) => (
          <li key={i} className="border-b border-line last:border-b-0">
            <button onClick={() => ask(`best bets ${g.label}`)} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-card-2">
              <span className="w-14 shrink-0 text-[10px] text-ink-3">{when(g.start)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] text-ink">{g.label}</span>
                <span className="block truncate text-[10px] text-ink-3">{sportName(g.sport)}{g.comp ? ` · ${g.comp}` : ""} · {g.n} bets</span>
              </span>
              <ArrowUpRight size={13} className="shrink-0 text-ink-3" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BlockView({ b, ask, onGo }: { b: Block; ask: (t: string) => void; onGo?: () => void }) {
  switch (b.t) {
    case "text": return <p className="text-[13px] leading-relaxed text-ink-2"><Rich text={b.text} /></p>;
    case "legs": return <LegList title={b.title} sub={b.sub} legs={b.legs} onGo={onGo} perfect={b.perfect} />;
    case "slip": return <Slip title={b.title} legs={b.legs} note={b.note} sgm={b.sgm} onGo={onGo} />;
    case "bet": return <BetCard leg={b.leg} note={b.note} onGo={onGo} />;
    case "history": return <History title={b.title} sub={b.sub} rows={b.rows} line={b.line} leg={b.leg} />;
    case "h2h": return <H2H {...b} />;
    case "games": return <Games rows={b.rows} ask={ask} />;
  }
}
