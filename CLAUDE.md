# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

An **Elgato Stream Deck** plugin (NOT a Valve Steam Deck / Decky plugin — despite the repo name)
that shows live weather from a **Windguru** station on the keys. TypeScript Node plugin built on
`@elgato/streamdeck`, bundled with Rollup into a single ES module that the Stream Deck app runs as a
child process. Modeled on the sibling project `StocKB`.

## Commands

```bash
npm install                                            # dependencies
npm run icons                                          # regenerate placeholder PNG icons
npm run build                                          # bundle -> com.koraybirand.windguru.sdPlugin/bin/plugin.js
npm run watch                                          # rebuild on change
npx @elgato/cli validate com.koraybirand.windguru.sdPlugin   # validate manifest before packaging
npx @elgato/cli pack com.koraybirand.windguru.sdPlugin --force  # produce *.streamDeckPlugin
npx @elgato/cli link com.koraybirand.windguru.sdPlugin       # symlink into the Stream Deck Plugins dir (dev install)
```

There is no unit-test suite. Validate manually:
- `npm run build` then rasterize a render: a standalone mirror of the SVG renderers fed with live
  data, converted via `qlmanage -t -s 288 -o /tmp <file>.svg`, is the quickest visual check.
- Confirm the live process: `pgrep -fl "windguru.sdPlugin/bin/plugin.js"`.

## Reload after a change

The `.sdPlugin` folder is symlinked into `~/Library/Application Support/com.elgato.StreamDeck/Plugins/`,
so a fresh `npm run build` is already in place. To reload **without** restarting the whole app, kill
the plugin's node process — the app auto-respawns it with the new `bin/plugin.js`:

```bash
pkill -f "windguru.sdPlugin/bin/plugin.js"
```

Full app relaunch fallback:
`pkill -f "Elgato Stream Deck.app/Contents/MacOS/Stream Deck"; open -a "Elgato Stream Deck"`.

## Architecture

- **`src/plugin.ts`** — entry point. Sets log level, registers the single action, `connect()`.
- **`src/actions/weather.ts`** — the `Weather` action (`com.koraybirand.windguru.weather`).
  - Per-key settings: `metric` (temp|wind), `stationId`, `label`, `tempUnit`, `windUnit`, `lat`/`lon`
    (icon only), `interval`, `bgColor`.
  - Per-key refresh timer (`onWillAppear` → start, `onWillDisappear` → clear, `onDidReceiveSettings`
    → restart, `onKeyDown` → manual refresh).
  - Fetches Windguru (`iapi.php`, cached 60 s) + Open-Meteo (cached 10 min), coalesced across keys.
  - Renders a **144×144 SVG** to a base64 data URI and calls `action.setImage(...)`. Two renderers:
    `renderTemp` (big value + sky icon + label) and `renderWind` (compass + speed + cardinal/deg/gust).
- **`com.koraybirand.windguru.sdPlugin/`** — deployed plugin: `manifest.json` (Version is the 4-part
  Stream Deck version), `ui/weather.html` (Property Inspector, `sdpi-components`), `bin/plugin.js`
  (generated, gitignored), `imgs/` (placeholders from `gen-icons.mjs`).

## Important gotchas

- Windguru's public `iapi.php` needs **no password** but requires a matching `Referer` header
  (`https://www.windguru.cz/station/<id>`). Node `fetch` can set it; keep the fetch in the plugin.
- Windguru gives temperature/wind/humidity/pressure but **no sky condition** — the icon comes from
  Open-Meteo by lat/lon. Open-Meteo failures must not hide the wind/temp data (best-effort).
- Units from Windguru: temperature **°C**, wind **knots**, direction **degrees** (0=N, 90=E).
- The repo is named `WindguruSteamdeck` for historical reasons; this is a **Stream Deck** plugin.

## Working agreement

- **Commit after each meaningful change.** Keep `README.md` in sync when features/behavior change.
- Only publish a GitHub release when the user explicitly says **"release"** (bump `Version` in
  `manifest.json` + `version` in `package.json`, `npm run build`, `npx @elgato/cli pack`, then
  `gh release create vX.Y.Z <file>.streamDeckPlugin`). Push/release needs `gh` authenticated.
- Remote: `https://github.com/kbirand/WindguruSteamdeck.git`.
