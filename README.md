# Windguru for Steam Deck

A [Decky Loader](https://decky.xyz/) plugin that shows **live weather** from a
[Windguru](https://www.windguru.cz/) station right in the Steam Deck Quick Access Menu.

Built for station **#554 — _Istanbul · Harbiye_**, with a modern card layout, a wind‑direction
compass, sky‑condition icons, and switchable units.

<p align="center">
  <!-- Add screenshots to assets/ and reference them here -->
  <em>Screenshots coming soon — drop PNGs into <code>assets/</code> and link them here.</em>
</p>

## Features

- 🌡️ **Temperature** view — large readout with a real sky‑condition icon (sunny / cloudy / rain /
  storm / snow / fog), plus humidity and pressure when the station reports them.
- 🧭 **Wind** view — average speed, **gust** and **lull**, with an animated **compass** showing the
  exact bearing, the 16‑point cardinal (N, NNE, …) and the raw degrees.
- 🔀 One‑tap **Temp / Wind** toggle.
- ⚙️ Options: **°C / °F**, wind in **km/h / mph / knots**, and a default view — all persisted.
- 🔄 Auto‑refresh every 60 s (with a manual refresh button) and a "last updated" indicator.

## How it gets the data

The Windguru station observations come from the public endpoint the windguru.cz site itself uses
(`iapi.php`) — **no API password required**. Because a browser `fetch` cannot set the `Referer`
header that this endpoint expects, the request is made from the plugin's **Python backend**.

Windguru reports temperature, wind and (sometimes) humidity/pressure, but **not** a sky condition.
So the sunny/cloudy/rain icon is fetched separately from [Open‑Meteo](https://open-meteo.com/)
(free, no API key) using the station's coordinates. Both calls are cached for 60 s.

> Wind is reported by Windguru in **knots** and temperature in **°C**; everything else is converted
> for display.

## Install

1. Install [Decky Loader](https://decky.xyz/) on your Steam Deck.
2. Grab the latest `Windguru.zip` from the [Releases](https://github.com/kbirand/WindguruSteamdeck/releases) page.
3. In Decky → 🛒 → gear icon → **Developer Mode** → **Install Plugin from ZIP**, and pick the file.
4. Open the Quick Access Menu (•••) and select **Windguru**.

## Use a different station

Edit the constants at the top of [`main.py`](main.py) and rebuild:

```python
STATION_ID   = 554                 # your Windguru station id
STATION_NAME = "ISTANBUL - HARBIYE"
STATION_LAT  = 41.05               # used only for the sky-condition icon
STATION_LON  = 28.98
```

## Build from source

Requires Node 18+, [pnpm](https://pnpm.io/), and Python 3 (backend uses only the standard library).

```bash
pnpm install
pnpm run build      # outputs dist/index.js
```

The distributable plugin is the repo root containing `dist/`, `plugin.json`, `package.json`,
`main.py`, `LICENSE` and `README.md`.

## Credits

- Weather station data © [Windguru](https://www.windguru.cz/).
- Sky conditions © [Open‑Meteo](https://open-meteo.com/) (CC BY 4.0).
- Built on the [Decky plugin template](https://github.com/SteamDeckHomebrew/decky-plugin-template).

## License

BSD‑3‑Clause — see [LICENSE](LICENSE).
