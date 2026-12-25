import { useMemo } from "react";
import { Card, Num } from "@/components/ui";
import { TeamLogo } from "@/components/media";
import { cn } from "@/lib/cn";
import { formatLine, shortDate } from "@/lib/format";
import { useTimeZone } from "@/store/settings";
import { exposed, weatherKinds, weatherLine, weatherWarning, type GameWeather } from "@/lib/weather";
import type { GameRecord } from "@/stats/engine";
import { useView } from "../view";

type Split = { key: string; label: string; test: (w: GameWeather | undefined) => boolean };

/** Each pair splits his games two ways. Past games use the weather recorded at the ground, kick-off to full time. */
const SPLITS: [Split, Split][] = [
  [
    { key: "rain", label: "⛈️ Rain", test: (w) => exposed(w) && w!.rain >= 0.5 },
    { key: "dry", label: "Dry, outdoors", test: (w) => exposed(w) && w!.rain < 0.5 },
  ],
  [
    { key: "wind", label: "💨 Windy", test: (w) => exposed(w) && (w!.wind >= 25 || w!.gust >= 45) },
    { key: "calm", label: "Calm, outdoors", test: (w) => exposed(w) && w!.wind < 25 && w!.gust < 45 },
  ],
  [
    { key: "cold", label: "🥶 Cold, 5°C or less", test: (w) => exposed(w) && w!.temp <= 5 },
    { key: "mild", label: "Mild, outdoors", test: (w) => exposed(w) && w!.temp > 5 },
  ],
  [
    { key: "in", label: "Indoors", test: (w) => !!w && !exposed(w) },
    { key: "out", label: "Outdoors", test: (w) => exposed(w) },
  ],
];

/** How wet a game was, kick-off to full time. Heavy is 4 mm or more over the game, about 1 mm an hour. Snow wins over rain. */
type Sky = "clear" | "light" | "heavy" | "snow";
const HEAVY_MM = 4;
const SKY: { key: Sky; icon: string; label: string; hint: string }[] = [
  { key: "clear", icon: "☀️", label: "Clear", hint: "Dry, outdoors" },
  { key: "light", icon: "🌦️", label: "Light rain", hint: `0.5 to ${HEAVY_MM} mm` },
  { key: "heavy", icon: "⛈️", label: "Heavy rain", hint: `${HEAVY_MM} mm or more` },
  { key: "snow", icon: "❄️", label: "Snow", hint: "Any snow" },
];
function skyOf(w: GameWeather | undefined): Sky | null {
  if (!exposed(w)) return null;
  if (weatherKinds(w).includes("snow")) return "snow";
  if (w!.rain >= HEAVY_MM) return "heavy";
  if (w!.rain >= 0.5) return "light";
  return "clear";
}

