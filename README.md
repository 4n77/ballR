# ballR

Player props research for NBA, on real data. Built so NFL, tennis, soccer, AFL and more can plug in later without a rebuild.

Research only. ballR does not place bets.

Live site: https://4n77.github.io/ballr/

## Data

Everything comes from the [Bzzoiro Basketball API](https://sports.bzzoiro.com/): this season's games, every box score, rosters, standings and bookmaker prices for each game.

`scripts/build-data.mjs` runs server-side, fetches that data and writes one snapshot file, `public/data/nba.json`. The browser only loads that file, so the API key never reaches client code. The GitHub Action in `.github/workflows/publish.yml` runs it every three hours with the `BZZ_API_KEY` repository secret, builds the site and publishes it to the `gh-pages` branch.

What is derived from the box scores:

- Hit rates (L5, L10, L20, season) and game logs for every player.
- Defence against position (G, F, C): what each team allows per game, ranked over the season, last 10 and last 5.
- Pace and points allowed ranks, rest days, recent results, recent rotation.
- Rotation players missing from recent box scores, and teammates' usage in games they missed.
- Shooting splits, league rankings, and same-position players against the same opponent.

What the source does not have, and how the app handles it:

- **Player prop lines and prices.** Lines are model lines: the half point near recent form that splits the last 20 games most evenly. Prices are the model's fair odds, with no margin. Both are labelled. Game markets (head to head, line, total) are real bookmaker prices.
- **Injury reports.** Not shown. The app shows who is missing from recent box scores instead.
- **Shot locations and play types.** Not shown.
- **Quarter and half stats.** Those markets are left out.

## Run it

```bash
npm install
BZZ_API_KEY=your_key npm run data   # writes public/data/nba.json
npm run dev
```

Never put the key in client code or a `VITE_` variable. Anything prefixed `VITE_` ships to the browser.

## Structure

```
scripts/build-data.mjs     server-side snapshot builder
src/
  data/
    types.ts               sport-agnostic domain types
    sports.ts              sport registry (live / coming soon)
    adapters/types.ts      SportAdapter contract the UI talks to
    adapters/index.ts      register adapters here
    adapters/nba/          markets, teams, snapshot adapter (all derivations)
    hooks.ts               useSlate, useMarkets, useHeadline, useAsync
  store/                   zustand stores (settings, markets, favourites, slip, feed)
  components/              UI primitives, Sheet, Tabs
  features/                home, feed, player (7 sections), favourites, slip, search, settings
  layout/                  app shell, header, bottom nav, sport picker
  styles/index.css         design tokens (both themes), type scale, motion
```

### Adding a sport

1. Create `src/data/adapters/<sport>/` implementing `SportAdapter`.
2. Register it in `src/data/adapters/index.ts`.
3. Set its `status` to `"live"` in `src/data/sports.ts`.

## Font

The public site uses [Sora](https://github.com/sora-xor/sora-font) (SIL Open Font License) at ExtraBold, everywhere.

The design font, Reflow Sans, is licensed for personal use only, so it is not in this repo or on the public site. If you have the file, put it at `public/fonts/ReflowSans.ttf` and local builds use it, with Sora filling any glyph it lacks (for example the ć in Jokić).
