import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { unwrap } from "../src/components/Alerts";
import { hourLabel, lookFor } from "../src/conditions";

vi.mock("../src/components/Radar", () => ({ Radar: () => <div>radar map</div> }));

const fill = (length: number, value: number) => Array(length).fill(value);

const forecast = {
  timezone: "America/Denver",
  current: {
    temperature_2m: 47.4,
    apparent_temperature: 39,
    relative_humidity_2m: 19,
    wind_speed_10m: 5,
    weather_code: 1,
    is_day: 1,
  },
  hourly: {
    time: Array.from({ length: 12 }, (_, i) => `2026-12-29T${String(i + 10)}:00`),
    temperature_2m: fill(12, 40),
    precipitation_probability: fill(12, 5),
    weather_code: fill(12, 0),
    is_day: fill(12, 1),
  },
  daily: {
    time: Array.from({ length: 10 }, (_, i) => `2026-12-${20 + i}`),
    temperature_2m_max: fill(10, 50),
    temperature_2m_min: fill(10, -0.3),
    precipitation_probability_max: fill(10, 10),
    weather_code: fill(10, 71),
  },
};

const alert = (id: string, event: string, severity: string) => ({
  properties: { id, event, severity, headline: null, description: "Text", ends: null, expires: null },
});

let alerts: { status: number; body: unknown };

beforeEach(() => {
  alerts = { status: 200, body: { features: [] } };
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    if (url.host === "api.open-meteo.com") return Response.json(forecast);
    if (url.host === "api.weather.gov") return Response.json(alerts.body, { status: alerts.status });
    if (url.pathname === "/us/00000") return Response.json({}, { status: 404 });
    const name = url.pathname === "/us/02134" ? "Allston" : "Boulder";
    return Response.json({
      places: [{ "place name": name, "state abbreviation": "XX", latitude: "40", longitude: "-105" }],
    });
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function enterZip(zip: string) {
  fireEvent.change(screen.getByLabelText("ZIP code"), { target: { value: zip } });
  fireEvent.click(screen.getByRole("button", { name: "Go" }));
}

it("switches between 12 hours and 10 days", async () => {
  render(<App initialZip="80302" />);
  const hours = await screen.findByRole("list", { name: "Next 12 hours" });
  expect(within(hours).getAllByRole("listitem")).toHaveLength(12);

  fireEvent.click(screen.getByRole("button", { name: "10 days" }));
  const days = screen.getByRole("list", { name: "Next 10 days" });
  expect(within(days).getAllByRole("listitem")).toHaveLength(10);
  expect(within(days).getAllByText("0°")).toHaveLength(10); // not "-0°"
});

it("loads another ZIP code, and says when one doesn't exist", async () => {
  render(<App initialZip="80302" />);
  await screen.findByText("Boulder, XX");
  enterZip("02134");
  await screen.findByText("Allston, XX");
  enterZip("00000");
  await screen.findByText("No US location found for ZIP code 00000.");
  expect(screen.queryByText("Allston, XX")).toBeNull();
});

it("hides the radar", async () => {
  render(<App initialZip="80302" />);
  await screen.findByText("radar map");
  fireEvent.click(screen.getByLabelText("Radar"));
  expect(screen.queryByText("radar map")).toBeNull();
});

it("lists alerts, most severe first", async () => {
  alerts.body = {
    features: [alert("1", "Wind Advisory", "Moderate"), alert("2", "Tornado Warning", "Extreme")],
  };
  render(<App initialZip="80302" />);
  await screen.findByText("Tornado Warning");
  const events = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent?.trim());
  expect(events).toEqual(["Tornado Warning", "Wind Advisory"]);
});

it("doesn't report a failed alert check as no alerts", async () => {
  alerts = { status: 500, body: {} };
  render(<App initialZip="80302" />);
  await screen.findByText(/Couldn't check for alerts/);
  expect(screen.queryByText(/No active alerts/)).toBeNull();
});

it("labels hours and picks night icons", () => {
  expect(["00", "09", "12", "23"].map((h) => hourLabel(`2026-12-29T${h}:00`))).toEqual([
    "12 AM",
    "9 AM",
    "12 PM",
    "11 PM",
  ]);
  expect(lookFor(0, false).tone).toBe("night");
  expect(lookFor(61, false).tone).toBe("rain");
});

it("rejoins wrapped alert text but keeps paragraphs and bullets", () => {
  expect(unwrap("* WHAT...Flooding is\npossible.\n\n* WHERE...Here\n- One\n- Two")).toBe(
    "* WHAT...Flooding is possible.\n\n* WHERE...Here\n- One\n- Two",
  );
});
