import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
  type LucideIcon,
} from "lucide-react";

type Tone = "sun" | "night" | "cloud" | "rain" | "snow" | "storm";

export interface Look {
  text: string;
  Icon: LucideIcon;
  tone: Tone;
}

// WMO weather codes: https://open-meteo.com/en/docs
const LOOKS: Record<number, [string, LucideIcon, Tone]> = {
  0: ["Clear", Sun, "sun"],
  1: ["Mostly clear", Sun, "sun"],
  2: ["Partly cloudy", CloudSun, "sun"],
  3: ["Overcast", Cloud, "cloud"],
  45: ["Fog", CloudFog, "cloud"],
  48: ["Freezing fog", CloudFog, "cloud"],
  51: ["Light drizzle", CloudDrizzle, "rain"],
  53: ["Drizzle", CloudDrizzle, "rain"],
  55: ["Heavy drizzle", CloudDrizzle, "rain"],
  56: ["Freezing drizzle", CloudDrizzle, "snow"],
  57: ["Freezing drizzle", CloudDrizzle, "snow"],
  61: ["Light rain", CloudRain, "rain"],
  63: ["Rain", CloudRain, "rain"],
  65: ["Heavy rain", CloudRain, "rain"],
  66: ["Freezing rain", CloudRain, "snow"],
  67: ["Freezing rain", CloudRain, "snow"],
  71: ["Light snow", CloudSnow, "snow"],
  73: ["Snow", CloudSnow, "snow"],
  75: ["Heavy snow", CloudSnow, "snow"],
  77: ["Snow grains", CloudSnow, "snow"],
  80: ["Light showers", CloudRain, "rain"],
  81: ["Showers", CloudRain, "rain"],
  82: ["Heavy showers", CloudRain, "rain"],
  85: ["Snow showers", CloudSnow, "snow"],
  86: ["Snow showers", CloudSnow, "snow"],
  95: ["Thunderstorm", CloudLightning, "storm"],
  96: ["Storm, hail", CloudLightning, "storm"],
  99: ["Storm, hail", CloudLightning, "storm"],
};

export function lookFor(code: number, isDay = true): Look {
  const [text, Icon, tone] = LOOKS[code] ?? ["Unknown", Cloud, "cloud"];
  if (!isDay && tone === "sun") {
    return { text, Icon: Icon === Sun ? Moon : CloudMoon, tone: "night" };
  }
  return { text, Icon, tone };
}

/** "2026-12-29T13:00" to "1 PM". The time is already local to the place, so no time zones. */
export function hourLabel(time: string): string {
  const hour = Number(time.slice(11, 13));
  return `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;
}

export function dayLabel(date: string): { weekday: string; date: string } {
  const noon = new Date(`${date}T12:00`);
  return {
    weekday: noon.toLocaleDateString("en-US", { weekday: "short" }),
    date: noon.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
  };
}

export const degrees = (value: number) => `${Math.round(value) || 0}°`; // `|| 0` avoids "-0°"
