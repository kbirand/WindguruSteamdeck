import {
  DialogButton,
  DropdownItem,
  PanelSection,
  PanelSectionRow,
  staticClasses,
} from "@decky/ui";
import { callable, definePlugin } from "@decky/api";
import { useEffect, useRef, useState } from "react";
import { WiStrongWind } from "react-icons/wi";
import { FaSyncAlt } from "react-icons/fa";

import {
  cardinal,
  celsiusTo,
  fmt,
  knotsTo,
  relativeTime,
  TEMP_UNIT_LABEL,
  TempUnit,
  WIND_UNIT_LABEL,
  WindUnit,
} from "./units";
import { conditionFor } from "./weatherIcons";

interface Weather {
  ok: boolean;
  error?: string;
  stale?: boolean;
  station_name?: string;
  wind_avg?: number | null;
  wind_max?: number | null;
  wind_min?: number | null;
  wind_direction?: number | null;
  temperature?: number | null;
  rh?: number | null;
  mslp?: number | null;
  unixtime?: number | null;
  weather_code?: number | null;
  is_day?: number | null;
}

interface Settings {
  view: "temp" | "wind";
  tempUnit: TempUnit;
  windUnit: WindUnit;
}

const getWeather = callable<[force?: boolean], Weather>("get_weather");
const getSettings = callable<[], Settings>("get_settings");
const setSettingsBackend = callable<[settings: Settings], Settings>("set_settings");

const ACCENT = "#16a3e0"; // Windguru blue
const REFRESH_MS = 60_000;

// --- Wind compass (inline SVG) --------------------------------------------
function Compass({ deg }: { deg: number }) {
  const size = 132;
  const c = size / 2;
  const r = c - 14;
  const ticks = [
    { a: 0, t: "N" },
    { a: 90, t: "E" },
    { a: 180, t: "S" },
    { a: 270, t: "W" },
  ];
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={c} cy={c} r={r} fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.18)" strokeWidth={2} />
      {ticks.map(({ a, t }) => {
        const rad = (a - 90) * (Math.PI / 180);
        const lx = c + (r - 13) * Math.cos(rad);
        const ly = c + (r - 13) * Math.sin(rad);
        return (
          <text
            key={t}
            x={lx}
            y={ly}
            fontSize={13}
            fontWeight={700}
            fill={t === "N" ? ACCENT : "rgba(255,255,255,0.55)"}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {t}
          </text>
        );
      })}
      {/* Arrow points in the direction the wind is blowing TOWARD (meteorological
          direction + 180). Rotated around the center. */}
      <g transform={`rotate(${deg} ${c} ${c})`}>
        <polygon
          points={`${c},${c - r + 16} ${c - 9},${c + 6} ${c + 9},${c + 6}`}
          fill={ACCENT}
        />
        <polygon
          points={`${c},${c + r - 16} ${c - 7},${c + 4} ${c + 7},${c + 4}`}
          fill="rgba(255,255,255,0.25)"
        />
      </g>
      <circle cx={c} cy={c} r={4} fill="#fff" />
    </svg>
  );
}

// --- Reusable styled bits --------------------------------------------------
function Card({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        background: "linear-gradient(150deg, rgba(22,163,224,0.18), rgba(20,30,48,0.55))",
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: 14,
        padding: "16px 14px",
        marginBottom: 8,
      }}
    >
      {children}
    </div>
  );
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        background: "rgba(255,255,255,0.06)",
        borderRadius: 9,
        padding: "6px 10px",
        textAlign: "center",
        flex: 1,
      }}
    >
      <div style={{ fontSize: 11, opacity: 0.6 }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{value}</div>
    </div>
  );
}

function Segmented({
  view,
  onChange,
}: {
  view: "temp" | "wind";
  onChange: (v: "temp" | "wind") => void;
}) {
  const opt = (v: "temp" | "wind", label: string) => (
    <DialogButton
      onClick={() => onChange(v)}
      style={{
        flex: 1,
        minWidth: 0,
        padding: "8px 0",
        background: view === v ? ACCENT : "rgba(255,255,255,0.06)",
        color: view === v ? "#fff" : "rgba(255,255,255,0.7)",
        fontWeight: 700,
      }}
    >
      {label}
    </DialogButton>
  );
  return (
    <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
      {opt("wind", "Wind")}
      {opt("temp", "Temp")}
    </div>
  );
}

// --- Views -----------------------------------------------------------------
function TempView({ w, unit }: { w: Weather; unit: TempUnit }) {
  const cond = conditionFor(w.weather_code, w.is_day);
  const t = w.temperature ?? null;
  const value = t === null ? "–" : fmt(celsiusTo(t, unit), 1);
  return (
    <Card>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontSize: 52, fontWeight: 800, lineHeight: 1 }}>
            {value}
            <span style={{ fontSize: 22, fontWeight: 600, opacity: 0.7 }}>{TEMP_UNIT_LABEL[unit]}</span>
          </div>
          {cond && <div style={{ fontSize: 14, opacity: 0.75, marginTop: 6 }}>{cond.label}</div>}
        </div>
        {cond && <cond.Icon size={84} color={ACCENT} />}
      </div>
      {(w.rh != null || w.mslp != null) && (
        <div style={{ display: "flex", gap: 6, marginTop: 14 }}>
          {w.rh != null && <Chip label="Humidity" value={`${fmt(w.rh)}%`} />}
          {w.mslp != null && <Chip label="Pressure" value={`${fmt(w.mslp)} hPa`} />}
        </div>
      )}
    </Card>
  );
}

