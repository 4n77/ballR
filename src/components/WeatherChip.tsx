import { cn } from "@/lib/cn";
import { weatherLine, weatherWarning, type GameWeather } from "@/lib/weather";

/** Rain, snow, wind or freezing: a small tag with the full forecast on hover. Rain and snow say so in words; wind and
 *  freezing are the icon alone, unless `wide`. Nothing when the weather won't matter. */
export function WeatherChip({ weather, label = true, wide = false, className }: { weather?: GameWeather; label?: boolean; wide?: boolean; className?: string }) {
  const warn = weatherWarning(weather);
  if (!warn) return null;
  const rainy = warn.icon === "⛈️" || warn.icon === "❄️";
  return (
    <span role="img" aria-label={warn.text} title={warn.text}
      className={cn("inline-flex shrink-0 items-center gap-1 rounded-[4px] px-1 text-[11px] leading-[18px]", rainy ? "bg-[#3b82f6]/15 text-[#7fb2ff]" : "bg-warn-soft text-warn", className)}>
      <span aria-hidden className="text-[12px] leading-none">{warn.icon}</span>
      {label && (rainy || wide) && <span aria-hidden>{warn.short}</span>}
    </span>
  );
}

/** The forecast as a sentence, for the player page and the game picker. */
export function WeatherNote({ weather, className }: { weather?: GameWeather; className?: string }) {
  const line = weatherLine(weather);
  if (!line) return null;
  const warn = weatherWarning(weather);
  return <p className={cn("text-xs", warn ? (warn.icon === "⛈️" || warn.icon === "❄️" ? "text-[#7fb2ff]" : "text-warn") : "text-ink-3", className)}>{line}</p>;
}
