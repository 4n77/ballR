import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Search as SearchIcon, X } from "lucide-react";
import { SportLogo } from "@/components/SportLogo";
import { SPORTS } from "@/data/sports";
import { useSettings } from "@/store/settings";
import { cn } from "@/lib/cn";
import { loadIndex, matches, type Entry, type IndexSport } from "./playerIndex";

const ORDER: IndexSport[] = ["nba", "nfl", "wnba", "euroleague", "nhl", "soccer"];
const hoops = (e: Entry) => `${e.stats.pts.toFixed(1)} pts · ${e.stats.reb.toFixed(1)} reb · ${e.stats.ast.toFixed(1)} ast`;
const STAT: Record<IndexSport, (e: Entry) => string> = {
  nba: hoops, euroleague: hoops, wnba: hoops,
  nfl: (e) => (e.group === "QB" ? `${e.stats.pyd.toFixed(0)} pass yds · ${e.stats.ptd} TD` : e.group === "RB" ? `${e.stats.ryd.toFixed(0)} rush yds · ${e.stats.td} TD` : `${e.stats.rec.toFixed(1)} rec · ${e.stats.recyd.toFixed(0)} yds · ${e.stats.td} TD`),
  nhl: (e) => (e.group === "G" ? `${e.stats.starts} starts · ${e.stats.sv.toFixed(1)} SV%` : `${e.stats.goals} G · ${e.stats.assists} A in ${e.gp}`),
  soccer: (e) => `${e.stats.goals} G · ${e.stats.assists} A in ${e.gp}`,
};

/** Small search in the header: players across every sport. Ctrl+K or / opens it. */
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const typing = /input|textarea|select/i.test((e.target as HTMLElement)?.tagName ?? "");
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) { e.preventDefault(); setOpen(true); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Search players"
        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-2 hover:bg-card-2 hover:text-ink lg:w-44 lg:justify-start lg:gap-2 lg:border lg:border-line lg:bg-card lg:px-2.5 lg:text-xs lg:text-ink-3">
        <SearchIcon size={16} />
        <span className="hidden flex-1 text-left lg:inline">Search players</span>
        <kbd className="hidden rounded border border-line px-1 text-[10px] lg:inline">/</kbd>
      </button>
      {open && createPortal(<Overlay onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function Overlay({ onClose }: { onClose: () => void }) {
  const current = useSettings((s) => s.sport) as IndexSport;
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState<Partial<Record<IndexSport, Entry[] | "error">>>({});
  const [sel, setSel] = useState(0);
  const nav = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => {
    // The current sport loads first; the others follow.
    for (const s of [current, ...ORDER.filter((x) => x !== current)])
      loadIndex(s).then((d) => setIdx((m) => ({ ...m, [s]: d })), () => setIdx((m) => ({ ...m, [s]: "error" })));
  }, [current]);

  const groups = useMemo(() => {
    const term = q.trim();
    if (term.length < 2) return [];
    return [current, ...ORDER.filter((x) => x !== current)].map((s) => {
      const d = idx[s];
      const hits = Array.isArray(d) ? d.filter((e) => matches(e, term)).sort((a, b) => b.gp - a.gp).slice(0, s === current ? 8 : 5) : [];
      return { sport: s, hits, loading: d === undefined };
    });
  }, [q, idx, current]);
  const flat = groups.flatMap((g) => g.hits);
  useEffect(() => setSel(0), [q]);

  const go = (e: Entry) => { onClose(); nav(e.href); };
  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="mx-auto mt-0 max-w-xl sm:mt-20 sm:px-4" onClick={(e) => e.stopPropagation()}>
        <div className="overflow-hidden border-line bg-bg shadow-2xl sm:rounded-xl sm:border">
          <label className="flex h-14 items-center gap-2.5 border-b border-line px-4">
            <SearchIcon size={18} className="text-ink-3" />
            <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search players in every sport"
              onKeyDown={(e) => {
                if (e.key === "Escape") onClose();
                else if (e.key === "ArrowDown") { e.preventDefault(); setSel((i) => Math.min(flat.length - 1, i + 1)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
                else if (e.key === "Enter" && flat[sel]) go(flat[sel]);
              }}
              className="h-full flex-1 bg-transparent text-base outline-none placeholder:text-ink-3" />
            <button onClick={onClose} aria-label="Close search" className="text-ink-3 hover:text-ink"><X size={18} /></button>
          </label>
          <div className="max-h-[calc(100dvh-56px)] overflow-y-auto sm:max-h-[60vh]">
            {q.trim().length < 2 ? (
              <p className="px-4 py-5 text-xs text-ink-3">Type a name or a team. NBA, WNBA, EuroLeague, NHL and soccer players all show here.</p>
            ) : flat.length === 0 && groups.every((g) => !g.loading) ? (
              <p className="px-4 py-5 text-sm text-ink-3">No players match "{q}".</p>
            ) : groups.map((g) => {
              const meta = SPORTS.find((s) => s.id === g.sport)!;
              if (!g.hits.length && !g.loading) return null;
              return (
                <div key={g.sport}>
                  <div className="flex items-center gap-1.5 bg-card px-4 py-1.5 text-[10px] tracking-wider text-ink-3 uppercase">
                    <SportLogo sport={meta} size={14} />{meta.short}{g.loading && <span className="normal-case">· loading</span>}
                  </div>
                  {g.hits.map((e) => {
                    const i = flat.indexOf(e);
                    return (
                      <button key={e.id} onClick={() => go(e)} onMouseEnter={() => setSel(i)}
                        className={cn("flex w-full items-center gap-3 border-b border-line px-4 py-2 text-left last:border-b-0", i === sel && "bg-card-2")}>
                        {e.face(32)}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-ink">{e.name}</span>
                          <span className="block truncate text-[11px] text-ink-3">{e.pos} · {e.teamName}{e.inj && <span className="text-neg"> · {e.inj}</span>}</span>
                        </span>
                        <span className="shrink-0 text-right text-[10px] text-ink-3">{STAT[e.sport](e)}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
