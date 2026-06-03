// Unit conversions and formatting helpers.
// Windguru station data arrives as: temperature in °C, wind speed in knots,
// wind direction in degrees (0 = North, 90 = East).

export type TempUnit = "C" | "F";
export type WindUnit = "kmh" | "mph" | "kts";

export const TEMP_UNIT_LABEL: Record<TempUnit, string> = {
  C: "°C",
  F: "°F",
};

export const WIND_UNIT_LABEL: Record<WindUnit, string> = {
  kmh: "km/h",
  mph: "mph",
  kts: "kt",
};

export function celsiusTo(value: number, unit: TempUnit): number {
  return unit === "F" ? value * 9 / 5 + 32 : value;
}

export function knotsTo(value: number, unit: WindUnit): number {
  switch (unit) {
    case "kmh":
      return value * 1.852;
    case "mph":
      return value * 1.15078;
    case "kts":
    default:
      return value;
  }
}

// 16-point compass label from a bearing in degrees.
const CARDINALS = [
  "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
];

export function cardinal(deg: number): string {
  const idx = Math.round(((deg % 360) + 360) % 360 / 22.5) % 16;
  return CARDINALS[idx];
}

// Round to a sensible precision for display (no trailing ".0").
export function fmt(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "–";
  const rounded = Number(value.toFixed(digits));
  return String(rounded);
}

// "updated 3m ago" style relative time from a unix timestamp (seconds).
export function relativeTime(unixSeconds: number | null | undefined, nowMs: number): string {
  if (!unixSeconds) return "";
  const diffSec = Math.max(0, Math.floor(nowMs / 1000 - unixSeconds));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
