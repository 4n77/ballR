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

// Boot splash (index.html) plays and fades out by itself in CSS; take it out of the page once it has gone.
// On wider screens CSS hides it, so it goes straight away.
const splash = document.getElementById("splash");
if (splash) {
  if (getComputedStyle(splash).display === "none") splash.remove();
  else {
    // Normally started by the inline script in index.html after its first frame; this is only a backstop.
    window.setTimeout(() => splash.classList.add("sp-go"), 400);
    splash.addEventListener("animationend", (e) => { if (e.target === splash) splash.remove(); });
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
