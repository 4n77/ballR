import { RTS_PATH, RTS_TRANSFORM, WORD_RUNTHE, WORD_STATS, WORD_TRANSFORM, WORD_VIEWBOX } from "./logoPaths";

/**
 * Boot splash, written into index.html at build time so it shows before any script runs.
 * The lime tile settles in, a slanted sweep uncovers the rts letters left to right, the wordmark
 * rises underneath, then main.tsx fades it into the app once the animation has finished.
 * Only transform and opacity animate, on plain boxes, so the phone's compositor runs it smoothly
 * even while the app's script is still loading.
 */
export const SPLASH_CSS = `
#splash{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#000;transition:opacity .55s ease,visibility .55s;animation:sp-gone .4s 8s forwards}
[data-theme=light] #splash{background:#f4f4f1}
#splash .sp-in{display:flex;flex-direction:column;align-items:center;gap:22px;transition:transform .55s cubic-bezier(.4,0,.2,1);will-change:transform}
#splash .sp-mark{position:relative;width:96px;height:96px;opacity:0;transform:scale(.88);will-change:transform,opacity;animation:sp-pop .7s cubic-bezier(.2,.8,.2,1) .15s forwards}
#splash .sp-mark svg{display:block;width:100%;height:100%}
#splash .sp-clip{position:absolute;left:8%;top:31%;width:84%;height:40%;overflow:hidden}
#splash .sp-cover{position:absolute;top:-30%;bottom:-30%;left:-20%;width:140%;background:#c6ef5a;transform:translate3d(0,0,0) skewX(-14deg);will-change:transform;animation:sp-sweep .95s cubic-bezier(.5,0,.25,1) .7s forwards}
#splash .sp-word{opacity:0;transform:translate3d(0,10px,0);will-change:transform,opacity;animation:sp-up .6s cubic-bezier(.2,.8,.2,1) 1.5s forwards}
#splash .sp-word svg{display:block;height:19px;width:auto}
#splash .sp-r{fill:#f2f2f0}#splash .sp-s{fill:#c6ef5a}
[data-theme=light] #splash .sp-r{fill:#0b0b0b}[data-theme=light] #splash .sp-s{fill:#46a80a}
#splash.sp-out{opacity:0;visibility:hidden}#splash.sp-out .sp-in{transform:scale(1.06)}
@keyframes sp-pop{to{opacity:1;transform:none}}
@keyframes sp-sweep{to{transform:translate3d(105%,0,0) skewX(-14deg)}}
@keyframes sp-up{to{opacity:1;transform:none}}
@keyframes sp-gone{to{opacity:0;visibility:hidden}}
@media (prefers-reduced-motion:reduce){#splash .sp-mark,#splash .sp-word{animation:none;opacity:1;transform:none}#splash .sp-cover{display:none}}
`.replace(/\n/g, "");

export const SPLASH_HTML = `<div id="splash" aria-hidden="true"><div class="sp-in">` +
  `<div class="sp-mark"><svg viewBox="0 0 1254 1254"><rect width="1254" height="1254" rx="260" fill="#c6ef5a"/>` +
  `<g transform="${RTS_TRANSFORM}"><path d="${RTS_PATH}" fill="#0b0b0b"/></g></svg>` +
  `<div class="sp-clip"><div class="sp-cover"></div></div></div>` +
  `<div class="sp-word"><svg viewBox="${WORD_VIEWBOX}"><g transform="${WORD_TRANSFORM}"><path class="sp-r" d="${WORD_RUNTHE}"/><path class="sp-s" d="${WORD_STATS}"/></g></svg></div>` +
  `</div></div>`;
