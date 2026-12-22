import { useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, Award, ChevronDown, BarChart3, CloudRain, Coins, Droplets, Flag, Lightbulb, MapPin, Ruler, ScatterChart, Sparkles, Star, Thermometer, Trophy, Users, Wind,
} from "lucide-react";
import { Empty, IconButton, Num, PANEL, Segmented, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { cn } from "@/lib/cn";
import {
  badges, caseFor, caseSummary, insightText, marketChances, runsIn, wpn, isDebut, lifetime, classMove, courseStats, placeChances, type Factor, flag, goingClass, money, pct, price, rate, running, settled, wxAt, wxIcon,
  type Meeting, type Race, type RacingWorld, type Rated,
} from "@/data/racing/data";
import { cleanName, offTime, raceNo, useRacing } from "./RacingHome";
import { BookmarkButton } from "@/features/common/BookmarkButton";
import { HitRateTable, RunHitChart, CaseMeter, ChanceRing, Cloth, CountryFlag, DebutTag, FactorList, DrawBias, FormBoxes, OffTimer, PersonChip, PlaceSpark, PriceFormChart, PrizeLadder, Silk } from "./parts";

const SEX: Record<string, string> = { g: "gelding", c: "colt", f: "filly", m: "mare", h: "horse", r: "rig" };

/** One race: the field lined up in the gates, a closer look at any runner, and the charts around the race. */
export function RacePage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: w, error } = useRacing();
  const tz = useTimeZone();
  if (error) return <Empty title="Couldn't load racing" body={error.message} />;
  if (!w) return <div className="space-y-3 p-4"><Skeleton className="h-32" /><Skeleton className="h-96" /></div>;
  const race = w.race.get(Number(id));
  if (!race) return <Empty title="Race not found" body="Cards cover the last week and the next two days." />;
  const m = w.meeting.get(race.meeting);
  return (
    <div className="mx-auto max-w-6xl space-y-3 px-3 pb-6">
      <div className="flex items-center gap-2 pt-2">
        <IconButton label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}><ArrowLeft size={18} /></IconButton>
        <span className="truncate text-xs text-ink-3">Racing · {m?.track.name}</span>
      </div>
      <Body w={w} race={race} m={m} tz={tz} />
    </div>
  );
}

function Body({ w, race, m, tz }: { w: RacingWorld; race: Race; m: Meeting | undefined; tz: string }) {
  const rows = useMemo(() => rate(w, race, m), [w, race, m]);
  const course = useMemo(() => (m ? courseStats(w, m.track.name) : null), [w, m]);
  const cases = useMemo(() => new Map(rows.map((x) => [x.r.id, caseFor(w, race, m, x, rows, course)])), [w, race, m, rows, course]);
  const done = settled(race);
  const [q, setQ] = useSearchParams();
  const tab = (q.get("tab") as RaceTab) ?? "overview";
  const go = (t: RaceTab) => { const n = new URLSearchParams(q); n.set("tab", t); setQ(n, { replace: true }); };
  return (
    <>
      <Hero w={w} race={race} m={m} tz={tz} rows={rows} />
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 sm:mx-0 sm:px-0">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => go(t.key)} aria-pressed={tab === t.key}
            className={cn("inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs whitespace-nowrap transition-colors sm:min-w-0 sm:flex-1 sm:text-sm",
              tab === t.key ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-ink-2 hover:border-line-2")}>
            <t.icon size={14} className="shrink-0" />{t.label}
          </button>
        ))}
      </div>
      {tab === "overview" && (
        <>
          {done && <Result rows={rows} />}
          {!done && <FavouriteCase rows={rows} cases={cases} />}
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
            <Chances rows={rows} />
            <div className="space-y-3">
              <Verdict race={race} />
              <QuickLinks race={race} m={m} rows={rows} go={go} />
            </div>
          </div>
        </>
      )}
      {tab === "field" && <Lineup w={w} race={race} rows={rows} cases={cases} />}
      {tab === "odds" && (
        <>
          <Places race={race} rows={rows} />
          <Module icon={<ScatterChart size={14} />} tone="bg-[#8b5cf6]/15 text-[#9d7bff]" title="Price against form" note="Each dot is a runner by number. Top left: better form than the price suggests.">
            <div className="px-3 py-3"><PriceFormChart rows={rows} /></div>
          </Module>
        </>
      )}
      {tab === "form" && (
        <div className="space-y-3">
          <Module icon={<Trophy size={14} />} tone="bg-accent-soft text-accent" title="Hit rates" note="How often each runner wins, places, and finishes top 4 or top 8.">
            <HitRateTable rows={rows} w={w} />
          </Module>
          <Connections w={w} rows={rows} />
        </div>
      )}
      {tab === "course" && (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
          <Course w={w} m={m} />
          <Conditions race={race} m={m} />
          {(race.prizes?.length || race.prize) && (
            <Module icon={<Coins size={14} />} tone="bg-yellow-soft text-yellow" title="Prize money" note={`${money(race.prize)} to the winner.`}>
              <div className="px-4 py-3"><PrizeLadder prizes={race.prizes?.length ? race.prizes : [race.prize!]} /></div>
            </Module>
          )}
        </div>
      )}
    </>
  );
}

type RaceTab = "overview" | "field" | "odds" | "form" | "course";
const TABS: { key: RaceTab; label: string; icon: typeof Flag }[] = [
  { key: "overview", label: "Overview", icon: Star },
  { key: "field", label: "Field", icon: Flag },
  { key: "odds", label: "Chances", icon: Award },
  { key: "form", label: "Form", icon: BarChart3 },
  { key: "course", label: "Course", icon: MapPin },
];

