import { useState } from "react";
import { fetchAlerts, fetchForecast, fetchPlace } from "./api";
import { Alerts } from "./components/Alerts";
import { Controls, type ForecastWindow } from "./components/Controls";
import { ForecastStrip } from "./components/ForecastStrip";
import { Radar } from "./components/Radar";
import { degrees, lookFor } from "./conditions";
import { useLoaded } from "./useLoaded";

const DAY = 24 * 60;

export function App({ initialZip }: { initialZip: string }) {
  const [zip, setZip] = useState(initialZip);
  const [window, setWindow] = useState<ForecastWindow>("12h");
  const [showRadar, setShowRadar] = useState(true);

  const place = useLoaded(zip, (signal) => fetchPlace(zip, signal), DAY);
  const located = place.data;
  const key = located && zip;
  const forecast = useLoaded(key, (signal) => fetchForecast(located!, signal), 10);
  const alerts = useLoaded(key, (signal) => fetchAlerts(located!, signal), 2);
  const current = forecast.data?.current;

  return (
    <>
      <header>
        <h1>Stello Weather</h1>
        <Controls
          zip={zip}
          onZip={setZip}
          window={window}
          onWindow={setWindow}
          showRadar={showRadar}
          onShowRadar={setShowRadar}
        />
      </header>

      <main>
        {place.error && !located ? (
          <p className="notice error" role="alert">
            {place.error}
          </p>
        ) : (
          <>
            <section aria-label="Forecast">
              <div className="summary">
                <h2>{located?.name ?? "Finding location…"}</h2>
                {current && (
                  <p>
                    <strong>{degrees(current.temperature)}</strong>{" "}
                    {lookFor(current.code, current.isDay).text}
                    <span className="muted">
                      {" "}
                      · Feels like {degrees(current.feelsLike)} · Wind {Math.round(current.wind)} mph
                      · Humidity {Math.round(current.humidity)}%
                    </span>
                  </p>
                )}
              </div>
              <ForecastStrip forecast={forecast} window={window} />
            </section>

            <div className={showRadar ? "panes" : "panes single"}>
              {showRadar && <Radar place={located} timeZone={forecast.data?.timeZone} />}
              <Alerts alerts={alerts} timeZone={forecast.data?.timeZone} />
            </div>
          </>
        )}
      </main>

      <footer className="muted">
        Forecast: <a href="https://open-meteo.com/">Open-Meteo</a> · Alerts:{" "}
        <a href="https://www.weather.gov/">National Weather Service</a> · Radar:{" "}
        <a href="https://www.rainviewer.com/">RainViewer</a> · ZIP codes:{" "}
        <a href="https://www.zippopotam.us/">Zippopotam.us</a>
      </footer>
    </>
  );
}
