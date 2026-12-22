import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ChevronDown, CloudRain, Lightbulb, Thermometer, Trophy, Wind } from "lucide-react";
import { Empty, IconButton, Num, PANEL, Segmented, Skeleton } from "@/components/ui";
import { useTimeZone } from "@/store/settings";
import { cn } from "@/lib/cn";
import { countdown } from "@/features/common/GameCard";
import {
  flag, formOf, goingClass, marketChances, pct, price, running, settled, wxAt, wxIcon,
  type FormView, type Meeting, type Race, type RacingWorld, type Runner,
} from "@/data/racing/data";
import { offTime, useRacing } from "./RacingHome";
import { FormBoxes, PersonChip, Silk } from "./parts";

interface Row { r: Runner; form: FormView; p: number | null; rating: number | null }

/** One race: the field's chances, each runner's form and connections, conditions and the tipster's view. */
export function RacePage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: w, error } = useRacing();
  const tz = useTimeZone();
  if (error) return <Empty title="Couldn't load racing" body={error.message} />;
  if (!w) return <div className="space-y-3 p-4"><Skeleton className="h-32" /><Skeleton className="h-96" /></div>;
  const race = w.race.get(Number(id));
  if (!race) return <Empty title="Race not found" body="Cards cover today and the next two days." />;
  const m = w.meeting.get(race.meeting);
  return (
    <div className="mx-auto max-w-5xl space-y-3 px-3 pb-6">
      <div className="flex items-center gap-2 pt-2">
        <IconButton label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}><ArrowLeft size={18} /></IconButton>
        <span className="truncate text-xs text-ink-3">{flag(m?.track.cc ?? "")} {m?.track.name} · {offTime(race.t, tz)}</span>
        <span className="ml-auto text-xs text-accent">{settled(race) ? "Result" : countdown(race.t) ?? "Off"}</span>
      </div>
      <Header race={race} m={m} />
      <Body w={w} race={race} m={m} />
    </div>
  );
}

function Header({ race, m }: { race: Race; m: Meeting | undefined }) {
  const chips = [
    race.dist, race.cls && `Class ${race.cls}`, race.surface, race.age, race.hcap && "Handicap",
    `${race.runners.filter(running).length} runners`, race.prize && `Winner ${race.prize.replace(".0 ", " ")}`,
  ].filter(Boolean) as string[];
  return (
    <section className={cn(PANEL, "px-4 py-3.5")}>
      <h1 className="text-lg leading-snug text-ink">{race.name.replace(/\s*\(GBB Race\)/i, "")}</h1>
      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
        {m?.going && <span className={cn("rounded-[4px] px-1.5 py-0.5", goingClass(m.going))}>Going: {m.going}</span>}
        {chips.map((c) => <span key={c} className="rounded-[4px] bg-card-2 px-1.5 py-0.5 text-ink-2">{c}</span>)}
      </div>
    </section>
  );
}

function Body({ w, race, m }: { w: RacingWorld; race: Race; m: Meeting | undefined }) {
  const rows: Row[] = useMemo(() => {
    const ch = marketChances(race);
    const list = race.runners.map((r) => ({ r, form: formOf(w, r, race, m), p: ch.get(r.id) ?? null, rating: null as number | null }));
    // Form rating: recent places, plus wins at the course, distance and going, scaled 0-100 within the race.
    const raw = list.map((x) => x.form.score == null ? null : x.form.score + 1.5 * Math.min(2, x.form.course[0]) + Math.min(2, x.form.distance[0]) + Math.min(2, x.form.going[0]));
    const top = Math.max(0.1, ...raw.filter((v): v is number => v != null));
    list.forEach((x, i) => { x.rating = raw[i] == null ? null : Math.round((raw[i]! / top) * 100); });
    return list;
  }, [w, race, m]);
  const done = settled(race);
  return (
    <>
      {done && <Result rows={rows} />}
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Chances rows={rows} />
        <div className="space-y-3">
          <Conditions race={race} m={m} />
          <Verdict race={race} />
        </div>
      </div>
      <Runners w={w} race={race} rows={rows} />
    </>
  );
}

