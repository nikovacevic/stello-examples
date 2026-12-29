import { Droplet } from "lucide-react";
import type { ReactNode } from "react";
import type { Forecast } from "../api";
import { dayLabel, degrees, hourLabel, lookFor } from "../conditions";
import type { Loaded } from "../useLoaded";
import type { ForecastWindow } from "./Controls";

interface CellProps {
  title: string;
  subtitle?: string;
  code: number;
  isDay?: boolean;
  precipitation: number | null;
  children: ReactNode;
}

function Cell({ title, subtitle, code, isDay, precipitation, children }: CellProps) {
  const { Icon, text, tone } = lookFor(code, isDay);
  return (
    <li>
      <span className="when">{title}</span>
      {subtitle && <span className="muted small">{subtitle}</span>}
      <Icon className={`icon ${tone}`} aria-hidden="true" />
      <span className="temperature">{children}</span>
      <span className="condition small">{text}</span>
      <span className="precipitation small">
        <Droplet size={12} aria-hidden="true" />
        <span className="visually-hidden">Chance of precipitation </span>
        {precipitation === null ? "–" : `${Math.round(precipitation)}%`}
      </span>
    </li>
  );
}

interface Props {
  forecast: Loaded<Forecast>;
  window: ForecastWindow;
}

export function ForecastStrip({ forecast: { data, error }, window }: Props) {
  if (!data) {
    return error ? (
      <p className="notice error" role="alert">
        {error}
      </p>
    ) : (
      <p className="notice strip-loading">Loading forecast…</p>
    );
  }
  return (
    <>
      {error && <p className="notice error">Showing an earlier forecast. {error}</p>}
      <ol className="strip" tabIndex={0} aria-label={window === "12h" ? "Next 12 hours" : "Next 10 days"}>
        {window === "12h"
          ? data.hours.map((hour, i) => (
              <Cell key={hour.time} title={i === 0 ? "Now" : hourLabel(hour.time)} {...hour}>
                {degrees(hour.temperature)}
              </Cell>
            ))
          : data.days.map((day, i) => {
              const label = dayLabel(day.date);
              return (
                <Cell
                  key={day.date}
                  title={i === 0 ? "Today" : label.weekday}
                  subtitle={label.date}
                  code={day.code}
                  precipitation={day.precipitation}
                >
                  {degrees(day.high)} <span className="muted">{degrees(day.low)}</span>
                </Cell>
              );
            })}
      </ol>
    </>
  );
}