/** Tiles pointing to the other tabs, each with one headline number. */
function QuickLinks({ race, m, rows, go }: { race: Race; m: Meeting | undefined; rows: Rated[]; go: (t: RaceTab) => void }) {
  const field = rows.filter((x) => running(x.r));
  const fav = [...field].sort((a, b) => a.rank - b.rank)[0];
  const top3 = fav?.p != null ? placeChances(field.filter((x) => x.p != null).sort((a, b) => a.rank - b.rank).map((x) => x.p!))[0] : null;
  const bestForm = [...field].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1))[0];
  const wx = wxAt(m, race.t);
  const tiles: { t: RaceTab; icon: React.ReactNode; tone: string; k: string; v: string; sub: string }[] = [
    { t: "field", icon: <Flag size={14} />, tone: "bg-accent-soft text-accent", k: "The field", v: `${field.length} runners`, sub: "Gate cards and every runner's case" },
    { t: "odds", icon: <Award size={14} />, tone: "bg-yellow-soft text-yellow", k: "Place chances", v: top3 && fav ? `${pct(top3[0] + top3[1] + top3[2])}` : "-", sub: fav ? `${fav.r.name} to finish top 3` : "" },
    { t: "form", icon: <BarChart3 size={14} />, tone: "bg-pos-soft text-pos", k: "Best form", v: bestForm?.r.name ?? "-", sub: "Form guide and connections" },
    { t: "course", icon: <MapPin size={14} />, tone: "bg-[#38bdf8]/15 text-[#38bdf8]", k: "Course and weather", v: wx ? `${wxIcon(wx[5])} ${wx[1]}° · ${m?.going || ""}` : m?.going || "-", sub: "Draw bias, conditions, prize money" },
  ];
  return (
    <div className="grid grid-cols-2 gap-2">
      {tiles.map((x) => (
        <button key={x.t} onClick={() => { go(x.t); window.scrollTo({ top: 0 }); }} className={cn(PANEL, "min-w-0 px-3 py-2.5 text-left hover:border-line-2")}>
          <span className={cn("flex h-7 w-7 items-center justify-center rounded-lg", x.tone)}>{x.icon}</span>
          <span className="mt-2 block text-[10px] text-ink-3 uppercase">{x.k}</span>
          <span className="block truncate text-sm text-ink">{x.v}</span>
          <span className="block truncate text-[10px] text-ink-3">{x.sub}</span>
        </button>
      ))}
    </div>
  );
}

/** Each runner's jockey and trainer with their last 30 days. */
function Connections({ w, rows }: { w: RacingWorld; rows: Rated[] }) {
  const field = rows.filter((x) => running(x.r)).sort((a, b) => (a.r.no ?? 99) - (b.r.no ?? 99));
  const rate30 = (p?: { d30: [number, number, number] }) => (p && p.d30[0] ? p.d30[1] / p.d30[0] : null);
  const cell = (p: (typeof w.jockeys)[string] | undefined, name: string) => {
    const sr = rate30(p);
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 flex-1"><span className="flex items-center gap-1 truncate text-ink"><CountryFlag cc={p?.cc} label="Mostly in" /> {name || "-"}</span>
          <span className="mt-1 block h-1 overflow-hidden rounded-full bg-card-3"><span className={cn("block h-full rounded-full", sr == null ? "" : sr >= 0.18 ? "bg-pos" : sr >= 0.08 ? "bg-ink-3" : "bg-neg")} style={{ width: `${Math.min(100, (sr ?? 0) * 300)}%` }} /></span></span>
        <span className="w-12 text-right text-[10px] text-ink-3">{p?.d30[0] ? <Num className="text-ink-2">{`${p.d30[1]}/${p.d30[0]}`}</Num> : "-"}</span>
      </span>
    );
  };
  return (
    <Module icon={<Users size={14} />} tone="bg-[#8b5cf6]/15 text-[#9d7bff]" title="Connections" note="Jockey and trainer wins from rides in the last 30 days. Green bar: 18% or better.">
      <ul className="divide-y divide-line">
        {field.map((x) => (
          <li key={x.r.id} className="px-4 py-2.5 text-xs">
            <div className="mb-1.5 flex items-center gap-2"><Cloth n={x.r.no} size={20} /><span className="truncate text-ink-2">{x.r.name}</span></div>
            <div className="grid grid-cols-2 gap-4 pl-7">
              <div><div className="text-[9px] text-ink-3 uppercase">Jockey</div>{cell(x.r.jockey != null ? w.jockeys[x.r.jockey] : undefined, x.r.jn)}</div>
              <div><div className="text-[9px] text-ink-3 uppercase">Trainer</div>{cell(x.r.trainer != null ? w.trainers[x.r.trainer] : undefined, x.r.tn)}</div>
            </div>
          </li>
        ))}
      </ul>
    </Module>
  );
}

function Module({ icon, tone, title, note, children, right }: { icon: React.ReactNode; tone: string; title: string; note?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className={cn(PANEL, "overflow-hidden")}>
      <header className="flex items-center gap-2.5 border-b border-line px-4 py-2.5">
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", tone)}>{icon}</span>
        <span className="min-w-0 flex-1"><h2 className="text-sm text-ink">{title}</h2>{note && <p className="text-[10px] leading-snug text-ink-3">{note}</p>}</span>
        {right}
      </header>
      {children}
    </section>
  );
}