/** Bar chart of each runner's chance from the prices, with the form rating beside it. */
function Chances({ rows }: { rows: Row[] }) {
  const field = rows.filter((x) => running(x.r)).sort((a, b) => (b.p ?? -1) - (a.p ?? -1) || (b.rating ?? -1) - (a.rating ?? -1));
  const max = Math.max(0.05, ...field.map((x) => x.p ?? 0));
  const formBest = Math.max(...field.map((x) => x.rating ?? -1));
  return (
    <section className={PANEL}>
      <header className="border-b border-line px-4 py-2.5">
        <h2 className="text-sm text-ink">Who's most likely to win</h2>
        <p className="text-[10px] text-ink-3">Lime: chance from the best prices, margin removed. Purple: form rating from recent places and wins over this course, trip and ground.</p>
      </header>
      <ul className="space-y-2 px-4 py-3">
        {field.map((x, i) => {
          const value = x.rating != null && x.p != null && x.rating >= 70 && i >= 3;
          return (
            <li key={x.r.id} className="grid grid-cols-[22px_minmax(0,1fr)_42px] items-center gap-x-2">
              <Silk r={x.r} size={22} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="truncate text-ink">{x.r.name}</span>
                  {x.rating === formBest && formBest > 0 && <span className="rounded-[3px] bg-purple-500/15 px-1 text-[9px] text-purple-400">Best form</span>}
                  {value && <span className="rounded-[3px] bg-yellow-soft px-1 text-[9px] text-yellow">Form beats price</span>}
                </div>
                <div className="mt-1 space-y-0.5">
                  <span className="block h-2 overflow-hidden rounded-full bg-card-3"><span className={cn("block h-full rounded-full", i === 0 ? "bg-accent" : "bg-accent/60")} style={{ width: `${((x.p ?? 0) / max) * 100}%` }} /></span>
                  <span className="block h-1 overflow-hidden rounded-full bg-card-3"><span className="block h-full rounded-full bg-purple-400/80" style={{ width: `${x.rating ?? 0}%` }} /></span>
                </div>
              </div>
              <span className="text-right">
                <Num className="block text-xs text-ink">{x.p != null ? pct(x.p) : "-"}</Num>
                <Num className="block text-[9px] text-purple-400">{x.rating != null ? String(x.rating) : "new"}</Num>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Going, weather at the off and rain over the last two days. */
function Conditions({ race, m }: { race: Race; m: Meeting | undefined }) {
  const wx = wxAt(m, race.t);
  const rain = m?.wx?.rain48 ?? null;
  return (
    <section className={PANEL}>
      <header className="border-b border-line px-4 py-2.5"><h2 className="text-sm text-ink">Conditions</h2></header>
      <div className="grid grid-cols-2 gap-px bg-line">
        <Tile k="Going" v={m?.going || "Not given"} cls={m?.going ? goingClass(m.going) : ""} sub={m?.surface ?? race.surface} />
        <Tile k="At the off" v={wx ? `${wxIcon(wx[5])} ${wx[1]}°C` : "-"} sub={wx ? <><Thermometer size={10} className="inline" /> forecast</> : "No forecast"} />
        <Tile k="Rain chance" v={wx?.[3] != null ? `${wx[3]}%` : "-"} sub={wx ? <><CloudRain size={10} className="inline" /> {wx[2].toFixed(1)}mm that hour</> : ""} />
        <Tile k="Wind" v={wx ? `${wx[4]} km/h` : "-"} sub={<><Wind size={10} className="inline" /> {rain != null ? `${rain}mm rain in 48h` : ""}</>} />
      </div>
      {rain != null && rain >= 10 && <p className="border-t border-line px-4 py-2 text-[11px] text-accent">Plenty of rain in the last two days: the ground may ride softer than the official going.</p>}
    </section>
  );
}
function Tile({ k, v, sub, cls }: { k: string; v: string; sub?: React.ReactNode; cls?: string }) {
  return (
    <div className="bg-card px-3.5 py-2.5">
      <div className="text-[10px] text-ink-3 uppercase">{k}</div>
      <div className={cn("mt-0.5 inline-block text-sm text-ink", cls && `rounded px-1.5 ${cls}`)}>{v}</div>
      {sub && <div className="text-[10px] text-ink-3">{sub}</div>}
    </div>
  );
}

/** The tipster's three, the betting forecast and last year's winner. */
function Verdict({ race }: { race: Race }) {
  if (!race.tips.length && !race.forecast && !race.lastYear) return null;
  return (
    <section className={PANEL}>
      <header className="flex items-center gap-1.5 border-b border-line px-4 py-2.5"><Lightbulb size={14} className="text-yellow" /><h2 className="text-sm text-ink">Verdict and history</h2></header>
      <div className="space-y-2.5 px-4 py-3 text-xs">
        {race.tips.length > 0 && (
          <ol className="flex flex-wrap gap-1.5">
            {race.tips.map((t, i) => <li key={t} className={cn("rounded-md px-2 py-1", i === 0 ? "bg-accent-soft text-accent" : "bg-card-2 text-ink-2")}><Num>{`${i + 1}`}</Num> {t.replace(/\s*\(\w+\)$/, "")}</li>)}
          </ol>
        )}
        {race.verdict && <p className="leading-snug text-ink-2">{race.verdict}</p>}
        {race.forecast && <p className="text-ink-3">Betting forecast: <span className="text-ink-2">{race.forecast}</span></p>}
        {race.lastYear && <p className="flex items-center gap-1.5 text-ink-3"><Trophy size={12} className="text-yellow" /> Last year: <span className="text-ink-2">{race.lastYear.horse}</span> at {race.lastYear.odds}, {race.lastYear.jockey} for {race.lastYear.trainer}</p>}
        <p className="text-[10px] text-ink-3">Verdict and forecast as published on the racecard.</p>
      </div>
    </section>
  );
}

function Result({ rows }: { rows: Row[] }) {
  const placed = rows.filter((x) => x.r.pos != null).sort((a, b) => a.r.pos! - b.r.pos!);
  return (
    <section className={PANEL}>
      <header className="flex items-center gap-1.5 border-b border-line px-4 py-2.5"><Trophy size={14} className="text-accent" /><h2 className="text-sm text-ink">Result</h2></header>
      <ol className="divide-y divide-line">
        {placed.slice(0, 6).map((x) => (
          <li key={x.r.id} className="flex items-center gap-2.5 px-4 py-2 text-sm">
            <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded text-xs", x.r.pos === 1 ? "bg-accent text-accent-ink" : x.r.pos === 2 ? "bg-pos-soft text-pos" : x.r.pos === 3 ? "bg-yellow-soft text-yellow" : "bg-card-3 text-ink-2")}>{x.r.pos}</span>
            <Silk r={x.r} size={22} />
            <span className="flex-1 truncate text-ink">{x.r.name}</span>
            <span className="text-xs text-ink-3">Price <Num className="text-ink">{(x.r.sp ?? x.r.odds)?.toFixed(2) ?? "-"}</Num></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

type Sort = "chance" | "card" | "form";
/** Every runner: silk, draw, weight, connections with their 30-day form, recent places and the best price. */
function Runners({ w, race, rows }: { w: RacingWorld; race: Race; rows: Row[] }) {
  const [sort, setSort] = useState<Sort>("chance");
  const [open, setOpen] = useState<number | null>(null);
  const list = [...rows].sort((a, b) =>
    Number(running(b.r)) - Number(running(a.r)) ||
    (sort === "card" ? (a.r.no ?? 99) - (b.r.no ?? 99) : sort === "form" ? (b.rating ?? -1) - (a.rating ?? -1) : (b.p ?? -1) - (a.p ?? -1)));
  return (
    <section className={PANEL}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div>
          <h2 className="text-sm text-ink">Runners</h2>
          <p className="text-[10px] text-ink-3">J and T: wins from rides in 30 days. C, D, G: has won at this course, trip or going. Tap for past runs.</p>
        </div>
        <Segmented size="sm" value={sort} onChange={setSort} options={[{ value: "chance", label: "Chance" }, { value: "form", label: "Form" }, { value: "card", label: "Card" }]} />
      </header>
      <ul>
        {list.map((x) => <RunnerRow key={x.r.id} w={w} x={x} race={race} open={open === x.r.id} onToggle={() => setOpen(open === x.r.id ? null : x.r.id)} />)}
      </ul>
    </section>
  );
}

function RunnerRow({ w, x, race, open, onToggle }: { w: RacingWorld; x: Row; race: Race; open: boolean; onToggle: () => void }) {
  const { r, form } = x;
  const out = !running(r);
  const horse = r.horse != null ? w.horses[r.horse] : undefined;
  const tags = [form.course[0] > 0 && "C", form.distance[0] > 0 && "D", form.going[0] > 0 && "G"].filter(Boolean) as string[];
  const p = price(r);
  return (
    <li className={cn("border-b border-line last:border-b-0", out && "opacity-50")}>
      <button onClick={onToggle} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-card-2">
        <span className="flex w-9 shrink-0 flex-col items-center">
          <Silk r={r} size={30} />
          <span className="text-[9px] text-ink-3">{r.no ?? ""}{r.draw ? ` (${r.draw})` : ""}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className={cn("truncate text-sm", out ? "text-ink-3 line-through" : "text-ink")}>{r.name}</span>
            {tags.map((t) => <span key={t} className="rounded-[3px] bg-pos-soft px-1 text-[9px] text-pos">{t}</span>)}
            {Array.isArray(r.gear) ? r.gear.map((g) => <span key={g.symbol} className="rounded-[3px] bg-card-3 px-1 text-[9px] text-ink-2" title={g.name}>{g.name}</span>) : r.gear && <span className="rounded-[3px] bg-card-3 px-1 text-[9px] text-ink-2">{r.gear}</span>}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-ink-3">
            <span>{r.age ? `${r.age}yo` : ""} {r.wt}</span>
            <span className="inline-flex items-center gap-1">J {r.jn || "-"} <PersonChip p={r.jockey != null ? w.jockeys[r.jockey] : null} label="Jockey" /></span>
            <span className="inline-flex items-center gap-1">T {r.tn || "-"} <PersonChip p={r.trainer != null ? w.trainers[r.trainer] : null} label="Trainer" /></span>
          </span>
          <span className="mt-1 flex items-center gap-2">
            <FormBoxes form={form} />
            {form.daysOff != null && <span className={cn("text-[10px]", form.daysOff > 90 ? "text-warn" : "text-ink-3")}><Num>{String(form.daysOff)}</Num> days off</span>}
          </span>
        </span>
        <span className="shrink-0 text-right">
          {out ? <span className="text-[10px] text-neg">{r.status === "NONRUNNER" ? "Non-runner" : "Withdrawn"}</span> : (
            <>
              <span className="inline-flex h-11 w-[76px] flex-col items-center justify-center rounded-lg border border-line bg-card-2">
                <Num className="text-sm text-ink">{p?.toFixed(2) ?? "-"}</Num>
                <span className="max-w-[70px] truncate text-[9px] text-ink-3">{r.best?.by ?? (r.frac || "No price")}</span>
              </span>
              <span className="block text-[10px] text-ink-3">{x.p != null ? `${pct(x.p)} chance` : ""}</span>
            </>
          )}
        </span>
        <ChevronDown size={14} className={cn("shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-2.5 bg-card-2/40 px-4 pb-3.5 pt-1">
          {r.note && <p className="text-xs leading-snug text-ink-2">{r.note}</p>}
          <div className="grid grid-cols-3 gap-2 text-center text-[10px] sm:grid-cols-6">
            {[["Runs", form.runs], ["Wins", form.wins], ["Placed", form.places], ["Course", `${form.course[0]}/${form.course[1]}`], ["Trip ±1f", `${form.distance[0]}/${form.distance[1]}`], ["Going", `${form.going[0]}/${form.going[1]}`]].map(([k, v]) => (
              <div key={k as string} className="rounded-md bg-card px-2 py-1.5"><div className="text-ink-3">{k}</div><Num className="text-sm text-ink">{String(v)}</Num></div>
            ))}
          </div>
          {horse?.runs.length ? (
            <table className="w-full text-[11px]">
              <thead><tr className="text-left text-[9px] text-ink-3 uppercase"><th className="py-1 font-normal">Date</th><th className="font-normal">Course</th><th className="font-normal">Trip</th><th className="font-normal">Going</th><th className="text-right font-normal">Place</th><th className="text-right font-normal">Price</th></tr></thead>
              <tbody>
                {horse.runs.slice(0, 8).map((run, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="py-1 text-ink-3"><Num>{run[0].slice(5).split("-").reverse().join("/")}</Num></td>
                    <td className={cn("truncate", run[1] === w.meeting.get(race.meeting)?.track.name ? "text-pos" : "text-ink-2")}>{run[1]}</td>
                    <td className="text-ink-2">{run[2] ? `${run[2]}f` : "-"}</td>
                    <td><span className={cn("rounded px-1", goingClass(run[3]))}>{run[3] || "-"}</span></td>
                    <td className="text-right"><Num className={run[5] === 1 ? "text-accent" : run[5] != null && run[5] <= 3 ? "text-pos" : "text-ink-2"}>{run[5] != null ? `${run[5]}${run[6] ? `/${run[6]}` : ""}` : (run[9] ?? "-")}</Num></td>
                    <td className="text-right text-ink-3"><Num>{run[7]?.toFixed(1) ?? "-"}</Num></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-xs text-ink-3">No previous runs in the data.</p>}
          {r.ew && <p className="text-[10px] text-ink-3">Each way: {r.ew[0]} places at {r.ew[1]} the odds{r.nBooks ? ` · ${r.nBooks} bookmakers pricing` : ""}.</p>}
        </div>
      )}
    </li>
  );
}
