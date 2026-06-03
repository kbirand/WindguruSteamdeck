# Windguru for Stream Deck

An [Elgato Stream Deck](https://www.elgato.com/stream-deck) plugin that shows **live weather** from a
[Windguru](https://www.windguru.cz/) station right on your keys.

Configured by default for station **#554 — _Istanbul · Harbiye_**, with a modern key design: a big
temperature readout with a real sky-condition icon, or wind speed with a rotating **direction arrow**.
The two keys share one layout grid, so a Temp key and a Wind key line up perfectly side by side.

<p align="center">
  <img src="docs/hero.png" alt="Windguru Temperature and Wind keys side by side" width="540" />
</p>
<p align="center"><sub>A Temperature key and a Wind key — sharing one layout grid so they line up perfectly.</sub></p>

## Features

- 🌡️ **Temperature** key — large readout with a real sky icon (sunny / cloudy / rain / snow /
  storm / fog, day & night), plus the condition name.
- 🧭 **Wind** key — large average speed with a rotating **direction arrow** (points where the wind
  comes from), the 16-point **cardinal** (N, NNE, …), the raw degrees, and the **gust**.
- 🔀 Per-key **Display** option to choose Temperature or Wind — drop two keys for both.
- ⚙️ Units: **°C / °F** and **km/h / mph / knots**. Custom label, background color, refresh interval.
- 🔄 Auto-refresh (default every 5 min) and **press a key to refresh now**.
- 📡 Works with **any** Windguru station — set the Station ID; the **name and map location are
  detected automatically** (no need to look up coordinates).

## How it gets the data

Station observations come from the public endpoint the windguru.cz site itself uses (`iapi.php`) —
**no API password required**. It only needs a matching `Referer` header, which the plugin's Node
process sets (a browser can't). Windguru reports temperature, wind and (sometimes) humidity/pressure
in **°C / knots / degrees**.

Windguru doesn't report a sky condition, so the sunny/cloudy/rain **icon** is fetched from
[Open-Meteo](https://open-meteo.com/) (free, no key) using the station's coordinates. Both calls are
cached and shared across keys.

## Install

### From a release (recommended)
1. Download the latest `com.koraybirand.windguru.streamDeckPlugin` from
   [Releases](https://github.com/kbirand/WindguruSteamdeck/releases).
2. Double-click it — the Stream Deck app installs it.
3. In the Stream Deck app, find **Windguru** in the actions list and drag **Weather** onto a key.
4. Open the key's settings and pick **Temperature** or **Wind**, units, etc.

### From source (development)
Requires Node 20+ and the Stream Deck app.

```bash
npm install
npm run icons          # generate placeholder icons (once)
npm run build          # bundle -> com.koraybirand.windguru.sdPlugin/bin/plugin.js
npm run link           # symlink into the Stream Deck Plugins folder
```

Then restart the Stream Deck app. After a code change, `npm run build` and kill the plugin's node
process (the app respawns it):

```bash
pkill -f "windguru.sdPlugin/bin/plugin.js"
```

## Configuration (per key)

| Setting | Default | Notes |
|---|---|---|
| Display | Temperature | Temperature or Wind |
| Station ID | `554` | Any Windguru station id (from `windguru.cz/station/<ID>`) |
| Label | auto | Station name, detected from the ID; type to override |
| Temperature unit | °C | °C or °F |
| Wind unit | km/h | km/h, mph, knots |
| Refresh (sec) | 300 | Minimum 60 |
| Background | `#0e1b2a` | Key background color |
| Latitude / Longitude | auto | Detected from the station; only for the sky icon, override if needed |

## Credits

- Weather station data © [Windguru](https://www.windguru.cz/).
- Sky conditions © [Open-Meteo](https://open-meteo.com/) (CC BY 4.0).
- Built with the [Elgato Stream Deck SDK](https://docs.elgato.com/streamdeck/sdk/).

## License

MIT — see [LICENSE](LICENSE).
