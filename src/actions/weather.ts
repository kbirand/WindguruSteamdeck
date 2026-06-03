import streamDeck, {
  action,
  DidReceiveSettingsEvent,
  KeyAction,
  KeyDownEvent,
  SingletonAction,
  WillAppearEvent,
  WillDisappearEvent
} from "@elgato/streamdeck";

/** Settings stored per key. */
type WeatherSettings = {
  /** Which value to display. */
  metric?: "temp" | "wind";
  /** Windguru station id (numeric, as a string). */
  stationId?: string;
  /** Optional label shown on the key. Falls back to "#<id>". */
  label?: string;
  /** Temperature unit. */
  tempUnit?: "C" | "F";
  /** Wind speed unit. */
  windUnit?: "kmh" | "mph" | "kts";
  /** Coordinates used only for the sky-condition icon (Open-Meteo). */
  lat?: string;
  lon?: string;
  /** Refresh interval in seconds (minimum 60). */
  interval?: number;
  /** Background color (hex). */
  bgColor?: string;
};

/** Current observation returned by Windguru's iapi.php. */
type Station = {
  wind_avg?: number | null;
  wind_max?: number | null;
  wind_min?: number | null;
  wind_direction?: number | null;
  temperature?: number | null;
  rh?: number | null;
  mslp?: number | null;
  unixtime?: number | null;
  return?: string;
  message?: string;
};

/** Public station metadata (q=station): name + coordinates, resolved from the id. */
type StationInfo = { spotname: string | null; lat: number | null; lon: number | null };

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const DEFAULT_LAT = "41.05"; // Istanbul - Harbiye (station #554)
const DEFAULT_LON = "28.98";

// --- Caches (shared across keys, coalesced, short TTL) ---------------------
const STATION_TTL = 60_000;
const COND_TTL = 600_000;
const INFO_TTL = 6 * 3600_000; // station name/coords are effectively static
const stationCache = new Map<string, { at: number; data: Station }>();
const condCache = new Map<string, { at: number; code: number | null; isDay: number | null }>();
const infoCache = new Map<string, { at: number; info: StationInfo }>();
const inflight = new Map<string, Promise<unknown>>();

