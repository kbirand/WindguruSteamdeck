import asyncio
import json
import os
import time
import urllib.parse
import urllib.request

import decky

# ---------------------------------------------------------------------------
# Windguru station configuration
# ---------------------------------------------------------------------------
# Station #554 — "ISTANBUL - HARBIYE". The public iapi.php endpoint that the
# windguru.cz website itself uses returns current observations WITHOUT a
# password, as long as a matching Referer header is sent. A browser `fetch`
# cannot set the Referer header (it is a forbidden header), which is why this
# request has to be made here, in the Python backend.
STATION_ID = 554
STATION_NAME = "ISTANBUL - HARBIYE"
WINDGURU_URL = "https://www.windguru.net/int/iapi.php?q=station_data_current&id_station={id}"
WINDGURU_REFERER = "https://www.windguru.cz/station/{id}"

# Station coordinates (Istanbul - Harbiye). Used only to fetch the current sky
# condition (sunny / cloudy / rain / ...) from Open-Meteo, since the Windguru
# station API does not report a weather condition.
STATION_LAT = 41.05
STATION_LON = 28.98
OPEN_METEO_URL = (
    "https://api.open-meteo.com/v1/forecast"
    "?latitude={lat}&longitude={lon}&current=weather_code,is_day"
)

# Default user options. Persisted to DECKY_PLUGIN_SETTINGS_DIR/windguru.json.
DEFAULT_SETTINGS = {
    "view": "wind",      # "temp" | "wind"
    "tempUnit": "C",     # "C" | "F"
    "windUnit": "kmh",   # "kmh" | "mph" | "kts"
}

CACHE_TTL = 60  # seconds — avoid hammering the upstream APIs
HTTP_TIMEOUT = 12


def _http_get_json(url: str, referer: str | None = None) -> dict:
    headers = {
        "User-Agent": "WindguruSteamdeck/1.0 (+https://github.com/kbirand/WindguruSteamdeck)",
        "Accept": "application/json",
    }
    if referer:
        headers["Referer"] = referer
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _fetch_windguru() -> dict:
    url = WINDGURU_URL.format(id=STATION_ID)
    referer = WINDGURU_REFERER.format(id=STATION_ID)
    data = _http_get_json(url, referer=referer)
    if isinstance(data, dict) and data.get("return") == "error":
        raise RuntimeError(data.get("message", "Windguru API error"))
    return data


def _fetch_condition() -> dict:
    url = OPEN_METEO_URL.format(lat=STATION_LAT, lon=STATION_LON)
    data = _http_get_json(url)
    current = data.get("current", {}) if isinstance(data, dict) else {}
    return {
        "weather_code": current.get("weather_code"),
        "is_day": current.get("is_day"),
    }


def _build_weather() -> dict:
    """Blocking fetch of both sources; merged into one payload for the UI."""
    wg = _fetch_windguru()

    # Open-Meteo is best-effort: a failure here must not hide the wind/temp data.
    weather_code = None
    is_day = None
    try:
        cond = _fetch_condition()
        weather_code = cond["weather_code"]
        is_day = cond["is_day"]
    except Exception as exc:  # noqa: BLE001
        decky.logger.warning(f"Open-Meteo fetch failed: {exc}")

    return {
        "ok": True,
        "station_id": STATION_ID,
        "station_name": STATION_NAME,
        # Wind values are in knots, temperature in Celsius, direction in degrees.
        "wind_avg": wg.get("wind_avg"),
        "wind_max": wg.get("wind_max"),
        "wind_min": wg.get("wind_min"),
        "wind_direction": wg.get("wind_direction"),
        "temperature": wg.get("temperature"),
        "rh": wg.get("rh"),
        "mslp": wg.get("mslp"),
        "datetime": wg.get("datetime"),
        "unixtime": wg.get("unixtime"),
        "weather_code": weather_code,
        "is_day": is_day,
    }


class Plugin:
    async def _main(self):
        self.loop = asyncio.get_event_loop()
        self._cache = None
        self._cache_at = 0.0
        decky.logger.info("Windguru plugin loaded")

    async def _unload(self):
        decky.logger.info("Windguru plugin unloading")

    async def _uninstall(self):
        decky.logger.info("Windguru plugin uninstalled")

    # -- Settings -----------------------------------------------------------
    def _settings_path(self) -> str:
        base = os.environ.get("DECKY_PLUGIN_SETTINGS_DIR", os.getcwd())
        return os.path.join(base, "windguru.json")

    async def get_settings(self) -> dict:
        try:
            with open(self._settings_path(), "r", encoding="utf-8") as fh:
                stored = json.load(fh)
            return {**DEFAULT_SETTINGS, **stored}
        except (FileNotFoundError, json.JSONDecodeError):
            return dict(DEFAULT_SETTINGS)
        except Exception as exc:  # noqa: BLE001
            decky.logger.warning(f"Failed reading settings: {exc}")
            return dict(DEFAULT_SETTINGS)

    async def set_settings(self, settings: dict) -> dict:
        merged = {**DEFAULT_SETTINGS, **(settings or {})}
        try:
            os.makedirs(os.path.dirname(self._settings_path()), exist_ok=True)
            with open(self._settings_path(), "w", encoding="utf-8") as fh:
                json.dump(merged, fh)
        except Exception as exc:  # noqa: BLE001
            decky.logger.error(f"Failed writing settings: {exc}")
        return merged

    # -- Weather ------------------------------------------------------------
    async def get_weather(self, force: bool = False) -> dict:
        now = time.time()
        if not force and self._cache is not None and (now - self._cache_at) < CACHE_TTL:
            return self._cache
        try:
            payload = await self.loop.run_in_executor(None, _build_weather)
            self._cache = payload
            self._cache_at = now
            return payload
        except Exception as exc:  # noqa: BLE001
            decky.logger.error(f"get_weather failed: {exc}")
            # Serve a stale cache if we have one; otherwise report the error.
            if self._cache is not None:
                return {**self._cache, "stale": True}
            return {"ok": False, "error": str(exc)}
