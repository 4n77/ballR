/** Forecast for a game, kick-off to full time. Outdoor and retractable-roof grounds only. */
export interface GameWeather {
  temp: number;      // °C at kick-off
  rain: number;      // mm over the game
  chance: number;    // top chance of rain in any hour, %
  wind: number;      // top sustained wind, km/h
  gust: number;      // top gust, km/h
  code: number;      // worst WMO weather code in the window
  roof: "open" | "retractable" | "dome";
}

export type WeatherKind = "rain" | "storm" | "snow" | "wind" | "cold" | "dry" | "indoors";

const isSnow = (c: number) => (c >= 71 && c <= 77) || c === 85 || c === 86;
const isStorm = (c: number) => c >= 95;
const isWet = (c: number) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || isStorm(c);

/** Whether the weather can touch the game: a dome can't, a retractable roof will close for rain or cold. */
export function exposed(w: GameWeather | undefined) {
  return !!w && w.roof === "open";
}

/** What kinds of weather a game has, for the filter and the warnings. Rain means a real chance of rain during the game. */
export function weatherKinds(w: GameWeather | undefined): WeatherKind[] {
  if (!w || w.roof === "dome") return ["indoors"];
  if (w.roof === "retractable") return ["indoors"];
  const out: WeatherKind[] = [];
  const wet = w.rain >= 0.5 || (w.chance >= 60 && isWet(w.code));
  if (isSnow(w.code) && (w.rain >= 0.3 || w.chance >= 50)) out.push("snow");
  else if (wet && isStorm(w.code)) out.push("storm", "rain");
  else if (wet) out.push("rain");
  if (w.wind >= 30 || w.gust >= 50) out.push("wind");
  if (w.temp <= 0) out.push("cold");
  if (!out.some((k) => k === "rain" || k === "snow")) out.push("dry");
  return out;
}

/** How wet a game was, kick-off to full time. Heavy is 4 mm or more over the game, about 1 mm an hour. Snow wins over rain. */
export type Sky = "clear" | "light" | "heavy" | "snow";
export const HEAVY_MM = 4;
export function skyOf(w: GameWeather | undefined): Sky | null {
  if (!exposed(w)) return null;
  if (isSnow(w!.code)) return "snow";
  if (w!.rain >= HEAVY_MM) return "heavy";
  if (w!.rain >= 0.5) return "light";
  return "clear";
}

/** The chart's weather filter: the sky, plus windy and freezing, or indoors. */
export type SkyFilter = Sky | "wind" | "cold" | "indoors";
export const SKY_FILTERS: { key: SkyFilter; label: string }[] = [
  { key: "clear", label: "☀️ Clear" },
  { key: "light", label: "🌦️ Light rain" },
  { key: "heavy", label: "⛈️ Heavy rain" },
  { key: "snow", label: "❄️ Snow" },
  { key: "wind", label: "💨 Windy" },
  { key: "cold", label: "🥶 Freezing" },
  { key: "indoors", label: "Indoors" },
];
export function skyKinds(w: GameWeather | undefined): SkyFilter[] {
  if (!w) return [];
  if (!exposed(w)) return ["indoors"];
  const out: SkyFilter[] = [skyOf(w)!];
  if (w.wind >= 25 || w.gust >= 45) out.push("wind");
  if (w.temp <= 0) out.push("cold");
  return out;
}

/** One warning for the game, worst first, or null when the weather won't matter. */
export function weatherWarning(w: GameWeather | undefined): { icon: string; short: string; text: string } | null {
  if (!exposed(w)) return null;
  const k = weatherKinds(w);
  const x = w!;
  const wind = x.gust >= 50 ? `gusts to ${x.gust} km/h` : `wind ${x.wind} km/h`;
  if (k.includes("snow")) return { icon: "❄️", short: "Snow", text: `Snow forecast during the game, ${x.temp}°C${k.includes("wind") ? `, ${wind}` : ""}. Expect fewer passing yards and more running.` };
  if (k.includes("rain")) {
    const how = x.rain >= 5 ? "Heavy rain" : x.rain >= 1.5 ? "Rain" : "Light rain";
    return { icon: "⛈️", short: k.includes("storm") ? "Storms" : "Rain", text: `${k.includes("storm") ? "Storms" : how} forecast during the game: ${x.rain} mm, ${x.chance}% chance${k.includes("wind") ? `, ${wind}` : ""}. A wet ball cuts passing and kicking.` };
  }
  if (k.includes("wind")) return { icon: "💨", short: "Windy", text: `Windy: ${wind}. Strong wind cuts deep passing and long kicks.` };
  if (k.includes("cold")) return { icon: "🥶", short: "Freezing", text: `Freezing at kick-off, ${x.temp}°C.` };
  return null;
}

/** A short line for any game: the warning, or the plain forecast. */
export function weatherLine(w: GameWeather | undefined) {
  if (!w) return null;
  if (w.roof === "dome") return "Indoors";
  if (w.roof === "retractable") return `Retractable roof, likely closed if it's wet · ${w.temp}°C outside at kick-off`;
  const warn = weatherWarning(w);
  if (warn) return `${warn.icon} ${warn.text}`;
  return `${w.temp}°C at kick-off, ${w.chance}% chance of rain, wind ${w.wind} km/h`;
}
