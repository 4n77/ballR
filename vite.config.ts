import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SPLASH_CSS, SPLASH_HTML } from "./src/layout/splash";

// Reflow Sans is licensed for personal use only, so it is not in the repo or the public site.
// If you have the file locally (public/fonts/ReflowSans.ttf) the app uses it; otherwise Sora (OFL).
const localFont = existsSync(fileURLToPath(new URL("./public/fonts/ReflowSans.ttf", import.meta.url)));

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    tailwindcss(),
    // The boot splash goes straight into the page, so it is on screen before the app's script loads.
    { name: "splash", transformIndexHtml: (html) => html.replace("</head>", `<style>${SPLASH_CSS}</style></head>`).replace("<body>", `<body>${SPLASH_HTML}`) },
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  define: { __LOCAL_FONT__: JSON.stringify(localFont) },
});
