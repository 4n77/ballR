import { RTS_PATH, RTS_TRANSFORM, WORD_RUNTHE, WORD_STATS, WORD_TRANSFORM, WORD_VIEWBOX } from "./logoPaths";

/**
 * Boot splash, written into index.html at build time so it shows before any script runs.
 * The lime tile settles in, a brush paints the rts letters left to right, the wordmark rises
 * underneath, then main.tsx fades the whole thing into the app.
 */
export const SPLASH_CSS = `
#splash{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#000;transition:opacity .5s ease,visibility .5s;animation:sp-gone .4s 7s forwards}
[data-theme=light] #splash{background:#f4f4f1}
#splash .sp-in{display:flex;flex-direction:column;align-items:center;gap:20px;transition:transform .5s cubic-bezier(.4,0,.2,1)}
#splash .sp-mark{width:92px;height:92px;opacity:0;transform:scale(.9);animation:sp-pop .6s cubic-bezier(.2,.8,.2,1) .1s forwards}
#splash .sp-tile{fill:#c6ef5a}
#splash .sp-brush{stroke-dasharray:100;stroke-dashoffset:100;animation:sp-paint .85s cubic-bezier(.45,.05,.3,1) .5s forwards}
#splash .sp-word{display:block;height:19px;width:auto;opacity:0;transform:translateY(8px);animation:sp-up .55s cubic-bezier(.2,.8,.2,1) 1.1s forwards}
#splash .sp-r{fill:#f2f2f0}#splash .sp-s{fill:#c6ef5a}
[data-theme=light] #splash .sp-r{fill:#0b0b0b}[data-theme=light] #splash .sp-s{fill:#46a80a}
#splash.sp-out{opacity:0;visibility:hidden}#splash.sp-out .sp-in{transform:scale(1.06)}
@keyframes sp-pop{to{opacity:1;transform:none}}
@keyframes sp-paint{to{stroke-dashoffset:0}}
@keyframes sp-up{to{opacity:1;transform:none}}
@keyframes sp-gone{to{opacity:0;visibility:hidden}}
@media (prefers-reduced-motion:reduce){#splash .sp-mark,#splash .sp-word{animation:none;opacity:1;transform:none}#splash .sp-brush{animation:none;stroke-dashoffset:0}}
`.replace(/\n/g, "");

export const SPLASH_HTML = `<div id="splash" aria-hidden="true"><div class="sp-in">` +
  `<svg class="sp-mark" viewBox="0 0 1254 1254"><defs><mask id="sp-m" maskUnits="userSpaceOnUse" x="0" y="0" width="1254" height="1254">` +
  `<path class="sp-brush" d="M-150 638H1130" pathLength="100" fill="none" stroke="#fff" stroke-width="540" stroke-linecap="round"/></mask></defs>` +
  `<rect class="sp-tile" width="1254" height="1254" rx="260"/>` +
  `<g mask="url(#sp-m)"><g transform="${RTS_TRANSFORM}"><path d="${RTS_PATH}" fill="#0b0b0b"/></g></g></svg>` +
  `<svg class="sp-word" viewBox="${WORD_VIEWBOX}"><g transform="${WORD_TRANSFORM}"><path class="sp-r" d="${WORD_RUNTHE}"/><path class="sp-s" d="${WORD_STATS}"/></g></svg>` +
  `</div></div>`;
