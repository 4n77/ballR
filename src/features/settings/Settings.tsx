import type { ReactNode } from "react";
import { BookBadge, Button, Segmented, Select, Toggle } from "@/components/ui";
import { useAdapter } from "@/data/hooks";
import { useSettings } from "@/store/settings";
import { useMarketPrefs } from "@/store/markets";
import { useUi } from "@/store/ui";
import { deviceTimeZone, tipOff } from "@/lib/format";

const ZONES = [
  "Australia/Sydney", "Australia/Melbourne", "Australia/Brisbane", "Australia/Adelaide", "Australia/Perth",
  "Pacific/Auckland", "Asia/Singapore", "Europe/London", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles",
];

function Group({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section>
      <h2 className="label mb-2 px-1">{title}</h2>
      <div className="overflow-hidden rounded-lg border border-line bg-card">{children}</div>
      {note && <p className="mt-2 px-1 text-xs text-ink-3">{note}</p>}
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-4 border-b border-line px-4 py-3 last:border-b-0">
      <div className="min-w-0">
        <div className="text-base text-ink">{label}</div>
        {hint && <div className="text-sm text-ink-3">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Settings() {
  const s = useSettings();
  const adapter = useAdapter();
  const saveMarkets = useMarketPrefs((m) => m.save);
  const toast = useUi((u) => u.showToast);
  const allBooks = adapter.books.map((b) => b.id);
  const enabled = s.books.length ? s.books : allBooks;
  const device = deviceTimeZone();
  const tz = s.timeZone === "auto" ? device : s.timeZone;

  return (
    <div className="mx-auto max-w-2xl space-y-7 px-4 pt-6">
      <h1 className="text-2xl text-ink">Settings</h1>

      <Group title="Appearance">
        <Row label="Theme" hint="Saved on this device">
          <Segmented value={s.theme} onChange={s.setTheme} options={[{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }]} />
        </Row>
        <Row label="Prop layout">
          <Segmented value={s.view} onChange={s.setView} options={[{ value: "card", label: "Cards" }, { value: "compact", label: "List" }]} />
        </Row>
      </Group>

      <Group title="Odds">
        <Row label="Odds format" hint={s.oddsFormat === "decimal" ? "1.91" : "-110"}>
          <Segmented value={s.oddsFormat} onChange={s.setOddsFormat} options={[{ value: "decimal", label: "Decimal" }, { value: "american", label: "American" }]} />
        </Row>
      </Group>

      <Group title="Default bookmakers" note="Props show the best price from the books you keep on. At least one stays on.">
        {adapter.books.map((b) => (
          <Row key={b.id} label={b.name}>
            <div className="flex items-center gap-3">
              <BookBadge code={b.code} name={b.name} />
              <Toggle checked={enabled.includes(b.id)} onChange={() => s.toggleBook(b.id, allBooks)} label={`Use ${b.name}`} />
            </div>
          </Row>
        ))}
      </Group>

      <Group title="Time" note={`Tip-off times show in this zone. Example: ${tipOff(new Date().toISOString(), tz)}.`}>
        <Row label="Time zone">
          <Select
            label="Time zone"
            value={s.timeZone}
            onChange={s.setTimeZone}
            className="w-52"
            options={[{ value: "auto", label: `Device (${device})` }, ...ZONES.filter((z) => z !== device).map((z) => ({ value: z, label: z.replace("_", " ") }))]}
          />
        </Row>
      </Group>

      <Group title="Markets">
        <Row label="Reset market order" hint="Show all 22 markets in the default order">
          <Button size="sm" onClick={() => { saveMarkets(adapter.sport, [], []); toast("Markets reset"); }}>Reset</Button>
        </Row>
      </Group>

      <Group title="Data">
        <Row label="Source" hint={import.meta.env.VITE_DATA_SOURCE === "api" ? "Bzzoiro Sports API, through the server proxy" : "Seeded sample data. Players are fictional."}>
          <span className="text-sm text-ink-3">{import.meta.env.VITE_DATA_SOURCE === "api" ? "Live API" : "Sample"}</span>
        </Row>
      </Group>

      <p className="px-1 text-sm text-ink-3">
        ballR is a research tool. It does not take bets. If gambling stops being fun, contact Gambling Help Online on 1800 858 858.
      </p>
    </div>
  );
}
