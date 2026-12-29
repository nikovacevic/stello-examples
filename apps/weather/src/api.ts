// Free services that need no key: Zippopotam.us (ZIP lookup), Open-Meteo (forecast),
// the National Weather Service (alerts), and RainViewer (radar).

export interface Place {
  name: string;
  latitude: number;
  longitude: number;
}

export interface Conditions {
  temperature: number;
  feelsLike: number;
  humidity: number;
  wind: number;
  code: number;
  isDay: boolean;
}

export interface Hour {
  time: string; // local to the place, such as 2026-12-29T13:00
  temperature: number;
  precipitation: number | null;
  code: number;
  isDay: boolean;
}

export interface Day {
  date: string;
  high: number;
  low: number;
  precipitation: number | null;
  code: number;
}

export interface Forecast {
  timeZone: string;
  current: Conditions;
  hours: Hour[];
  days: Day[];
}

export interface Alert {
  id: string;
  event: string;
  severity: string;
  headline: string | null;
  description: string | null;
  instruction: string | null;
  until: string | null;
}

export interface RadarFrame {
  time: number; // Unix seconds
  url: string; // Leaflet tile template
}

async function getJson(url: string, signal: AbortSignal, service: string) {
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error(`Couldn't reach ${service}. Check your connection.`);
  }
  if (!response.ok) throw new Error(`${service} returned an error (${response.status}).`);
  return response.json();
}

export async function fetchPlace(zip: string, signal: AbortSignal): Promise<Place> {
  let response: Response;
  try {
    response = await fetch(`https://api.zippopotam.us/us/${zip}`, { signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error("Couldn't reach the ZIP code lookup. Check your connection.");
  }
  if (response.status === 404) throw new Error(`No US location found for ZIP code ${zip}.`);
  if (!response.ok) throw new Error(`The ZIP code lookup returned an error (${response.status}).`);
  const place = (await response.json()).places?.[0];
  if (!place) throw new Error(`No US location found for ZIP code ${zip}.`);
  return {
    name: [place["place name"], place["state abbreviation"]].filter(Boolean).join(", "),
    latitude: Number(place.latitude),
    longitude: Number(place.longitude),
  };
}

export async function fetchForecast(place: Place, signal: AbortSignal): Promise<Forecast> {
  const query = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current:
      "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day",
    hourly: "temperature_2m,precipitation_probability,weather_code,is_day",
    daily:
      "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
    forecast_hours: "12",
    forecast_days: "10",
    temperature_unit: "fahrenheit",
    wind_speed_unit: "mph",
    timezone: "auto",
  });
  const { timezone, current, hourly, daily } = await getJson(
    `https://api.open-meteo.com/v1/forecast?${query}`,
    signal,
    "The forecast service",
  );
  return {
    timeZone: timezone,
    current: {
      temperature: current.temperature_2m,
      feelsLike: current.apparent_temperature,
      humidity: current.relative_humidity_2m,
      wind: current.wind_speed_10m,
      code: current.weather_code,
      isDay: current.is_day === 1,
    },
    hours: hourly.time.map((time: string, i: number) => ({
      time,
      temperature: hourly.temperature_2m[i],
      precipitation: hourly.precipitation_probability[i],
      code: hourly.weather_code[i],
      isDay: hourly.is_day[i] === 1,
    })),
    days: daily.time.map((date: string, i: number) => ({
      date,
      high: daily.temperature_2m_max[i],
      low: daily.temperature_2m_min[i],
      precipitation: daily.precipitation_probability_max[i],
      code: daily.weather_code[i],
    })),
  };
}

const SEVERITIES = ["Extreme", "Severe", "Moderate", "Minor"];

function severityRank(severity: string): number {
  const rank = SEVERITIES.indexOf(severity);
  return rank === -1 ? SEVERITIES.length : rank;
}

export async function fetchAlerts(place: Place, signal: AbortSignal): Promise<Alert[]> {
  const { features } = await getJson(
    `https://api.weather.gov/alerts/active?status=actual&point=${place.latitude},${place.longitude}`,
    signal,
    "The National Weather Service",
  );
  return features
    .map(({ properties: p }: { properties: Record<string, string | null> }) => ({
      id: p.id,
      event: p.event,
      severity: p.severity ?? "Unknown",
      headline: p.headline,
      description: p.description,
      instruction: p.instruction,
      until: p.ends ?? p.expires,
    }))
    .sort((a: Alert, b: Alert) => severityRank(a.severity) - severityRank(b.severity));
}

export async function fetchRadar(signal: AbortSignal): Promise<RadarFrame[]> {
  const { host, radar } = await getJson(
    "https://api.rainviewer.com/public/weather-maps.json",
    signal,
    "The radar service",
  );
  return radar.past.map(({ time, path }: { time: number; path: string }) => ({
    time,
    // 512px tiles, color scheme 2, smoothed, with snow shown separately.
    url: `${host}${path}/512/{z}/{x}/{y}/2/1_1.png`,
  }));
}