function coalesce<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const p = (async () => {
    try {
      return await fn();
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

/** Fetch current station observations. The public iapi.php endpoint needs no
 * password but requires a matching Referer header (a browser couldn't set it,
 * but Node can). */
async function fetchStation(id: string): Promise<Station> {
  const cached = stationCache.get(id);
  if (cached && Date.now() - cached.at < STATION_TTL) return cached.data;
  return coalesce(`st:${id}`, async () => {
    const url = `https://www.windguru.net/int/iapi.php?q=station_data_current&id_station=${encodeURIComponent(id)}`;
    const res = await fetch(url, {
      headers: {
        Referer: `https://www.windguru.cz/station/${encodeURIComponent(id)}`,
        "User-Agent": UA,
        Accept: "application/json"
      }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = JSON.parse(await res.text()) as Station;
    if (data.return === "error") throw new Error(data.message || "Windguru error");
    stationCache.set(id, { at: Date.now(), data });
    return data;
  });
}

/** Resolve a station's name + coordinates from its id (public q=station, no
 * password — needs the Referer header). Cached for a long time since this is
 * effectively static; used to auto-fill the key label and the icon location. */
async function fetchStationInfo(id: string): Promise<StationInfo> {
  const cached = infoCache.get(id);
  if (cached && Date.now() - cached.at < INFO_TTL) return cached.info;
  return coalesce(`info:${id}`, async () => {
    const url = `https://www.windguru.net/int/iapi.php?q=station&id_station=${encodeURIComponent(id)}`;
    const res = await fetch(url, {
      headers: {
        Referer: `https://www.windguru.cz/station/${encodeURIComponent(id)}`,
        "User-Agent": UA,
        Accept: "application/json"
      }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = JSON.parse(await res.text()) as {
      return?: string;
      message?: string;
      spotname?: string;
      lat?: number;
      lon?: number;
    };
    if (data.return === "error") throw new Error(data.message || "Windguru error");
    const info: StationInfo = {
      spotname: data.spotname ?? null,
      lat: typeof data.lat === "number" ? data.lat : null,
      lon: typeof data.lon === "number" ? data.lon : null
    };
    infoCache.set(id, { at: Date.now(), info });
    return info;
  });
}

/** Best-effort sky condition from Open-Meteo (free, no key). */
async function fetchCondition(lat: string, lon: string): Promise<{ code: number | null; isDay: number | null }> {
  const key = `${lat},${lon}`;
  const cached = condCache.get(key);
  if (cached && Date.now() - cached.at < COND_TTL) return cached;
  return coalesce(`cond:${key}`, async () => {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=weather_code,is_day`;
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      const json = (await res.json()) as { current?: { weather_code?: number; is_day?: number } };
      const out = {
        at: Date.now(),
        code: json.current?.weather_code ?? null,
        isDay: json.current?.is_day ?? null
      };
      condCache.set(key, out);
      return out;
    } catch (err) {
      streamDeck.logger.warn("Open-Meteo unavailable", err);
      return { at: Date.now(), code: null, isDay: null };
    }
  });
}

// --- Unit + direction helpers ----------------------------------------------
const cToF = (c: number) => (c * 9) / 5 + 32;
const knotsTo = (kt: number, u: "kmh" | "mph" | "kts") =>
  u === "kmh" ? kt * 1.852 : u === "mph" ? kt * 1.15078 : kt;
const WIND_LABEL: Record<string, string> = { kmh: "km/h", mph: "mph", kts: "kt" };

// Shared key layout — both Temperature and Wind render onto the SAME 3-row grid
// so a pair of keys lines up perfectly side by side.
const FONT = "Helvetica,Arial,sans-serif";
const MUTED = "#7c92a8";
const ACCENT = "#16a3e0";
const WHITE = "#ffffff";
const GRID = {
  pad: 14,
  labelY: 29, labelSize: 15,   // row 1: station label (left) + glyph (right)
  glyphCx: 116, glyphCy: 23,   // top-right glyph slot (weather icon / wind arrow)
  valueCx: 72, valueY: 100, unitSize: 20, // row 2: big value + unit
  subY: 128, subSize: 15       // row 3: secondary line
};
const valueSize = (main: string) => (main.length >= 5 ? 42 : 50);

// Fit the station label into the space left of the top-right glyph: shrink the
// font toward a floor, then ellipsize if it still doesn't fit. Prevents long
// auto-resolved names (e.g. "ISTANBUL - HARBIYE") from overlapping the glyph.
const LABEL_MAXW = 80; // px available from the left padding to the glyph
function fitLabel(label: string, maxSize = 15, minSize = 11, k = 0.64): { text: string; size: number } {
  const fits = (t: string, size: number) => t.length * size * k <= LABEL_MAXW;
  let text = label;
  // For "City - Spot" names that don't fit, prefer the specific spot segment.
  if (!fits(text, maxSize) && text.includes(" - ")) {
    const seg = text.split(" - ").pop()!.trim();
    if (seg && fits(seg, maxSize)) return { text: seg, size: maxSize };
    if (seg) text = seg;
  }
  let size = maxSize;
  while (size > minSize && !fits(text, size)) size -= 1;
  const maxChars = Math.max(1, Math.floor(LABEL_MAXW / (size * k)));
  let out = text;
  if (out.length > maxChars) out = out.slice(0, Math.max(1, maxChars - 1)).replace(/[\s-]+$/, "") + "…";
  return { text: out, size };
}

const CARDINALS = [
  "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"
];
const cardinal = (deg: number) => CARDINALS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

// --- Sky-condition icon (WMO weather_code -> small SVG, 0..100 space) -------
type Cat =
  | "clear-day" | "clear-night" | "partly-day" | "partly-night"
  | "cloudy" | "fog" | "rain" | "snow" | "storm";

function categorize(code: number | null, isDay: number | null): { cat: Cat; label: string } | null {
  if (code === null || code === undefined) return null;
  const day = isDay !== 0;
  if (code === 0) return { cat: day ? "clear-day" : "clear-night", label: "Clear" };
  if (code === 1) return { cat: day ? "clear-day" : "clear-night", label: "Mostly clear" };
  if (code === 2) return { cat: day ? "partly-day" : "partly-night", label: "Partly cloudy" };
  if (code === 3) return { cat: "cloudy", label: "Overcast" };
  if (code === 45 || code === 48) return { cat: "fog", label: "Fog" };
  if (code >= 51 && code <= 57) return { cat: "rain", label: "Drizzle" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { cat: "rain", label: "Rain" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { cat: "snow", label: "Snow" };
  if (code >= 95) return { cat: "storm", label: "Storm" };
  return { cat: "cloudy", label: "Cloudy" };
}

const cloud = (fill: string) =>
  `<path d="M28 70 a18 18 0 0 1 6 -35 a22 22 0 0 1 41 6 a15 15 0 0 1 -3 29 z" fill="${fill}"/>`;

/** Icon drawn in a 0..100 box; caller positions it with a transform. */
function iconSvg(cat: Cat): string {
  const SUN = "#f6b73c", MOON = "#dbe4ef", CL = "#c7d2de", RAIN = "#4ea7e6", SNOW = "#e8f3ff", BOLT = "#f7d63b";
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * 45) * (Math.PI / 180);
    const x1 = 50 + 26 * Math.cos(a), y1 = 50 + 26 * Math.sin(a);
    const x2 = 50 + 36 * Math.cos(a), y2 = 50 + 36 * Math.sin(a);
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${SUN}" stroke-width="6" stroke-linecap="round"/>`;
  }).join("");
  switch (cat) {
    case "clear-day":
      return `${rays}<circle cx="50" cy="50" r="20" fill="${SUN}"/>`;
    case "clear-night":
      return `<path d="M62 24 a30 30 0 1 0 18 52 a24 24 0 0 1 -18 -52 z" fill="${MOON}"/>`;
    case "partly-day":
      return `${rays.replace(/50/g, "38")}<circle cx="38" cy="38" r="15" fill="${SUN}"/>${cloud(CL)}`;
    case "partly-night":
      return `<path d="M40 22 a20 20 0 1 0 12 35 a16 16 0 0 1 -12 -35 z" fill="${MOON}"/>${cloud(CL)}`;
    case "fog":
      return `${cloud(CL)}<g stroke="${CL}" stroke-width="6" stroke-linecap="round"><line x1="22" y1="82" x2="78" y2="82"/><line x1="30" y1="93" x2="70" y2="93"/></g>`;
    case "rain":
      return `${cloud(CL)}<g stroke="${RAIN}" stroke-width="6" stroke-linecap="round"><line x1="34" y1="80" x2="29" y2="95"/><line x1="52" y1="80" x2="47" y2="95"/><line x1="70" y1="80" x2="65" y2="95"/></g>`;
    case "snow":
      return `${cloud(CL)}<g fill="${SNOW}"><circle cx="34" cy="86" r="4"/><circle cx="52" cy="92" r="4"/><circle cx="70" cy="86" r="4"/></g>`;
    case "storm":
      return `${cloud(CL)}<polygon points="52,76 40,96 50,96 44,108 66,86 54,86 60,76" fill="${BOLT}"/>`;
    case "cloudy":
    default:
      return cloud(CL);
  }
}

// --- Action ----------------------------------------------------------------
@action({ UUID: "com.koraybirand.windguru.weather" })
export class Weather extends SingletonAction<WeatherSettings> {
  private readonly timers = new Map<string, ReturnType<typeof setInterval>>();

  override onWillAppear(ev: WillAppearEvent<WeatherSettings>): Promise<void> {
    if (ev.action.isKey()) {
      this.schedule(ev.action, ev.payload.settings);
      return this.refresh(ev.action, ev.payload.settings);
    }
    return Promise.resolve();
  }

  override onWillDisappear(ev: WillDisappearEvent<WeatherSettings>): void {
    const t = this.timers.get(ev.action.id);
    if (t) {
      clearInterval(t);
      this.timers.delete(ev.action.id);
    }
  }

  override onDidReceiveSettings(ev: DidReceiveSettingsEvent<WeatherSettings>): Promise<void> {
    if (ev.action.isKey()) {
      this.schedule(ev.action, ev.payload.settings);
      return this.refresh(ev.action, ev.payload.settings);
    }
    return Promise.resolve();
  }

  override onKeyDown(ev: KeyDownEvent<WeatherSettings>): Promise<void> {
    return this.refresh(ev.action, ev.payload.settings);
  }

  private schedule(action: KeyAction<WeatherSettings>, settings: WeatherSettings): void {
    const existing = this.timers.get(action.id);
    if (existing) clearInterval(existing);
    const seconds = Math.max(60, Number(settings.interval) || 300);
    const timer = setInterval(() => void this.refresh(action, settings), seconds * 1000);
    this.timers.set(action.id, timer);
  }

  private async refresh(action: KeyAction<WeatherSettings>, settings: WeatherSettings): Promise<void> {
    const id = (settings.stationId || "554").trim();
    const metric = settings.metric || "temp";
    const custom = settings.label?.trim();
    let label = (custom || `#${id}`).toUpperCase();
    try {
      // Resolve observations and station metadata (name + coords) in parallel.
      // The metadata lookup is best-effort — it just enriches label/icon.
      const [station, info] = await Promise.all([
        fetchStation(id),
        fetchStationInfo(id).catch(() => null)
      ]);
      if (!custom && info?.spotname) label = info.spotname.toUpperCase();
      if (metric === "wind") {
        await action.setImage(this.renderWind(label, station, settings));
      } else {
        const lat = settings.lat?.trim() || (info?.lat != null ? String(info.lat) : DEFAULT_LAT);
        const lon = settings.lon?.trim() || (info?.lon != null ? String(info.lon) : DEFAULT_LON);
        const cond = await fetchCondition(lat, lon);
        await action.setImage(this.renderTemp(label, station, cond, settings));
      }
    } catch (err) {
      streamDeck.logger.error(`Windguru fetch failed for #${id}`, err);
      await action.setImage(this.renderError(label, settings));
    }
  }

  // --- Renderers (144x144) -------------------------------------------------
  private bg(settings: WeatherSettings): string {
    return /^#[0-9a-fA-F]{3,8}$/.test(settings.bgColor ?? "") ? settings.bgColor! : "#0e1b2a";
  }

  private frame(inner: string, bg: string): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="#060d16"/></linearGradient></defs>
  <rect width="144" height="144" rx="16" fill="url(#g)"/>${inner}</svg>`;
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  }

  private esc(s: string): string {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  private fmt(v: number | null | undefined, d = 0): string {
    if (v === null || v === undefined || Number.isNaN(v)) return "–";
    return String(Number(v.toFixed(d)));
  }

  /** Row 1 (label) + row 2 (big value + unit) shared by both renderers. */
  private gridTop(label: string, glyph: string, main: string, unit: string): string {
    const lbl = fitLabel(label);
    return `
  <text x="${GRID.pad}" y="${GRID.labelY}" font-family="${FONT}" font-size="${lbl.size}" font-weight="700" fill="${MUTED}" letter-spacing="0.4">${this.esc(lbl.text)}</text>
  ${glyph}
  <text x="${GRID.valueCx}" y="${GRID.valueY}" text-anchor="middle" font-family="${FONT}" font-size="${valueSize(main)}" font-weight="800" fill="${WHITE}">${main}<tspan font-size="${GRID.unitSize}" fill="${ACCENT}" dx="3">${unit}</tspan></text>`;
  }

  /** Row 3 (secondary line), identical baseline for both keys. */
  private subLine(content: string): string {
    return `<text x="72" y="${GRID.subY}" text-anchor="middle" font-family="${FONT}" font-size="${GRID.subSize}" font-weight="600" fill="${MUTED}">${content}</text>`;
  }

  private renderTemp(
    label: string,
    s: Station,
    cond: { code: number | null; isDay: number | null },
    settings: WeatherSettings
  ): string {
    const unit = settings.tempUnit === "F" ? "F" : "C";
    const t = s.temperature ?? null;
    const value = t === null ? "–" : this.fmt(unit === "F" ? cToF(t) : t, 1);
    const c = categorize(cond.code, cond.isDay);
    // Weather icon fills the top-right glyph slot (30px), centred on the grid point.
    const glyph = c
      ? `<g transform="translate(${GRID.glyphCx - 15},${GRID.glyphCy - 15}) scale(0.30)">${iconSvg(c.cat)}</g>`
      : "";
    const inner =
      this.gridTop(label, glyph, value, `°${unit}`) +
      "\n  " +
      this.subLine(c ? this.esc(c.label) : "");
    return this.frame(inner, this.bg(settings));
  }

  private renderWind(label: string, s: Station, settings: WeatherSettings): string {
    const unit = settings.windUnit === "mph" ? "mph" : settings.windUnit === "kts" ? "kts" : "kmh";
    const dir = s.wind_direction ?? 0;
    const avg = s.wind_avg ?? null;
    const gust = s.wind_max ?? null;
    const speed = avg === null ? "–" : this.fmt(knotsTo(avg, unit), 0);
    const gustVal = gust === null ? "" : `gust ${this.fmt(knotsTo(gust, unit), 0)}`;
    const card = cardinal(dir);

    // Direction arrow fills the SAME top-right glyph slot as the weather icon,
    // drawn pointing up (toward N / source) then rotated by the bearing.
    const cx = GRID.glyphCx, cy = GRID.glyphCy;
    const glyph = `<g transform="rotate(${dir.toFixed(0)} ${cx} ${cy})">
      <polygon points="${cx},${cy - 15} ${cx - 10},${cy + 5} ${cx - 4},${cy + 5} ${cx - 4},${cy + 14} ${cx + 4},${cy + 14} ${cx + 4},${cy + 5} ${cx + 10},${cy + 5}" fill="${ACCENT}"/>
    </g>`;

    // Secondary line: emphasise the cardinal, then degrees · gust.
    const tail = [`${this.fmt(dir)}°`, gustVal].filter(Boolean).join("  ·  ");
    const sub = `<tspan fill="${WHITE}" font-weight="800">${card}</tspan>  ·  ${tail}`;

    const inner =
      this.gridTop(label, glyph, speed, WIND_LABEL[unit]) + "\n  " + this.subLine(sub);
    return this.frame(inner, this.bg(settings));
  }

  private renderError(label: string, settings: WeatherSettings): string {
    const glyph = `<text x="${GRID.glyphCx}" y="${GRID.glyphCy + 8}" text-anchor="middle" font-family="${FONT}" font-size="26" font-weight="800" fill="#e74c3c">✕</text>`;
    const inner = this.gridTop(label, glyph, "–", "") + "\n  " + this.subLine("no data");
    return this.frame(inner, this.bg(settings));
  }
}
