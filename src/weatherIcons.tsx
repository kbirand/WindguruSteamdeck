import { FC } from "react";
import {
  WiCloud,
  WiCloudy,
  WiDayCloudy,
  WiDaySunny,
  WiDayThunderstorm,
  WiFog,
  WiNightAltCloudy,
  WiNightAltThunderstorm,
  WiNightClear,
  WiRain,
  WiShowers,
  WiSnow,
  WiSleet,
} from "react-icons/wi";
import { IconBaseProps } from "react-icons";

// Maps an Open-Meteo WMO weather code (+ day/night flag) to an icon and a
// short human label. See https://open-meteo.com/en/docs for the code table.
export interface Condition {
  Icon: FC<IconBaseProps>;
  label: string;
}

export function conditionFor(code: number | null | undefined, isDay: number | null | undefined): Condition | null {
  if (code === null || code === undefined) return null;
  const day = isDay !== 0; // default to day when unknown

  switch (code) {
    case 0:
      return { Icon: day ? WiDaySunny : WiNightClear, label: "Clear" };
    case 1:
      return { Icon: day ? WiDaySunny : WiNightClear, label: "Mostly clear" };
    case 2:
      return { Icon: day ? WiDayCloudy : WiNightAltCloudy, label: "Partly cloudy" };
    case 3:
      return { Icon: WiCloudy, label: "Overcast" };
    case 45:
    case 48:
      return { Icon: WiFog, label: "Fog" };
    case 51:
    case 53:
    case 55:
    case 56:
    case 57:
      return { Icon: WiShowers, label: "Drizzle" };
    case 61:
    case 63:
    case 80:
    case 81:
      return { Icon: WiRain, label: "Rain" };
    case 65:
    case 82:
      return { Icon: WiRain, label: "Heavy rain" };
    case 66:
    case 67:
      return { Icon: WiSleet, label: "Freezing rain" };
    case 71:
    case 73:
    case 75:
    case 77:
    case 85:
    case 86:
      return { Icon: WiSnow, label: "Snow" };
    case 95:
      return { Icon: day ? WiDayThunderstorm : WiNightAltThunderstorm, label: "Thunderstorm" };
    case 96:
    case 99:
      return { Icon: day ? WiDayThunderstorm : WiNightAltThunderstorm, label: "Thunderstorm + hail" };
    default:
      return { Icon: WiCloud, label: "Cloudy" };
  }
}
