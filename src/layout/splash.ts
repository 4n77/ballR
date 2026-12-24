import { RTS_PATH, RTS_TRANSFORM, WORD_RUNTHE, WORD_STATS, WORD_TRANSFORM, WORD_VIEWBOX } from "./logoPaths";

/**
 * Boot splash for phones, written into index.html at build time so it shows before any script runs.
 * Restrained on purpose: the tile settles in, the rts letters rise into it from behind a clean edge,
 * the wordmark follows the same way, then at 2s the whole thing eases out into the app.
 * Everything, the exit included, is CSS transform and opacity, so the compositor runs it on time
 * even while the app's script keeps the main thread busy.
 */
const EASE = "cubic-bezier(.22,1,.36,1)";
export const SPLASH_CSS = `
#splash{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#000;pointer-events:none;animation:sp-gone .5s ease 2s forwards}
[data-theme=light] #splash{background:#f4f4f1}
@media (min-width:768px){#splash{display:none}}
#splash .sp-in{display:flex;flex-direction:column;align-items:center;gap:18px;will-change:transform;animation:sp-shrink .6s ${EASE} 2s forwards}
#splash .sp-mark{position:relative;width:84px;height:84px;opacity:0;transform:scale(.94);will-change:transform,opacity;animation:sp-in .7s ${EASE} .1s forwards}
#splash .sp-mark svg{display:block;width:100%;height:100%}
#splash .sp-lclip{position:absolute;left:0;top:30%;width:100%;height:42%;overflow:hidden}
#splash .sp-letters{position:absolute;left:0;top:-71.43%;width:100%;height:238.1%;transform:translate3d(0,45%,0);will-change:transform;animation:sp-rise .8s ${EASE} .4s forwards}
#splash .sp-wclip{overflow:hidden;padding:0 2px}
#splash .sp-word{transform:translate3d(0,105%,0);will-change:transform;animation:sp-rise .8s ${EASE} .75s forwards}
#splash .sp-word svg{display:block;height:15px;width:auto}
#splash .sp-r{fill:#f2f2f0}#splash .sp-s{fill:#c6ef5a}
[data-theme=light] #splash .sp-r{fill:#0b0b0b}[data-theme=light] #splash .sp-s{fill:#46a80a}
@keyframes sp-in{to{opacity:1;transform:none}}
@keyframes sp-rise{to{transform:none}}
@keyframes sp-shrink{to{transform:scale(.97)}}
@keyframes sp-gone{to{opacity:0;visibility:hidden}}
@media (prefers-reduced-motion:reduce){#splash .sp-mark,#splash .sp-letters,#splash .sp-word,#splash .sp-in{animation:none;opacity:1;transform:none}#splash{animation-delay:.8s}}
`.replace(/\n/g, "");

export const SPLASH_HTML = `<div id="splash" aria-hidden="true"><div class="sp-in">` +
  `<div class="sp-mark"><svg viewBox="0 0 1254 1254"><rect width="1254" height="1254" rx="260" fill="#c6ef5a"/></svg>` +
  `<div class="sp-lclip"><div class="sp-letters"><svg viewBox="0 0 1254 1254"><g transform="${RTS_TRANSFORM}"><path d="${RTS_PATH}" fill="#0b0b0b"/></g></svg></div></div></div>` +
  `<div class="sp-wclip"><div class="sp-word"><svg viewBox="${WORD_VIEWBOX}"><g transform="${WORD_TRANSFORM}"><path class="sp-r" d="${WORD_RUNTHE}"/><path class="sp-s" d="${WORD_STATS}"/></g></svg></div></div>` +
  `</div></div>`;
