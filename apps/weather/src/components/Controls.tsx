import { useState, type FormEvent } from "react";

export type ForecastWindow = "12h" | "10d";

interface Props {
  zip: string;
  onZip: (zip: string) => void;
  window: ForecastWindow;
  onWindow: (window: ForecastWindow) => void;
  showRadar: boolean;
  onShowRadar: (show: boolean) => void;
}

const WINDOWS: [ForecastWindow, string][] = [
  ["12h", "12 hours"],
  ["10d", "10 days"],
];

export function Controls({ zip, onZip, window, onWindow, showRadar, onShowRadar }: Props) {
  const [draft, setDraft] = useState(zip);

  const submit = (event: FormEvent) => {
    event.preventDefault(); // the browser has already checked `pattern`
    onZip(draft);
  };

  return (
    <div className="controls">
      <form onSubmit={submit}>
        <label htmlFor="zip">ZIP code</label>
        <input
          id="zip"
          value={draft}
          onChange={(event) => setDraft(event.target.value.trim())}
          inputMode="numeric"
          autoComplete="postal-code"
          pattern="[0-9]{5}"
          title="A 5-digit US ZIP code"
          maxLength={5}
          required
        />
        <button type="submit">Go</button>
      </form>

      <div className="segments" role="group" aria-label="Forecast window">
        {WINDOWS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={window === value}
            onClick={() => onWindow(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <label className="toggle">
        <input
          type="checkbox"
          checked={showRadar}
          onChange={(event) => onShowRadar(event.target.checked)}
        />
        Radar
      </label>
    </div>
  );
}
