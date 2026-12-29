import { TriangleAlert } from "lucide-react";
import type { Alert } from "../api";
import type { Loaded } from "../useLoaded";

interface Props {
  alerts: Loaded<Alert[]>;
  timeZone?: string;
}

function until(time: string, timeZone?: string): string {
  return new Date(time).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  });
}

/** Join lines the weather service wrapped at a fixed width, keeping paragraphs and bullets. */
export function unwrap(text: string): string {
  return text.replace(/(\S)\n(?=[^\s*-])/g, "$1 ");
}

export function Alerts({ alerts: { data, error }, timeZone }: Props) {
  return (
    <section className="pane" aria-label="Weather alerts">
      <h2>Weather alerts</h2>
      {/* Never let a failed check look like "no alerts". */}
      {error && (
        <p className="notice error" role="alert">
          Couldn't check for alerts, so there may be some not shown here. {error}
        </p>
      )}
      {!data && !error && <p className="muted">Checking for alerts…</p>}
      {data?.length === 0 && !error && <p className="muted">No active alerts for this location.</p>}
      {data && data.length > 0 && (
        <ul className="alerts">
          {data.map((alert) => (
            <li key={alert.id} className={`alert ${alert.severity.toLowerCase()}`}>
              <h3>
                <TriangleAlert size={18} aria-hidden="true" /> {alert.event}
              </h3>
              <p className="small">
                {alert.severity !== "Unknown" && `${alert.severity} · `}
                {alert.until && `Until ${until(alert.until, timeZone)}`}
              </p>
              {alert.headline && <p>{alert.headline}</p>}
              {(alert.description || alert.instruction) && (
                <details>
                  <summary>Details</summary>
                  {alert.description && <p className="prose">{unwrap(alert.description)}</p>}
                  {alert.instruction && (
                    <>
                      <h4>What to do</h4>
                      <p className="prose">{unwrap(alert.instruction)}</p>
                    </>
                  )}
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
