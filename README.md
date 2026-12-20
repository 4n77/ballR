# ballR

Player props research for NBA. Built so NFL, tennis, soccer, AFL and more can plug in later without a rebuild.

Research and tracking only. ballR does not place bets.

## Run it

```bash
npm install
cp "/path/to/Reflow Sans DEMO.ttf" public/fonts/ReflowSans.ttf   # see public/fonts/README.md
npm run dev
```

The app runs on seeded sample data by default. Every screen is populated. Team names are real; players and numbers are generated.

## Live data (Bzzoiro Sports API)

The API key stays server-side. The browser calls `/api/bzz/...` and `server/proxy.mjs` adds the `Authorization: Token ...` header from an environment variable.

```bash
# terminal 1
BZZ_API_KEY=your_key npm run proxy
# terminal 2
VITE_DATA_SOURCE=api npm run dev
```

- Never put the key in client code or a `VITE_` variable. Anything prefixed `VITE_` ships to the browser.
- A GitHub Actions secret is only readable inside workflows. For a deployed app, set `BZZ_API_KEY` in your host's secret store and run the proxy (or the same logic as a serverless function) next to the static build.
- The API has games, players, game logs and game-level odds, but no player prop lines. In API mode, lines are model lines from each player's recent games and show as "Model line". Defence ranks, shot zones, play types, depth charts and injuries still come from the sample model until a source is added for each.

## Structure

```
src/
  data/
    types.ts              sport-agnostic domain types
    sports.ts             sport registry (live / coming soon)
    adapters/types.ts     SportAdapter contract the UI talks to
    adapters/index.ts     register adapters here
    adapters/nba/         markets, teams, sample model, API source
    hooks.ts              useSlate, useMarkets, useHeadline, useAsync
  store/                  zustand stores (settings, markets, favourites, slip, feed)
  components/             UI primitives, Sheet, Tabs
  features/               home, feed, player (7 sections), favourites, slip, search, settings
  layout/                 app shell, header, bottom nav, sport picker
  styles/index.css        design tokens (both themes), type scale, motion
server/proxy.mjs          server-side API proxy
```

### Adding a sport

1. Create `src/data/adapters/<sport>/` implementing `SportAdapter` (markets, positions, stats, data methods).
2. Register it in `src/data/adapters/index.ts`.
3. Set its `status` to `"live"` in `src/data/sports.ts`.

## Font

One typeface everywhere: Reflow Sans (ExtraBold). It is the only weight in the file, so hierarchy comes from size, colour and tracking. It has no tabular-figures feature, so `<Num>` puts each digit in a fixed-width cell. Its ellipsis and en dash glyphs are placeholders, so truncated text clips.

The demo licence is personal use only and does not allow publishing the file, so it is not in this repo. Buy a commercial licence before any commercial use.
