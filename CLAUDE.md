# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

A **Decky Loader** plugin for the Steam Deck that shows live weather from a **Windguru** station
(default: #554, Istanbul · Harbiye) in the Quick Access Menu. TypeScript/React frontend + Python
backend, scaffolded from the official decky-plugin-template.

## Commands

```bash
pnpm install        # install JS deps (uses pnpm; corepack enable pnpm if missing)
pnpm run build      # bundle frontend -> dist/index.js (rollup via @decky/rollup)
pnpm run watch      # rebuild on change
```

There is no automated test suite. Validate manually:
- Backend: stub the `decky` module and call `main._build_weather()` to confirm a live fetch parses.
- Units: spot-check `src/units.ts` conversions and `cardinal()` (e.g. 145° → "SE").
- On device: load via Decky Developer Mode → "Install Plugin from ZIP".

## Architecture

- **`main.py`** — `class Plugin` (Decky backend). `get_weather(force)` fetches Windguru +
  Open-Meteo on a 60 s cache; `get_settings` / `set_settings` persist a small JSON file in
  `DECKY_PLUGIN_SETTINGS_DIR`. Standard library only — no pip dependencies.
- **`src/index.tsx`** — the QAM panel: Temp/Wind toggle, big readout, SVG wind compass, options
  dropdowns. Talks to the backend via `callable(...)` from `@decky/api`.
- **`src/units.ts`** — temperature/wind conversions + 16-point cardinal from degrees.
- **`src/weatherIcons.tsx`** — Open-Meteo WMO `weather_code` (+ `is_day`) → react-icons + label.

## Important gotcha

Windguru's public `iapi.php` endpoint needs **no password** but requires a matching `Referer`
header (`https://www.windguru.cz/station/<id>`). Browser `fetch` **cannot** set `Referer`, so the
request **must** stay in the Python backend (`main.py`). Don't move it to the frontend.

Windguru gives temperature/wind/humidity/pressure but **no sky condition** — the sunny/cloudy/rain
icon comes from Open-Meteo by the station's lat/lon. Both are best-effort; Open-Meteo failures must
not hide the wind/temp data.

Units from Windguru: temperature **°C**, wind **knots**, direction **degrees** (0=N, 90=E).

## Working agreement

- **Commit after each meaningful change.** Keep `README.md` in sync when features/behavior change,
  and commit that too.
- Only publish a GitHub release when the user explicitly says **"release"** (bump version in both
  `package.json` and `plugin.json`, build, zip the distributable, `gh release create vX.Y.Z`).
- Remote: `https://github.com/kbirand/WindguruSteamdeck.git`. Push/release needs `gh` authenticated.
