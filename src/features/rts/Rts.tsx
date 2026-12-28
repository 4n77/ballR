import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUp, Minus, RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useUi } from "@/store/ui";
import { RTS_PATH, RTS_TRANSFORM } from "@/layout/logoPaths";
import { answer } from "./brain";
import { getPool } from "./pool";
import { BlockView } from "./blocks";
import { useRts } from "./store";

const STARTERS = [
  "Build me a 4 leg multi",
  "100% legs tonight",
  "Best bets across NBA and NFL",
  "Same game multi for the next soccer game",
  "Is Jokic over 25.5 pts sus?",
  "Best value bets",
];

/** The crystal ball, like 🔮: a glass sphere with the rts mark inside, cradled in a cup on a flared metal stand. */
export function Orb({ size = 56, still }: { size?: number; still?: boolean }) {
  const id = `orb${size}`;
  return (
    <span className="relative block" style={{ width: size, height: size * 1.16 }} aria-hidden>
      {/* glow under the glass */}
      <span className={cn("absolute top-[4%] left-[14%] aspect-square w-[72%] rounded-full bg-[#8b5cf6] blur-[14px]", !still && "anim-rts-glow")} style={{ opacity: 0.6 }} />
      <span className="absolute top-0 left-[7%] aspect-square w-[86%] overflow-hidden rounded-full shadow-[inset_0_-6px_14px_rgb(20_0_60/0.65),inset_0_2px_6px_rgb(255_255_255/0.25)]"
        style={{ background: "radial-gradient(circle at 34% 28%, #d8c8ff 0%, #a07dff 18%, #7c3aed 46%, #4c1d95 74%, #1e0b46 100%)" }}>
        {/* a slow turning sheen, like light moving through glass */}
        <span className={cn("absolute -inset-1/4", !still && "anim-rts-spin")}
          style={{ background: "conic-gradient(from 0deg, transparent 0 18%, rgb(255 255 255 / 0.22) 24%, transparent 32% 62%, rgb(196 181 253 / 0.25) 70%, transparent 78%)" }} />
        {/* the mark, floating in the middle (sized outright: Safari won't stretch an SVG to its insets) */}
        <svg viewBox="0 0 1254 1254" width="56%" height="56%" className="absolute top-[20%] left-[22%] h-[56%] w-[56%] drop-shadow-[0_0_6px_rgb(237_233_254/0.9)]">
          <g transform={RTS_TRANSFORM}><path d={RTS_PATH} fill="#f5f3ff" /></g>
        </svg>
        {/* specular highlight */}
        <span className="absolute top-[9%] left-[20%] h-[22%] w-[34%] -rotate-[24deg] rounded-full bg-gradient-to-b from-white/85 to-white/0" />
        <span className="absolute top-[58%] right-[16%] h-[7%] w-[12%] rounded-full bg-white/30 blur-[1px]" />
      </span>
      {/* stand: a cup that holds the ball, a narrow waist, then a wide foot */}
      <svg viewBox="0 0 100 50" width="100%" height="43%" preserveAspectRatio="none" className="absolute bottom-0 left-0 h-[43%] w-full overflow-visible">
        <defs>
          <linearGradient id={`${id}m`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#0f0b17" />
            <stop offset="0.28" stopColor="#3b3150" />
            <stop offset="0.42" stopColor="#6b5a8e" />
            <stop offset="0.6" stopColor="#2a2238" />
            <stop offset="1" stopColor="#0b0810" />
          </linearGradient>
          <linearGradient id={`${id}r`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#c4b5fd" stopOpacity="0" />
            <stop offset="0.4" stopColor="#ddd6fe" stopOpacity="0.9" />
            <stop offset="1" stopColor="#c4b5fd" stopOpacity="0" />
          </linearGradient>
        </defs>
        <ellipse cx="50" cy="48" rx="40" ry="2.6" fill="#000" opacity="0.45" />
        {/* cup and waist */}
        <path d="M23 12 Q50 20 77 12 Q74 22 63 27 L61 33 L39 33 L37 27 Q26 22 23 12 Z" fill={`url(#${id}m)`} />
        {/* foot */}
        <path d="M39 32 L61 32 Q64 37 82 40 Q90 42 89 45 Q88 48 80 48.5 L20 48.5 Q12 48 11 45 Q10 42 18 40 Q36 37 39 32 Z" fill={`url(#${id}m)`} />
        {/* rim light on the cup's lip and the foot's top edge */}
        <path d="M23 12 Q50 20 77 12" fill="none" stroke={`url(#${id}r)`} strokeWidth="1.4" strokeLinecap="round" />
        <path d="M18 40.2 Q36 37.4 39.5 32.5 M60.5 32.5 Q64 37.4 82 40.2" fill="none" stroke={`url(#${id}r)`} strokeWidth="1" strokeLinecap="round" opacity="0.7" />
        <path d="M37.5 27.5 L62.5 27.5" stroke="#c4b5fd" strokeOpacity="0.35" strokeWidth="0.8" />
      </svg>
    </span>
  );
}

function Typing({ slow }: { slow: boolean }) {
  return (
    <div className="flex items-center gap-2 text-[12px] text-ink-3">
      <span className="flex gap-1">
        {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 rounded-full bg-[#a78bfa]" style={{ animation: `rts-dot 1.1s ${i * 0.15}s infinite ease-in-out` }} />)}
      </span>
      {slow ? "Reading every sport's slate…" : "Thinking…"}
    </div>
  );
}

export function Rts() {
  const { hidden, open, busy, msgs, setOpen, setHidden, push, set, clear } = useRts();
  const toast = useUi((u) => u.showToast);
  const [text, setText] = useState("");
  const [slow, setSlow] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // Warm the pool the moment the panel opens, so the first answer is quick.
  useEffect(() => { if (open) getPool().catch(() => {}); }, [open]);
  useEffect(() => { if (open) setTimeout(() => input.current?.focus({ preventScroll: true }), 60); }, [open]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, setOpen]);
  // New replies start at their top, so a tall card reads from the beginning.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const last = el.querySelector<HTMLElement>("[data-msg]:last-of-type");
    if (last && msgs.at(-1)?.from === "rts") el.scrollTo({ top: last.offsetTop - 12, behavior: "smooth" });
    else el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [msgs.length, busy, open]);

  const ask = async (q: string) => {
    const t = q.trim();
    if (!t || useRts.getState().busy) return;
    setText("");
    push({ from: "me", text: t });
    set({ busy: true });
    const timer = setTimeout(() => setSlow(true), 700);
    try {
      const [r] = await Promise.all([answer(t, useRts.getState().ctx), new Promise((res) => setTimeout(res, 380))]);
      const { reply, ctx: next } = r as Awaited<ReturnType<typeof answer>>;
      push({ from: "rts", reply });
      set({ ctx: next });
    } catch {
      push({ from: "rts", reply: { blocks: [{ t: "text", text: "Something went wrong reading the slates. Try again in a moment." }], chips: [] } });
    } finally {
      clearTimeout(timer);
      setSlow(false);
      set({ busy: false });
    }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); ask(text); };
  // On a phone the panel covers the page: get out of the way when a link is followed.
  const onGo = () => { if (window.matchMedia("(max-width: 767px)").matches) setOpen(false); };
  const close = () => { setHidden(true); toast("RTS hidden. Turn it back on in Settings."); };

  if (hidden) return null;
  const lastChips = msgs.at(-1)?.from === "rts" ? msgs.at(-1)?.reply?.chips ?? [] : [];

  return (
    <>
      {!open && (
        <div className="group fixed right-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 md:right-6 md:bottom-6">
          <button onClick={() => setOpen(true)} aria-label="Open RTS, the runthestats assistant" className="anim-rts-float block rounded-full transition-transform hover:scale-105 active:scale-95">
            <Orb size={52} />
          </button>
          {msgs.length > 0 && <span className="pointer-events-none absolute top-0 right-0 h-3 w-3 rounded-full border-2 border-bg bg-accent" />}
          <button onClick={close} aria-label="Hide RTS" className="absolute -top-1.5 -left-1.5 hidden h-5 w-5 items-center justify-center rounded-full border border-line-2 bg-card-3 text-ink-2 group-hover:flex hover:text-ink">
            <X size={11} />
          </button>
        </div>
      )}

      {open && (
        <>
          <div className="anim-fade fixed inset-0 z-[55] bg-[var(--scrim)] md:hidden" onClick={() => setOpen(false)} />
          <section role="dialog" aria-label="RTS assistant"
            className="anim-rts-pop fixed inset-x-0 bottom-0 z-[56] flex h-[88dvh] flex-col overflow-hidden rounded-t-2xl border border-line-2 bg-raised shadow-[0_-20px_60px_-20px_rgb(139_92_246/0.45)] md:inset-x-auto md:right-6 md:bottom-6 md:h-[min(680px,calc(100dvh-48px))] md:w-[420px] md:rounded-2xl">
            <header className="relative flex items-center gap-2.5 border-b border-line px-3.5 py-2.5">
              <span className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#8b5cf6]/18 via-[#8b5cf6]/5 to-transparent" />
              <Orb size={32} still />
              <div className="relative min-w-0 flex-1 leading-tight">
                <div className="text-[15px] font-semibold tracking-tight text-ink">RTS <span className="font-normal text-ink-3">· runthestats AI</span></div>
                <div className="text-[11px] text-ink-3">Every sport, read live</div>
              </div>
              {msgs.length > 0 && <HeadBtn label="New chat" onClick={clear}><RotateCcw size={15} /></HeadBtn>}
              <HeadBtn label="Minimise" onClick={() => setOpen(false)}><Minus size={17} /></HeadBtn>
              <HeadBtn label="Hide RTS" onClick={close}><X size={17} /></HeadBtn>
            </header>

            <div ref={scroller} className="relative flex-1 overflow-y-auto overscroll-contain px-3.5 py-4">
              {!msgs.length && (
                <div className="flex flex-col items-center pt-4 text-center">
                  <Orb size={76} />
                  <h2 className="mt-4 text-xl font-semibold tracking-tight text-ink">What are we looking at?</h2>
                  <p className="mt-1.5 max-w-[300px] text-[13px] leading-relaxed text-ink-2">
                    Multis, 100% legs, hit rates, history against a team, or whether a bet is sus. Across every sport, typos and all.
                  </p>
                  <div className="mt-5 grid w-full grid-cols-2 gap-2">
                    {STARTERS.map((s) => (
                      <button key={s} onClick={() => ask(s)} className="rounded-xl border border-line bg-card px-3 py-2.5 text-left text-[12px] leading-snug text-ink-2 transition-colors hover:border-[#8b5cf6]/50 hover:text-ink">
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="space-y-4">
                {msgs.map((m) => (
                  <div key={m.id} data-msg className={cn("anim-rise", m.from === "me" && "flex justify-end")}>
                    {m.from === "me" ? (
                      <div className="max-w-[82%] rounded-2xl rounded-br-md bg-[#7c3aed] px-3.5 py-2 text-[13px] text-white">{m.text}</div>
                    ) : (
                      <div className="space-y-2.5">{m.reply?.blocks.map((b, i) => <BlockView key={i} b={b} ask={ask} onGo={onGo} />)}</div>
                    )}
                  </div>
                ))}
                {busy && <Typing slow={slow} />}
              </div>
            </div>

            <div className="border-t border-line bg-raised px-3 pt-2 pb-[calc(10px+env(safe-area-inset-bottom))]">
              {lastChips.length > 0 && !busy && (
                <div className="-mx-3 mb-2 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]">
                  {lastChips.map((c) => (
                    <button key={c} onClick={() => ask(c)} className="shrink-0 rounded-full border border-[#8b5cf6]/35 bg-[#8b5cf6]/10 px-3 py-1.5 text-[12px] whitespace-nowrap text-[#cbb8ff] hover:bg-[#8b5cf6]/20">
                      {c}
                    </button>
                  ))}
                </div>
              )}
              <form onSubmit={submit} className="flex items-center gap-2 rounded-xl border border-line-2 bg-card px-2 py-1.5 focus-within:border-[#8b5cf6]/60">
                <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about any game, player or multi" aria-label="Message RTS"
                  className="min-w-0 flex-1 bg-transparent px-1.5 py-1 text-[16px] text-ink outline-none placeholder:text-ink-3 md:text-[14px]" />
                <button type="submit" disabled={!text.trim() || busy} aria-label="Send"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#8b5cf6] text-white transition-opacity disabled:opacity-30">
                  <ArrowUp size={16} />
                </button>
              </form>
              <p className="mt-1.5 text-center text-[10px] text-ink-3">Model reads, not tips. Gamble responsibly. 18+</p>
            </div>
          </section>
        </>
      )}
    </>
  );
}

function HeadBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className="relative inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-2 hover:bg-card-2 hover:text-ink">
      {children}
    </button>
  );
}