function WindView({ w, unit }: { w: Weather; unit: WindUnit }) {
  const dir = w.wind_direction ?? 0;
  const avg = w.wind_avg ?? null;
  const conv = (v: number | null | undefined) =>
    v == null ? "–" : fmt(knotsTo(v, unit), unit === "kts" ? 0 : 0);
  return (
    <Card>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <Compass deg={dir} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 46, fontWeight: 800, lineHeight: 1 }}>
            {conv(avg)}
            <span style={{ fontSize: 18, fontWeight: 600, opacity: 0.7 }}> {WIND_UNIT_LABEL[unit]}</span>
          </div>
          <div style={{ fontSize: 14, opacity: 0.75, marginTop: 6 }}>
            {cardinal(dir)} · {fmt(dir)}°
          </div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 14 }}>
        <Chip label="Gust" value={`${conv(w.wind_max)} ${WIND_UNIT_LABEL[unit]}`} />
        <Chip label="Lull" value={`${conv(w.wind_min)} ${WIND_UNIT_LABEL[unit]}`} />
      </div>
    </Card>
  );
}

// --- Main content ----------------------------------------------------------
function Content() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(0);
  const timer = useRef<number | null>(null);

  const refresh = async (force = false) => {
    setLoading(true);
    try {
      const w = await getWeather(force);
      setWeather(w);
      setNow(performance.timeOrigin + performance.now());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      setSettings(await getSettings());
      await refresh(false);
    })();
    timer.current = window.setInterval(() => refresh(false), REFRESH_MS);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (patch: Partial<Settings>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    setSettingsBackend(next);
  };

  if (!settings) {
    return (
      <PanelSection>
        <div style={{ opacity: 0.7, padding: 8 }}>Loading…</div>
      </PanelSection>
    );
  }

  const w = weather;
  const failed = w && w.ok === false;

  return (
    <>
      <PanelSection title={w?.station_name ?? "ISTANBUL - HARBIYE"}>
        <PanelSectionRow>
          <div style={{ width: "100%" }}>
            <Segmented view={settings.view} onChange={(v) => update({ view: v })} />

            {failed && (
              <Card>
                <div style={{ color: "#ff7a7a", fontSize: 13 }}>
                  Couldn’t load station data.
                </div>
                <div style={{ opacity: 0.6, fontSize: 11, marginTop: 4 }}>{w?.error}</div>
              </Card>
            )}

            {w && !failed && settings.view === "temp" && <TempView w={w} unit={settings.tempUnit} />}
            {w && !failed && settings.view === "wind" && <WindView w={w} unit={settings.windUnit} />}

            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
              <DialogButton
                onClick={() => refresh(true)}
                disabled={loading}
                style={{ flex: "0 0 auto", padding: "6px 10px", minWidth: 0 }}
              >
                <FaSyncAlt
                  size={13}
                  style={loading ? { animation: "wg-spin 0.8s linear infinite" } : undefined}
                />
              </DialogButton>
              <div style={{ fontSize: 11, opacity: 0.55 }}>
                {w?.stale ? "stale · " : ""}
                {w?.unixtime ? `updated ${relativeTime(w.unixtime, now)}` : ""}
              </div>
            </div>
            <style>{"@keyframes wg-spin{to{transform:rotate(360deg)}}"}</style>
          </div>
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title="Options">
        <PanelSectionRow>
          <DropdownItem
            label="Temperature"
            rgOptions={[
              { data: "C", label: "Celsius (°C)" },
              { data: "F", label: "Fahrenheit (°F)" },
            ]}
            selectedOption={settings.tempUnit}
            onChange={(o) => update({ tempUnit: o.data as TempUnit })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <DropdownItem
            label="Wind speed"
            rgOptions={[
              { data: "kmh", label: "km/h" },
              { data: "mph", label: "mph" },
              { data: "kts", label: "knots" },
            ]}
            selectedOption={settings.windUnit}
            onChange={(o) => update({ windUnit: o.data as WindUnit })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <DropdownItem
            label="Default view"
            rgOptions={[
              { data: "wind", label: "Wind" },
              { data: "temp", label: "Temperature" },
            ]}
            selectedOption={settings.view}
            onChange={(o) => update({ view: o.data as "temp" | "wind" })}
          />
        </PanelSectionRow>
      </PanelSection>
    </>
  );
}

export default definePlugin(() => {
  return {
    name: "Windguru",
    titleView: <div className={staticClasses.Title}>Windguru</div>,
    content: <Content />,
    icon: <WiStrongWind />,
    onDismount() {
      // interval is cleared by Content's useEffect cleanup
    },
  };
});
