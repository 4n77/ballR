import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Reflow Sans is licensed for personal use only, so it is not in the repo or the public site.
// If you have the file locally (public/fonts/ReflowSans.ttf) the app uses it; otherwise Sora (OFL).
const localFont = existsSync(fileURLToPath(new URL("./public/fonts/ReflowSans.ttf", import.meta.url)));

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  define: { __LOCAL_FONT__: JSON.stringify(localFont) },
});
