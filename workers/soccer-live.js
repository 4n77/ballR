// ballR live soccer relay: a Cloudflare Worker that holds the Bzzoiro key as a secret and passes
// on only the live endpoints the site needs, cached for 20 seconds. The key never reaches the browser.
//
// Deploy: Cloudflare dashboard > Workers > Create > paste this file > Deploy. Then Settings >
// Variables and secrets > add a Secret named BZZ_API_KEY with the Bzzoiro key.
//
// Routes (GET):
//   /live              matches in their live window
//   /event/:id         one match: score and minute, incidents, live stats, live odds
//   /next-goal/:id     the feed's next-goal read, where the plan includes it

const API = "https://sports.bzzoiro.com/api/v2";
const ORIGINS = ["https://4n77.github.io", "http://localhost:4173", "http://localhost:5173"];
const TTL = 20;

export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get("Origin") ?? "";
    const cors = {
      "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : ORIGINS[0],
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      Vary: "Origin",
    };
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.method !== "GET") return new Response("Method not allowed", { status: 405, headers: cors });
    if (!env.BZZ_API_KEY) return json({ error: "BZZ_API_KEY secret is not set" }, 500, cors);

    const url = new URL(req.url);
    const cache = caches.default;
    const key = new Request(url.origin + url.pathname, { method: "GET" });
    const hit = await cache.match(key);
    if (hit) return withCors(hit, cors);

    const get = async (path) => {
      const r = await fetch(API + path, { headers: { Authorization: `Token ${env.BZZ_API_KEY}` } });
      return r.ok ? r.json() : null;
    };

    let body;
    let m;
    if (url.pathname === "/live") {
      body = await get("/events/live/?limit=100");
    } else if ((m = url.pathname.match(/^\/event\/(\d{1,9})$/))) {
      const id = m[1];
      const [event, incidents, stats, odds] = await Promise.all([
        get(`/events/${id}/`),
        get(`/events/${id}/incidents/`),
        get(`/events/${id}/stats/`),
        get(`/odds/?event_id=${id}&is_live=true&limit=500`),
      ]);
      if (stats) delete stats.average_positions;
      body = { event, incidents, stats, odds: odds?.results ?? [] };
    } else if ((m = url.pathname.match(/^\/next-goal\/(\d{1,9})$/))) {
      body = await get(`/next-goal/${m[1]}/`);
    } else {
      return json({ error: "Not found" }, 404, cors);
    }

    const res = json(body ?? { error: "Upstream unavailable" }, body ? 200 : 502, { "Cache-Control": `public, max-age=${TTL}` });
    if (body) ctx.waitUntil(cache.put(key, res.clone()));
    return withCors(res, cors);
  },
};

const json = (x, status, headers) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json", ...headers } });
function withCors(res, cors) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(cors)) r.headers.set(k, v);
  return r;
}
