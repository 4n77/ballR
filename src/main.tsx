import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/sora/latin-800.css";
import "@fontsource/sora/latin-ext-800.css";
import App from "./App";
import "./styles/index.css";

// Personal-use font, only present on machines that have the file. Sora fills any glyph it lacks.
if (__LOCAL_FONT__) {
  const style = document.createElement("style");
  style.textContent = `@font-face{font-family:"Reflow Sans";src:url("${import.meta.env.BASE_URL}fonts/ReflowSans.ttf") format("truetype");font-weight:100 900;font-display:swap}`;
  document.head.appendChild(style);
}

// Boot splash (index.html): wait for its last step (the wordmark) to finish, hold a beat, then fade into the app.
// Timed off the animation itself, so a slow connection never cuts it short.
const splash = document.getElementById("splash");
if (splash) {
  const out = () => {
    splash.classList.add("sp-out");
    window.setTimeout(() => splash.remove(), 650);
  };
  const last = splash.querySelector<HTMLElement>(".sp-word")?.getAnimations?.()[0];
  if (last) last.finished.then(() => window.setTimeout(out, 300), out);
  else window.setTimeout(out, 2700);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