function Hero({ w, race, m, tz, rows }: { w: RacingWorld; race: Race; m: Meeting | undefined; tz: string; rows: Rated[] }) {
  const wx = wxAt(m, race.t);
  const done = settled(race);
  const field = rows.filter((x) => running(x.r)).length;
  const tiles: { icon: React.ReactNode; k: string; v: string; tone: string; cls?: string }[] = [
    { icon: <Ruler size={13} />, k: "Distance", v: race.dist, tone: "text-accent" },
    { icon: <Award size={13} />, k: "Class", v: race.cls ? `Class ${race.cls}` : race.hcap ? "Handicap" : "Open", tone: "text-[#9d7bff]" },
    { icon: <Users size={13} />, k: "Runners", v: `${field}${race.runners.length > field ? ` (${race.runners.length - field} out)` : ""}`, tone: "text-pos" },
    { icon: <Droplets size={13} />, k: "Going", v: m?.going || "Not given", tone: "text-warn", cls: m?.going ? goingClass(m.going) : undefined },
    { icon: <Coins size={13} />, k: "Winner gets", v: money(race.prize) || "-", tone: "text-yellow" },
    { icon: <Thermometer size={13} />, k: "Weather", v: wx ? `${wxIcon(wx[5])} ${wx[1]}° ${wx[3] ?? 0}%` : "-", tone: "text-[#38bdf8]" },
  ];
  return (
    <section className={cn(PANEL, "overflow-hidden")}>
      <div className="flex items-start gap-3 px-4 pt-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-card-2 text-3xl">{flag(m?.track.cc ?? "")}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
            <span className="rounded-[4px] bg-ink px-1.5 py-px text-[10px] text-card">R{raceNo(w, race)}</span>
            <span className="text-ink-2">{m?.track.name}</span>
            <Num>{offTime(race.t, tz)}</Num>
            {done ? <span className="text-pos">Result in</span> : <OffTimer t={race.t} />}
          </div>
          <h1 className="mt-1 text-lg leading-snug text-ink">{cleanName(race.name)}</h1>
          <div className="mt-1 text-[11px] text-ink-3">{[race.surface, race.age, race.hcap && "Handicap", race.type].filter(Boolean).join(" · ")}</div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-px border-t border-line bg-line lg:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.k} className="min-w-0 bg-card px-2.5 py-2 sm:px-3.5 sm:py-2.5">
            <div className={cn("flex items-center gap-1 text-[9px] uppercase sm:text-[10px]", t.tone)}>{t.icon}<span className="truncate text-ink-3">{t.k}</span></div>
            <div className={cn("mt-1 truncate text-xs text-ink sm:text-sm", t.cls && `inline-block max-w-full rounded px-1.5 ${t.cls}`)}>{t.v}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

type Order = "number" | "draw" | "chance";
/** The field as big gate cards, side by side. Tap one for its form, connections and past runs. */
function Lineup({ w, race, rows, cases }: { w: RacingWorld; race: Race; rows: Rated[]; cases: Map<number, Factor[]> }) {
  const hasDraw = race.runners.some((r) => r.draw);
  const [order, setOrder] = useState<Order>(hasDraw ? "draw" : "number");
  const [sp, setSp] = useSearchParams();
  const list = [...rows].sort((a, b) =>
    Number(running(b.r)) - Number(running(a.r)) ||
    (order === "draw" ? (a.r.draw ?? 99) - (b.r.draw ?? 99) : order === "chance" ? (b.p ?? -1) - (a.p ?? -1) : (a.r.no ?? 99) - (b.r.no ?? 99)));
  const selId = Number(sp.get("runner")) || list[0]?.r.id;
  const sel = rows.find((x) => x.r.id === selId) ?? list[0];
  const pick = (id: number) => { const n = new URLSearchParams(sp); n.set("runner", String(id)); setSp(n, { replace: true }); };
  const maxP = Math.max(...rows.map((x) => x.p ?? 0));
  return (
    <section className={cn(PANEL, "overflow-hidden")}>
      <header className="flex flex-wrap items-center gap-2.5 border-b border-line px-4 py-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent"><Flag size={14} /></span>
        <span className="min-w-0 flex-1"><h2 className="text-sm text-ink">The field</h2><p className="text-[10px] text-ink-3">Tap a runner for its form, connections and past runs.</p></span>
        <Segmented size="sm" value={order} onChange={setOrder} options={[...(hasDraw ? [{ value: "draw" as const, label: "Gate" }] : []), { value: "number", label: "Number" }, { value: "chance", label: "Chance" }]} />
      </header>
      <div className="no-scrollbar flex snap-x gap-2.5 overflow-x-auto px-4 py-3.5 lg:hidden">
        {list.map((x) => <GateCard key={x.r.id} w={w} race={race} x={x} f={cases.get(x.r.id) ?? []} top={x.p != null && x.p === maxP} active={x.r.id === sel?.r.id} onClick={() => pick(x.r.id)} />)}
      </div>
      <div className="lg:grid lg:grid-cols-[320px_minmax(0,1fr)]">
        <ul className="hidden border-r border-line lg:block">
          {list.map((x) => <RunnerRow key={x.r.id} w={w} x={x} f={cases.get(x.r.id) ?? []} top={x.p != null && x.p === maxP} active={x.r.id === sel?.r.id} onClick={() => pick(x.r.id)} />)}
        </ul>
        <div className="min-w-0">{sel && <RunnerDetail w={w} race={race} x={sel} f={cases.get(sel.r.id) ?? []} />}</div>
      </div>
    </section>
  );
}

/** A runner as a compact row in the side list (wide screens). */
function RunnerRow({ w, x, f, top, active, onClick }: { w: RacingWorld; x: Rated; f: Factor[]; top: boolean; active: boolean; onClick: () => void }) {
  const { r } = x;
  const out = !running(r);
  const runs = r.horse != null ? w.horses[r.horse]?.runs ?? [] : [];
  const last5 = runsIn(runs, "l5");
  return (
    <li className="border-b border-line last:border-b-0">
      <button onClick={onClick} className={cn("flex w-full items-center gap-2.5 border-l-[3px] px-3 py-2 text-left transition-colors", active ? "border-l-accent bg-accent-soft" : "border-l-transparent hover:bg-card-2", out && "opacity-45")}>
        <Cloth n={r.no} size={26} />
        <Silk r={r} size={26} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1">
            <span className={cn("truncate text-[13px]", out ? "text-ink-3 line-through" : "text-ink")}>{r.name}</span>
            {top && <Star size={10} className="shrink-0 fill-yellow text-yellow" />}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5">
            <span className="flex gap-[2px]">{last5.map((y, i) => { const l = wpn(y); return <span key={i} className={cn("inline-flex h-3.5 w-3.5 items-center justify-center rounded-[2px] text-[8px] font-semibold", l === "W" ? "bg-accent text-accent-ink" : l === "P" ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg")}>{l}</span>; })}</span>
            <span className="truncate text-[10px] text-ink-3">{r.draw ? `Gate ${r.draw} · ` : ""}{r.jn}</span>
          </span>
        </span>
        <span className="shrink-0 text-right">
          <Num className="block text-xs text-ink">{out ? "Out" : price(r)?.toFixed(2) ?? "-"}</Num>
          <span className="flex items-center justify-end gap-1.5 text-[10px]"><span className="text-ink-3">{x.p != null ? pct(x.p) : ""}</span><CaseMeter items={f} compact /></span>
        </span>
      </button>
    </li>
  );
}

function GateCard({ w, race, x, f, top, active, onClick }: { w: RacingWorld; race: Race; x: Rated; f: Factor[]; top: boolean; active: boolean; onClick: () => void }) {
  const { r, form } = x;
  const out = !running(r);
  const horse = r.horse != null ? w.horses[r.horse] : undefined;
  const jock = r.jockey != null ? w.jockeys[r.jockey] : undefined;
  const cm = classMove(horse, race);
  const tags = [
    ...(r.extra?.insights ?? []).map((i) => ({ t: insightText(i.type).split(":")[0].replace(/ since its last run| a change.*/, ""), c: i.type === "HOT_TRAINER" ? "bg-pos-soft text-pos" : "bg-[#8b5cf6]/15 text-[#9d7bff]" })),
    form.going[0] > 0 && { t: "Won on going", c: "bg-pos-soft text-pos" },
    cm > 0 && { t: "Down in class", c: "bg-accent-soft text-accent" },
    cm < 0 && { t: "Up in class", c: "bg-warn-soft text-warn" },
    form.daysOff != null && form.daysOff > 90 && { t: `${form.daysOff} days off`, c: "bg-warn-soft text-warn" },
    x.value && { t: "Form beats price", c: "bg-yellow-soft text-yellow" },
  ].filter(Boolean) as { t: string; c: string }[];
  const p = price(r);
  return (
    <button onClick={onClick} className={cn(
      "relative flex w-[188px] shrink-0 snap-start flex-col overflow-hidden rounded-xl border bg-card-2/40 text-left transition-colors lg:w-auto",
      active ? "border-accent ring-1 ring-accent" : "border-line hover:border-line-2", out && "opacity-45",
    )}>
      <span className="h-1.5 w-full" style={{ background: `linear-gradient(90deg, ${["var(--accent)"]}, transparent)`, opacity: top ? 1 : 0 }} />
      <span className="flex items-center gap-2 px-3 pt-2">
        <Cloth n={r.no} size={34} />
        <Silk r={r} size={36} />
        <span className="ml-auto"><ChanceRing p={out ? null : x.p} size={44} color={top ? "var(--accent)" : "var(--ink-3)"} /></span>
      </span>
      <span className="mt-2 flex items-center gap-1 px-3">
        <span className={cn("line-clamp-1 text-sm", out ? "text-ink-3 line-through" : "text-ink")}>{r.name}</span>
        {r.fav && <Star size={11} className="shrink-0 fill-yellow text-yellow" />}
      </span>
      <span className="flex items-center gap-1.5 px-3 text-[10px] text-ink-3">
        <CountryFlag cc={horse?.cc} label="Races mostly in" />
        {[r.age && `${r.age}yo`, horse?.sex && SEX[horse.sex], r.wt].filter(Boolean).join(" · ")}
        {r.draw ? <span className="ml-auto rounded bg-card-3 px-1 text-ink-2">Gate {r.draw}</span> : null}
      </span>
      <span className="mt-2 space-y-0.5 px-3 text-[10px]">
        <span className="flex items-center gap-1 text-ink-2"><span className="w-3 text-ink-3">J</span><CountryFlag cc={jock?.cc} label="Rides mostly in" /><span className="truncate">{r.jn || "-"}</span><PersonChip p={jock} label="Jockey" /></span>
        <span className="flex items-center gap-1 text-ink-2"><span className="w-3 text-ink-3">T</span><span className="truncate">{r.tn || "-"}</span><PersonChip p={r.trainer != null ? w.trainers[r.trainer] : null} label="Trainer" /></span>
      </span>
      <span className="mt-2 flex items-center gap-1.5 px-3">
        <FormBoxes form={form} size={16} debut={isDebut(r, form)} />
        {badges(r).map((b) => <span key={b.k} title={b.label} className={cn("rounded-[3px] px-1 text-[9px] font-semibold", b.k === "BF" ? "bg-warn-soft text-warn" : "bg-pos-soft text-pos")}>{b.k}</span>)}
      </span>
      {lifetime(r) && <span className="mt-1 px-3 text-[10px] text-ink-3">Career <Num className="text-ink-2">{`${lifetime(r)![1]}/${lifetime(r)![0]}`}</Num> wins · <Num className="text-ink-2">{String(lifetime(r)![2])}</Num> placed</span>}
      <span className="mt-2 flex min-h-[18px] flex-wrap gap-1 px-3">
        {tags.slice(0, 3).map((t) => <span key={t.t} className={cn("rounded-[3px] px-1 text-[9px]", t.c)}>{t.t}</span>)}
        {Array.isArray(r.gear) && r.gear.map((g) => <span key={g.symbol} className="rounded-[3px] bg-card-3 px-1 text-[9px] text-ink-2">{g.name}</span>)}
      </span>
      <span className="mt-auto flex items-center justify-between gap-2 border-t border-line px-3 py-2">
        {out ? <span className="text-[10px] text-neg">{r.status === "NONRUNNER" ? "Non-runner" : "Withdrawn"}</span> : (
          <>
            <span className="flex min-w-0 flex-col"><CaseMeter items={f} compact /><span className="truncate text-[9px] text-ink-3">{r.best?.by ?? r.frac ?? ""}</span></span>
            <Num className="rounded-md bg-card px-2 py-1 text-sm text-ink">{p?.toFixed(2) ?? "-"}</Num>
          </>
        )}
      </span>
    </button>
  );
}

/** A closer look at one runner: form line, record over today's conditions, connections and every past run. */
function RunnerDetail({ w, race, x, f }: { w: RacingWorld; race: Race; x: Rated; f: Factor[] }) {
  const { r, form } = x;
  const horse = r.horse != null ? w.horses[r.horse] : undefined;
  const jock = r.jockey != null ? w.jockeys[r.jockey] : undefined;
  const trn = r.trainer != null ? w.trainers[r.trainer] : undefined;
  const mt = w.meeting.get(race.meeting);
  const track = mt?.track.name;
  const life = lifetime(r);
  const stats: [string, string, string][] = [
    ["Runs", String(life?.[0] ?? form.runs), "text-ink"], ["Wins", String(life?.[1] ?? form.wins), "text-accent"], ["Placed", String(life?.[2] ?? form.places), "text-pos"],
    ["Course", `${form.course[0]}/${form.course[1]}`, form.course[0] ? "text-pos" : "text-ink"], ["Trip", `${form.distance[0]}/${form.distance[1]}`, form.distance[0] ? "text-pos" : "text-ink"], ["Going", `${form.going[0]}/${form.going[1]}`, form.going[0] ? "text-pos" : "text-ink"],
  ];
  return (
    <div className="border-t border-line bg-card-2/30 px-4 py-4">
      <div className="flex items-center gap-3">
        <Cloth n={r.no} size={40} />
        <Silk r={r} size={44} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-base text-ink">{r.name}</div>
          <div className="truncate text-[11px] text-ink-3">{[r.age && `${r.age}yo`, horse?.sex && SEX[horse.sex], r.wt, r.kg && `${r.kg}kg`, r.owner && `Owner ${r.owner}`].filter(Boolean).join(" · ")}</div>
        </div>
        <div className="text-right">
          <Num className="block text-xl text-ink">{price(r)?.toFixed(2) ?? "-"}</Num>
          <span className="text-[10px] text-ink-3">{x.p != null ? `${pct(x.p)} chance` : ""}{x.rating != null ? ` · form ${x.rating}` : ""}</span>
        </div>
      </div>
      {running(r) && <RunnerBookmarks race={race} r={r} track={track} />}
      <div className="mt-3">
        <div className="rounded-lg bg-card p-3 sm:p-4">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] text-ink-2"><BarChart3 size={12} className="text-accent" /> Results by run</div>
          {horse?.runs.length ? <RunHitChart key={r.id} runs={horse.runs} ctx={{ track, cc: mt?.track.cc, f: race.f, going: mt?.going, surface: race.surface, cls: race.cls }} /> : <div className="flex flex-col items-center gap-2 py-6 text-center text-xs text-ink-3">{isDebut(r, form) ? <><DebutTag /><span>Making its debut: no previous runs.</span></> : "Earlier runs aren't in the feed. See the racecard comment above."}</div>}
        </div>
      </div>
      <Reasons note={r.note} f={f} />
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6 lg:grid-cols-3">
            {stats.map(([k, v, c]) => <div key={k} className="rounded-lg bg-card px-2 py-1.5 text-center"><div className="text-[9px] text-ink-3 uppercase">{k}</div><Num className={cn("text-sm", c)}>{v}</Num></div>)}
          </div>
        <div className="space-y-2">
          {[["Jockey", r.jn, jock], ["Trainer", r.tn, trn]].map(([k, n, p]) => {
            const pp = p as typeof jock;
            const d = pp?.d30;
            return (
              <div key={k as string} className="flex items-center gap-2.5 rounded-lg bg-card px-3 py-2">
                <span className="w-12 text-[10px] text-ink-3 uppercase">{k as string}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-ink"><CountryFlag cc={pp?.cc} label="Mostly in" /> {(n as string) || "-"}</span>
                {pp?.spark && <PlaceSpark places={pp.spark.slice(-15)} height={16} />}
                <span className="w-16 text-right text-[10px] text-ink-3">{d && d[0] ? <><Num className="text-ink">{`${d[1]}/${d[0]}`}</Num> 30d</> : "No rides"}</span>
              </div>
            );
          })}
        </div>
      </div>
      {horse?.runs.length ? (
        <div className="mt-3 overflow-x-auto rounded-lg bg-card">
          <table className="w-full min-w-[460px] text-[11px]">
            <thead><tr className="text-left text-[9px] text-ink-3 uppercase"><th className="px-3 py-1.5 font-normal">Date</th><th className="font-normal">Course</th><th className="font-normal">Trip</th><th className="font-normal">Going</th><th className="font-normal">Class</th><th className="text-right font-normal">Place</th><th className="pr-3 text-right font-normal">Price</th></tr></thead>
            <tbody>
              {horse.runs.slice(0, 10).map((run, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="px-3 py-1.5 text-ink-3"><Num>{run[0].slice(5).split("-").reverse().join("/")}</Num></td>
                  <td className={cn("max-w-28 truncate", run[1] === track ? "text-pos" : "text-ink-2")}>{run[10] ? flag(run[10]) : ""} {run[1]}</td>
                  <td className="text-ink-2">{run[2] ? `${run[2]}f` : "-"}</td>
                  <td><span className={cn("rounded px-1", goingClass(run[3]))}>{run[3] || "-"}</span></td>
                  <td className="text-ink-3">{run[8] || "-"}</td>
                  <td className="text-right"><Num className={run[5] === 1 ? "text-accent" : run[5] != null && run[5] <= 3 ? "text-pos" : "text-ink-2"}>{run[5] != null ? `${run[5]}${run[6] ? `/${run[6]}` : ""}` : (run[9] ?? "-")}</Num></td>
                  <td className="pr-3 text-right text-ink-3"><Num>{run[7]?.toFixed(1) ?? "-"}</Num></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {r.ew && <p className="mt-2 text-[10px] text-ink-3">Each way: {r.ew[0]} places at {r.ew[1]} the odds{r.nBooks ? ` · ${r.nBooks} bookmakers pricing` : ""}.</p>}
    </div>
  );
}

/** Bar chart of each runner's chance from the prices, with the form rating under it. */
function Chances({ rows }: { rows: Rated[] }) {
  const field = rows.filter((x) => running(x.r)).sort((a, b) => (b.p ?? -1) - (a.p ?? -1));
  const max = Math.max(0.05, ...field.map((x) => x.p ?? 0));
  return (
    <Module icon={<Trophy size={14} />} tone="bg-accent-soft text-accent" title="Who's most likely to win" note="Lime: chance from the best prices, margin removed. Purple: form rating.">
      <ul className="space-y-2 px-4 py-3">
        {field.map((x, i) => (
          <li key={x.r.id} className="grid grid-cols-[24px_minmax(0,1fr)_44px] items-center gap-x-2">
            <Cloth n={x.r.no} size={22} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs"><span className="truncate text-ink">{x.r.name}</span>{x.value && <Sparkles size={10} className="shrink-0 text-yellow" />}</div>
              <span className="mt-1 block h-2 overflow-hidden rounded-full bg-card-3"><span className={cn("block h-full rounded-full", i === 0 ? "bg-accent" : "bg-accent/55")} style={{ width: `${((x.p ?? 0) / max) * 100}%` }} /></span>
              <span className="mt-0.5 block h-1 overflow-hidden rounded-full bg-card-3"><span className="block h-full rounded-full bg-[#9d7bff]" style={{ width: `${x.rating ?? 0}%` }} /></span>
            </div>
            <span className="text-right">
              <Num className="block text-xs text-ink">{x.p != null ? pct(x.p) : "-"}</Num>
              <Num className="block text-[9px] text-[#9d7bff]">{x.rating != null ? String(x.rating) : "new"}</Num>
            </span>
          </li>
        ))}
      </ul>
    </Module>
  );
}

/** The course: draw bias from past runs there and how favourites have done this week. */
function Course({ w, m }: { w: RacingWorld; m: Meeting | undefined }) {
  const s = useMemo(() => (m ? courseStats(w, m.track.name) : null), [w, m]);
  if (!m || !s) return null;
  const drawRuns = s.byDraw.reduce((a, d) => a + d.runs, 0);
  return (
    <Module icon={<MapPin size={14} />} tone="bg-pos-soft text-pos" title={`${m.track.name} profile`} note={`${flag(m.track.cc)} ${m.track.country}. From ${s.runs} past runs here in the data and this week's results.`}>
      <div className="grid grid-cols-1 gap-4 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_150px]">
        <div>
          <div className="mb-1 text-[11px] text-ink-2">Win rate by draw</div>
          {drawRuns >= 15 ? <DrawBias s={s} /> : <p className="py-6 text-xs text-ink-3">Not enough drawn runs here to call a bias.</p>}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-1">
          <div className="rounded-lg bg-card-2 px-3 py-2"><div className="text-[9px] text-ink-3 uppercase">Favourites won</div><Num className="text-lg text-accent">{s.favRaces ? pct(s.favWins / s.favRaces) : "-"}</Num><div className="text-[9px] text-ink-3">{s.favRaces ? `${s.favWins} of ${s.favRaces} this week` : "No results this week"}</div></div>
          <div className="rounded-lg bg-card-2 px-3 py-2"><div className="text-[9px] text-ink-3 uppercase">Avg winner price</div><Num className="text-lg text-yellow">{s.avgWinPrice?.toFixed(2) ?? "-"}</Num></div>
        </div>
      </div>
    </Module>
  );
}

/** Going, weather at the off and rain over the last two days. */
function Conditions({ race, m }: { race: Race; m: Meeting | undefined }) {
  const wx = wxAt(m, race.t);
  const rain = m?.wx?.rain48 ?? null;
  const hours = (m?.wx?.hours ?? []).filter((h) => Math.abs(h[0] - race.t) <= 4 * 3600);
  const maxRain = Math.max(0.5, ...hours.map((h) => h[2]));
  return (
    <Module icon={<CloudRain size={14} />} tone="bg-[#38bdf8]/15 text-[#38bdf8]" title="Conditions" note="Weather from Open-Meteo, around the off.">
      <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
        <Tile k="Going" v={m?.going || "-"} cls={m?.going ? goingClass(m.going) : ""} />
        <Tile k="At the off" v={wx ? `${wxIcon(wx[5])} ${wx[1]}°C` : "-"} />
        <Tile k="Rain chance" v={wx?.[3] != null ? `${wx[3]}%` : "-"} />
        <Tile k="Wind" v={wx ? `${wx[4]} km/h` : "-"} icon={<Wind size={10} />} />
      </div>
      {hours.length > 0 && (
        <div className="flex items-end gap-1 px-4 pt-3 pb-2">
          {hours.map((h) => (
            <div key={h[0]} className={cn("flex flex-1 flex-col items-center gap-0.5", Math.abs(h[0] - race.t) < 1800 && "rounded-md bg-accent-soft")}>
              <span className="text-xs">{wxIcon(h[5])}</span>
              <span className="w-2.5 rounded-t-sm bg-[#38bdf8]" style={{ height: `${Math.max(2, (h[2] / maxRain) * 28)}px` }} />
              <Num className="text-[9px] text-ink-3">{`${h[1]}°`}</Num>
            </div>
          ))}
        </div>
      )}
      {rain != null && <p className={cn("border-t border-line px-4 py-2 text-[11px]", rain >= 10 ? "text-accent" : "text-ink-3")}>{rain >= 10 ? `${rain}mm of rain in the last two days: the ground may ride softer than the official going.` : `${rain}mm of rain in the last two days.`}</p>}
    </Module>
  );
}
function Tile({ k, v, cls, icon }: { k: string; v: string; cls?: string; icon?: React.ReactNode }) {
  return (
    <div className="bg-card px-3.5 py-2.5">
      <div className="flex items-center gap-1 text-[10px] text-ink-3 uppercase">{icon}{k}</div>
      <div className={cn("mt-0.5 inline-block text-sm text-ink", cls && `rounded px-1.5 ${cls}`)}>{v}</div>
    </div>
  );
}

/** The tipster's three, the betting forecast and last year's winner. */
function Verdict({ race }: { race: Race }) {
  if (!race.tips.length && !race.forecast && !race.lastYear) return null;
  return (
    <Module icon={<Lightbulb size={14} />} tone="bg-yellow-soft text-yellow" title="Verdict and history" note="As published on the racecard.">
      <div className="space-y-2.5 px-4 py-3 text-xs">
        {race.tips.length > 0 && (
          <ol className="flex flex-wrap gap-1.5">
            {race.tips.map((t, i) => <li key={t} className={cn("rounded-md px-2 py-1", i === 0 ? "bg-accent-soft text-accent" : "bg-card-2 text-ink-2")}><Num>{`${i + 1}`}</Num> {t.replace(/\s*\(\w+\)$/, "")}</li>)}
          </ol>
        )}
        {race.verdict && <p className="leading-snug text-ink-2">{race.verdict}</p>}
        {race.forecast && <p className="text-ink-3">Betting forecast: <span className="text-ink-2">{race.forecast}</span></p>}
        {race.lastYear && (
          <div className="flex items-center gap-3 rounded-lg bg-card-2 px-3 py-2">
            <Trophy size={16} className="shrink-0 text-yellow" />
            <span className="min-w-0 flex-1"><span className="block text-[10px] text-ink-3 uppercase">Last year's winner</span><span className="block truncate text-ink">{race.lastYear.horse}</span><span className="block truncate text-[10px] text-ink-3">{race.lastYear.jockey} for {race.lastYear.trainer}</span></span>
            <Num className="shrink-0 text-sm text-ink">{race.lastYear.odds}</Num>
          </div>
        )}
      </div>
    </Module>
  );
}

function Result({ rows }: { rows: Rated[] }) {
  const placed = rows.filter((x) => x.r.pos != null).sort((a, b) => a.r.pos! - b.r.pos!);
  const tone = ["bg-accent text-accent-ink", "bg-pos-soft text-pos", "bg-yellow-soft text-yellow"];
  return (
    <Module icon={<Trophy size={14} />} tone="bg-accent-soft text-accent" title="Result">
      <div className="grid grid-cols-3 gap-2 px-4 py-3">
        {placed.slice(0, 3).map((x, i) => (
          <div key={x.r.id} className={cn("flex flex-col items-center gap-1 rounded-lg bg-card-2 px-2 py-3", i === 0 && "ring-1 ring-accent")}>
            <span className={cn("inline-flex h-7 w-7 items-center justify-center rounded-full text-sm", tone[i])}>{x.r.pos}</span>
            <span className="flex items-center gap-1"><Cloth n={x.r.no} size={20} /><Silk r={x.r} size={24} /></span>
            <span className="w-full truncate text-center text-xs text-ink">{x.r.name}</span>
            <Num className="text-[11px] text-ink-3">{(x.r.sp ?? x.r.odds)?.toFixed(2) ?? "-"}</Num>
          </div>
        ))}
      </div>
      {placed.length > 3 && <p className="px-4 pb-3 text-[11px] text-ink-3">Then {placed.slice(3, 8).map((x) => `${x.r.pos}. ${x.r.name}`).join(", ")}</p>}
    </Module>
  );
}

const heat = (p: number) => (p >= 0.5 ? "bg-accent text-accent-ink" : p >= 0.3 ? "bg-accent/45 text-ink" : p >= 0.15 ? "bg-accent/20 text-ink" : p >= 0.05 ? "bg-card-3 text-ink-2" : "text-ink-3");
/** Every runner's chance of finishing in each of the first four places, and in the top three and four. */
function Places({ race, rows }: { race: Race; rows: Rated[] }) {
  const field = rows.filter((x) => running(x.r) && x.p != null).sort((a, b) => b.p! - a.p!);
  const pl = useMemo(() => placeChances(field.map((x) => x.p!)), [field]);
  if (field.length < 2 || settled(race)) return null;
  const ew = field.find((x) => x.r.ew)?.r.ew?.[0] ?? null;
  const cols = ["Win", "2nd", "3rd", "4th", "Top 2", "Top 3", "Top 4"];
  return (
    <Module icon={<Award size={14} />} tone="bg-yellow-soft text-yellow" title="Finishing chances" note={`Chance of each place, worked out from the win chances.${ew ? ` Each way pays ${ew} places here.` : ""}`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-xs">
          <thead>
            <tr className="border-b border-line text-[10px] text-ink-3 uppercase">
              <th className="py-2 pl-4 text-left font-normal">Runner</th>
              {cols.map((c, i) => <th key={c} className={cn("px-1 text-center font-normal", i === 4 && "border-l border-line", ew != null && c === `Top ${ew}` && "text-yellow")}>{c}</th>)}
              <th className="pr-4 text-right font-normal">Price</th>
            </tr>
          </thead>
          <tbody>
            {field.map((x, i) => {
              const [a, b, c, d] = pl[i];
              const vals = [a, b, c, d, a + b, a + b + c, a + b + c + d];
              return (
                <tr key={x.r.id} className="border-b border-line last:border-b-0">
                  <td className="py-1.5 pl-4"><span className="flex items-center gap-2"><Cloth n={x.r.no} size={20} /><span className="max-w-36 truncate text-ink">{x.r.name}</span></span></td>
                  {vals.map((v, j) => (
                    <td key={j} className={cn("px-1 py-1 text-center", j === 4 && "border-l border-line")}>
                      <span className={cn("inline-block w-11 rounded-md py-1 tabular-nums", heat(v), ew != null && cols[j] === `Top ${ew}` && "ring-1 ring-yellow/60")}>{v < 0.005 ? "<1%" : pct(v)}</span>
                    </td>
                  ))}
                  <td className="pr-4 text-right"><Num className="text-ink-2">{price(x.r)?.toFixed(2) ?? "-"}</Num></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Module>
  );
}

/** Why the market's favourite is favourite, and the two it has to beat. */
function FavouriteCase({ rows, cases }: { rows: Rated[]; cases: Map<number, Factor[]> }) {
  const field = rows.filter((x) => running(x.r) && x.p != null).sort((a, b) => a.rank - b.rank);
  const fav = field[0];
  if (!fav) return null;
  const f = cases.get(fav.r.id) ?? [];
  const rivals = field.slice(1, 3);
  return (
    <Module icon={<Star size={14} />} tone="bg-yellow-soft text-yellow" title={`Why ${fav.r.name} is favourite`} note="Built from the prices, the betting forecast, past runs, connections, course and conditions.">
      <div className="grid grid-cols-1 gap-4 px-4 py-4 lg:grid-cols-[220px_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex items-center gap-3 lg:flex-col lg:items-start">
          <span className="flex items-center gap-2"><Cloth n={fav.r.no} size={40} /><Silk r={fav.r} size={44} /></span>
          <div className="min-w-0 flex-1 lg:w-full">
            <div className="truncate text-base text-ink">{fav.r.name}</div>
            <div className="text-[11px] text-ink-3">{fav.r.jn} · {fav.r.tn}</div>
            <div className="mt-2 flex items-center gap-3"><ChanceRing p={fav.p} size={52} /><span><Num className="block text-xl text-ink">{price(fav.r)?.toFixed(2) ?? "-"}</Num><span className="text-[10px] text-ink-3">{fav.r.frac}</span></span></div>
            <div className="mt-3 w-full"><CaseMeter items={f} /></div>
          </div>
        </div>
        <div className="space-y-3">
          <div><div className="mb-2 text-[10px] text-pos uppercase">The case for</div><FactorList items={f.filter((y) => y.tone === "good")} empty="The data shows little: the price may rest on reputation." /></div>
          {f.some((y) => y.tone === "info") && <div><div className="mb-2 text-[10px] text-ink-3 uppercase">Context</div><FactorList items={f.filter((y) => y.tone === "info")} /></div>}
        </div>
        <div className="space-y-3">
          <div><div className="mb-2 text-[10px] text-neg uppercase">Against</div><FactorList items={f.filter((y) => y.tone === "bad")} empty="No clear negatives in the data." /></div>
          {rivals.length > 0 && (
            <div>
              <div className="mb-2 text-[10px] text-ink-3 uppercase">Main dangers</div>
              <ul className="space-y-2">
                {rivals.map((x) => {
                  const rf = cases.get(x.r.id) ?? [];
                  return (
                    <li key={x.r.id} className="flex items-center gap-2 rounded-lg bg-card-2 px-2.5 py-2">
                      <Cloth n={x.r.no} size={22} />
                      <span className="min-w-0 flex-1"><span className="block truncate text-xs text-ink">{x.r.name} <Num className="text-ink-3">{price(x.r)?.toFixed(2) ?? ""}</Num></span><span className="block truncate text-[10px] text-ink-3">{caseSummary(rf) || "Little in the data"}</span></span>
                      <CaseMeter items={rf} compact />
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>
    </Module>
  );
}

/** The racecard comment and the case for and against, kept to a strip of chips until opened. */
function Reasons({ note, f }: { note: string; f: Factor[] }) {
  const [open, setOpen] = useState(false);
  const good = f.filter((y) => y.tone === "good"), bad = f.filter((y) => y.tone === "bad");
  return (
    <div className="mt-3 rounded-lg bg-card px-3 py-2.5">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 text-left">
        <span className="text-[10px] text-ink-3 uppercase">Why</span>
        <CaseMeter items={f} compact />
        <span className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {[...good.map((y) => [y, "bg-pos-soft text-pos"] as const), ...bad.map((y) => [y, "bg-neg-soft text-neg"] as const)].map(([y, c], i) => (
            <span key={i} className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px]", c)}>{y.text.split(":")[0]}</span>
          ))}
        </span>
        <ChevronDown size={14} className={cn("shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          {note && <p className="text-xs leading-snug text-ink-2">{note}</p>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div><div className="mb-2 text-[10px] text-pos uppercase">The case for</div><FactorList items={good} empty="Nothing strong in the data." /></div>
            <div><div className="mb-2 text-[10px] text-neg uppercase">Against</div><FactorList items={bad} empty="No clear negatives." /></div>
            <div><div className="mb-2 text-[10px] text-ink-3 uppercase">Context</div><FactorList items={f.filter((y) => y.tone === "info")} empty="-" /></div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Bookmark a runner to win, or to place (top 3) at its fair place price. */
function RunnerBookmarks({ race, r, track }: { race: Race; r: Race["runners"][number]; track?: string }) {
  const ch = marketChances(race);
  const ids = [...ch.keys()];
  const i = ids.indexOf(r.id);
  const top3 = i >= 0 ? placeChances(ids.map((id) => ch.get(id)!))[i].slice(0, 3).reduce((a, b) => a + b, 0) : null;
  const win = price(r);
  const base = { sport: "racing" as const, game: race.id, t: race.t, h: 0, a: 0, href: `/racing/race/${race.id}?tab=field&runner=${r.id}`, sub: `${track ?? ""} · ${cleanName(race.name)}` };
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {win && <BookmarkButton label="Win" bet={{ ...base, market: "win", marketTitle: "Win", outcome: String(r.id), label: `${r.name} to win`, price: win, book: r.best?.by ?? "Best", p: ch.get(r.id) ?? 0 }} />}
      {top3 != null && top3 > 0 && top3 < 0.97 && <BookmarkButton label="Place" bet={{ ...base, market: "place", marketTitle: "Place (top 3)", outcome: String(r.id), label: `${r.name} to place`, price: Math.round((1 / top3) * 100) / 100, book: "Fair", p: top3 }} />}
      <span className="text-[10px] text-ink-3">Win at {win?.toFixed(2) ?? "-"}{top3 != null ? `, place (top 3) at a fair ${(1 / top3).toFixed(2)}` : ""}</span>
    </div>
  );
}
