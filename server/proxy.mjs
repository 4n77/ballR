/*
 * Minimal server-side proxy for the Bzzoiro Sports API.
 * The API key is read from the BZZ_API_KEY environment variable and never reaches the browser.
 *
 *   BZZ_API_KEY=... node server/proxy.mjs      (listens on :8787)
 *
 * The Vite dev server forwards /api/* here. In production, run this (or the same logic as a
 * serverless function) next to the static build and set BZZ_API_KEY in the host's secret store.
 */
import http from "node:http";

const PORT = Number(process.env.PORT ?? 8787);
const KEY = process.env.BZZ_API_KEY;
const UPSTREAM = "https://sports.bzzoiro.com";
const TTL_MS = 60_000;
const cache = new Map();

if (!KEY) console.warn("[proxy] BZZ_API_KEY is not set: upstream will answer 401.");

http
  .createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://local");
    if (req.method !== "GET" || !url.pathname.startsWith("/api/bzz/")) {
      res.writeHead(404, { "content-type": "application/json" });
      return res.end(JSON.stringify({ error: "not found" }));
    }
    const target = UPSTREAM + url.pathname.replace(/^\/api\/bzz/, "") + url.search;
    const hit = cache.get(target);
    if (hit && Date.now() - hit.at < TTL_MS) {
      res.writeHead(hit.status, { "content-type": "application/json", "x-cache": "hit" });
      return res.end(hit.body);
    }
    try {
      const upstream = await fetch(target, { headers: KEY ? { Authorization: `Token ${KEY}` } : {} });
      const body = await upstream.text();
      if (upstream.ok) cache.set(target, { at: Date.now(), status: upstream.status, body });
      res.writeHead(upstream.status, { "content-type": "application/json" });
      res.end(body);
    } catch (err) {
      res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "upstream unreachable", detail: String(err) }));
    }
  })
  .listen(PORT, () => console.log(`[proxy] http://localhost:${PORT}/api/bzz/ -> ${UPSTREAM}`));
