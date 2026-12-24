import { RTS_PATH, RTS_TRANSFORM, WORD_RUNTHE, WORD_STATS, WORD_TRANSFORM, WORD_VIEWBOX } from "./logoPaths";

/**
 * Boot splash for phones, written into index.html at build time so it shows before any script runs.
 * The full mark fades up, the wordmark fades in beneath it (opacity only: moving thin text by
 * fractions of a pixel shimmers on phones), then the wordmark drops away and the
 * mark shrinks and glides into the header logo as the background lifts, handing straight over to
 * the app. All of it is CSS transform and opacity on a fixed timeline, so the compositor runs it
 * smoothly and on time while the app's script is still busy.
 *
 * The mark (84px, centred 14px above the middle) flies to the header logo (28px, so a third),
 * whose centre AppShell writes into --sp-x / --sp-y once the header has rendered.
 */
const OUT = "cubic-bezier(.16,1,.3,1)"; // settles
const MOVE = "cubic-bezier(.65,0,.25,1)"; // travels
export const SPLASH_CSS = `
#splash{position:fixed;inset:0;z-index:2147483647;pointer-events:none}
#splash.sp-go{animation:sp-gone .2s linear 2.4s forwards}
#splash .sp-bg{position:absolute;inset:0;background:#000}
#splash.sp-go .sp-bg{animation:sp-fade .4s ease 2s forwards}
[data-theme=light] #splash .sp-bg{background:#f4f4f1}
@media (min-width:768px){#splash{display:none}}
#splash .sp-fly{position:absolute;left:50%;top:50%;width:84px;height:84px;margin:-56px 0 0 -42px;will-change:transform}
#splash.sp-go .sp-fly{animation:sp-fly .7s ${MOVE} 1.6s forwards}
#splash .sp-mark{width:100%;height:100%;opacity:0;transform:scale(.92);will-change:transform,opacity}
#splash.sp-go .sp-mark{animation:sp-in .9s ${OUT} .05s forwards}
#splash .sp-mark svg{display:block;width:100%;height:100%}
#splash .sp-word{position:absolute;left:0;right:0;top:calc(50% + 50px);display:flex;justify-content:center;opacity:0;transform:translateZ(0);backface-visibility:hidden;will-change:opacity}
#splash.sp-go .sp-word{animation:sp-show .6s ease-out .45s forwards,sp-fade .3s ease 1.45s forwards}
#splash .sp-word svg{display:block;height:15px;width:auto}
#splash .sp-r{fill:#f2f2f0}#splash .sp-s{fill:#c6ef5a}
[data-theme=light] #splash .sp-r{fill:#0b0b0b}[data-theme=light] #splash .sp-s{fill:#46a80a}
@keyframes sp-in{to{opacity:1;transform:none}}
@keyframes sp-show{to{opacity:1}}
@keyframes sp-fade{from{opacity:1}to{opacity:0}}
@keyframes sp-fly{to{transform:translate3d(var(--sp-x,-5.5px),calc(var(--sp-y,28px) + 14px - 50vh),0) scale(.3333)}}
@supports (height:1dvh){@keyframes sp-fly{to{transform:translate3d(var(--sp-x,-5.5px),calc(var(--sp-y,28px) + 14px - 50dvh),0) scale(.3333)}}}
@keyframes sp-gone{to{opacity:0;visibility:hidden}}
@media (prefers-reduced-motion:reduce){#splash.sp-go .sp-mark,#splash.sp-go .sp-word,#splash.sp-go .sp-fly,#splash.sp-go .sp-bg,#splash .sp-mark,#splash .sp-word{animation:none;opacity:1;transform:none}#splash.sp-go{animation:sp-gone .3s linear .8s forwards}}
`.replace(/\n/g, "");

export const SPLASH_HTML = `<div id="splash" aria-hidden="true"><div class="sp-bg"></div>` +
  `<div class="sp-fly"><div class="sp-mark"><svg viewBox="0 0 1254 1254"><rect width="1254" height="1254" rx="260" fill="#c6ef5a"/>` +
  `<g transform="${RTS_TRANSFORM}"><path d="${RTS_PATH}" fill="#0b0b0b"/></g></svg></div></div>` +
  `<div class="sp-word"><svg viewBox="${WORD_VIEWBOX}"><g transform="${WORD_TRANSFORM}"><path class="sp-r" d="${WORD_RUNTHE}"/><path class="sp-s" d="${WORD_STATS}"/></g></svg></div>` +
  `</div>` +
  // Start only once the splash has been painted in its first frame, so no part of the intro is lost
  // while the phone is still fetching the stylesheet and the app's script.
  `<script>requestAnimationFrame(function(){requestAnimationFrame(function(){var s=document.getElementById("splash");s&&s.classList.add("sp-go")})})</script>`;