/** The game's forecast, then how he has gone in each kind of weather at this line, then his wet and wild games. */
export function WeatherSection() {
  const v = useView();
  const tz = useTimeZone();
  const w = v.data.game.weather;
  const warn = weatherWarning(w);
  const games = useMemo(() => v.data.games.filter((g) => g.weather), [v.data.games]);
  const hit = (g: GameRecord) => {
    const x = v.market.value(g.stats);
    return v.side === "over" ? x > v.line : x < v.line;
  };
  const row = (s: Split) => {
    const list = games.filter((g) => s.test(g.weather));
    const vals = list.map((g) => v.market.value(g.stats));
    return { ...s, n: list.length, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0, rate: list.length ? list.filter(hit).length / list.length : 0, hits: list.filter(hit).length };
  };
  const skyNow = skyOf(w);
  const sky = SKY.map((k) => {
    const list = games.filter((g) => skyOf(g.weather) === k.key);
    const hits = list.filter(hit).length;
    const vals = list.map((g) => v.market.value(g.stats));
    return { ...k, n: list.length, hits, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0 };
  });
  const now = weatherKinds(w);
  const today = (key: string) =>
    (key === "rain" && now.includes("rain")) || (key === "dry" && exposed(w) && now.includes("dry")) || (key === "wind" && now.includes("wind")) ||
    (key === "cold" && exposed(w) && w!.temp <= 5) || (key === "in" && now.includes("indoors")) || (key === "out" && exposed(w));
  const wild = games.filter((g) => exposed(g.weather) && (g.weather!.rain >= 0.5 || g.weather!.wind >= 25 || g.weather!.gust >= 45 || g.weather!.temp <= 0 || weatherKinds(g.weather).includes("snow")));
  const opp = v.data.opponent;
  const sideWord = v.side === "over" ? "Over" : "Under";

  return (
    <>
      <Card className="p-4">
        <div className="flex items-center gap-2">
          <TeamLogo team={opp} size={18} />
          <h3 className="text-sm text-ink">This game{v.data.game.venue ? ` · ${v.data.game.venue}` : ""}</h3>
        </div>
        {!w ? (
          <p className="mt-2 text-sm text-ink-3">No forecast yet. It appears about ten days out and updates every hour.</p>
        ) : w.roof === "dome" ? (
          <p className="mt-2 text-sm text-ink-2">Indoors. The weather won't touch this one.</p>
        ) : (
          <>
            <div className="mt-3 flex items-center gap-3">
              <span className="text-4xl leading-none" aria-hidden>{warn?.icon ?? (w.roof === "retractable" ? "🏟️" : w.code <= 1 ? "☀️" : "⛅")}</span>
              <p className={cn("text-sm leading-snug", warn ? (warn.icon === "⛈️" || warn.icon === "❄️" ? "text-[#7fb2ff]" : "text-warn") : "text-ink-2")}>{weatherLine(w)}</p>
            </div>
            <div className="mt-3 grid grid-cols-5 gap-1.5 text-center">
              {[
                ["Temp", `${w.temp}°`],
                ["Rain", `${w.rain} mm`],
                ["Chance", `${w.chance}%`],
                ["Wind", `${w.wind}`],
                ["Gusts", `${w.gust}`],
              ].map(([k, val]) => (
                <div key={k} className="rounded-[6px] bg-card-2 px-1 py-2">
                  <div className="text-[10px] text-ink-3 uppercase">{k}</div>
                  <Num className="text-sm text-ink">{val}</Num>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-ink-3">Kick-off to full time. Wind and gusts in km/h.</p>
          </>
        )}
      </Card>

      <Card className="p-4">
        <h3 className="text-sm text-ink">Weather record</h3>
        <p className="mt-0.5 text-xs text-ink-3">
          {sideWord} <Num>{formatLine(v.line)}</Num> {v.market.label.toLowerCase()} by the weather on the day, last two seasons{skyNow ? ". This game is highlighted" : ""}.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {sky.map((k) => {
            const rate = k.n ? k.hits / k.n : 0;
            const on = skyNow === k.key;
            return (
              <div key={k.key} className={cn("rounded-[8px] bg-card-2 p-3", on && "bg-accent-soft ring-1 ring-accent/40")}>
                <div className="flex items-center gap-1.5">
                  <span aria-hidden className="text-base leading-none">{k.icon}</span>
                  <span className={cn("text-xs", on ? "text-accent" : "text-ink-2")}>{k.label}</span>
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <Num className={cn("text-xl leading-none", !k.n ? "text-ink-3" : rate >= 0.6 ? "text-pos" : rate <= 0.4 ? "text-neg" : "text-ink")}>
                    {k.n ? `${k.hits}-${k.n - k.hits}` : "-"}
                  </Num>
                  {k.n > 0 && <Num className="text-xs text-ink-3">{`${Math.round(rate * 100)}%`}</Num>}
                </div>
                <p className="mt-1 text-[11px] text-ink-3">
                  {k.n ? <><Num>{String(k.n)}</Num> {k.n === 1 ? "game" : "games"} · avg <Num>{k.avg.toFixed(1)}</Num></> : "No games yet"} · {k.hint}
                </p>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-ink-3">Record is hits then misses at this line. Rain is the total from kick-off to full time.</p>
      </Card>

      <Card className="p-4">
        <h3 className="text-sm text-ink">In the weather</h3>
        <p className="mt-0.5 text-xs text-ink-3">
          {sideWord} <Num>{formatLine(v.line)}</Num> {v.market.label.toLowerCase()}, last two seasons. Highlighted rows match this game.
        </p>
        <div className="mt-3 space-y-3">
          {SPLITS.map((pair) => (
            <div key={pair[0].key} className="overflow-hidden rounded-[8px] bg-card-2">
              {pair.map(row).map((r) => (
                <div key={r.key} className={cn("flex items-center gap-2 border-b border-line px-3 py-2 text-xs last:border-b-0", today(r.key) && "bg-accent-soft")}>
                  <span className={cn("min-w-0 flex-1 truncate", today(r.key) ? "text-accent" : "text-ink-2")}>{r.label}</span>
                  <span className="w-12 text-right text-ink-3"><Num>{String(r.n)}</Num> g</span>
                  <span className="w-12 text-right text-ink"><Num>{r.n ? r.avg.toFixed(1) : "-"}</Num></span>
                  <span className={cn("w-16 text-right", !r.n ? "text-ink-3" : r.rate >= 0.6 ? "text-pos" : r.rate <= 0.4 ? "text-neg" : "text-ink")}>
                    <Num>{r.n ? `${Math.round(r.rate * 100)}% ${r.hits}/${r.n}` : "-"}</Num>
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-ink-3">Games, average, then how often he went {v.side} the line. Small samples swing a lot.</p>
      </Card>

      <Card className="p-4">
        <h3 className="text-sm text-ink">Wet, windy and freezing games</h3>
        {!wild.length ? (
          <p className="mt-2 text-sm text-ink-3">No rough-weather games on record for him yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {wild.slice(0, 12).map((g) => {
              const x = g.weather!;
              const val = v.market.value(g.stats);
              return (
                <li key={g.id} className="flex items-center gap-2 py-2 text-xs">
                  <span className="w-12 shrink-0 text-ink-3">{shortDate(g.date, tz)}</span>
                  <span className="w-12 shrink-0 text-ink-2">{g.home ? "v" : "@"} {v.teams[g.opp]?.abbr ?? g.opp}</span>
                  <span className="min-w-0 flex-1 truncate text-ink-3">
                    {[skyOf(x) === "snow" && "❄️ Snow", x.rain >= 0.5 && `${x.rain >= HEAVY_MM ? "⛈️" : "🌦️"} ${x.rain} mm`, (x.wind >= 25 || x.gust >= 45) && `💨 ${x.gust} km/h`, x.temp <= 5 && `${x.temp}°C`].filter(Boolean).join(" · ")}
                  </span>
                  <Num className={cn("w-10 shrink-0 text-right", hit(g) ? "text-pos" : "text-neg")}>{String(val)}</Num>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
