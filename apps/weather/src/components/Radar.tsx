import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { fetchRadar, type Place } from "../api";
import { useLoaded } from "../useLoaded";

const FRAME_MS = 600;
const OPACITY = 0.55;

interface Props {
  place: Place | null;
  timeZone?: string;
}

export function Radar({ place, timeZone }: Props) {
  const { data: frames, error } = useLoaded("radar", fetchRadar, 5);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.CircleMarker | null>(null);
  const layers = useRef(new Map<string, L.TileLayer>());
  // `null` follows the latest frame, including new ones as they arrive.
  const [selected, setSelected] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);

  const last = (frames?.length ?? 0) - 1;
  const index = Math.min(selected ?? last, last);
  const frame = frames?.[index];

  useEffect(() => {
    const created = L.map(container.current!, {
      // No starting view: the map stays blank until the place is known. Radar is translucent, so
      // tiles left over from another zoom level would show through. Without fading, Leaflet
      // removes those as soon as their replacements load.
      fadeAnimation: false,
      minZoom: 3,
      maxZoom: 11,
      scrollWheelZoom: false, // so scrolling the page doesn't get stuck on the map
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(created);
    map.current = created;
    const observer = new ResizeObserver(() => created.invalidateSize());
    observer.observe(container.current!);
    const tiles = layers.current;
    return () => {
      observer.disconnect();
      created.remove();
      map.current = null;
      marker.current = null;
      tiles.clear();
    };
  }, []);

  useEffect(() => {
    if (!place || !map.current) return;
    const center: L.LatLngTuple = [place.latitude, place.longitude];
    map.current.setView(center, 8);
    marker.current?.remove();
    marker.current = L.circleMarker(center, {
      radius: 7,
      color: "#fff",
      weight: 3,
      fillColor: "#c2255c",
      fillOpacity: 1,
    }).addTo(map.current);
  }, [place]);

  // Frames load when first shown and stay loaded, so replaying is smooth without fetching
  // two hours of tiles for someone who only wants the latest.
  useEffect(() => {
    if (!map.current || !frame || !frames) return;
    const current = new Set(frames.map(({ url }) => url));
    for (const [url, layer] of layers.current) {
      if (current.has(url)) continue;
      layer.remove();
      layers.current.delete(url);
    }
    if (!layers.current.has(frame.url)) {
      const layer = L.tileLayer(frame.url, {
        tileSize: 512,
        zoomOffset: -1,
        maxNativeZoom: 8, // the service stops at 7, which is 8 with the offset
        opacity: 0,
        attribution: '<a href="https://www.rainviewer.com/">RainViewer</a>',
      });
      layers.current.set(frame.url, layer.addTo(map.current));
    }
    for (const [url, layer] of layers.current) layer.setOpacity(url === frame.url ? OPACITY : 0);
  }, [frame, frames]);

  useEffect(() => {
    if (!playing || last < 1) return;
    const timer = setInterval(
      () => setSelected((old) => ((old ?? last) >= last ? 0 : (old ?? last) + 1)),
      FRAME_MS,
    );
    return () => clearInterval(timer);
  }, [playing, last]);

  const time =
    frame &&
    new Date(frame.time * 1000).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone,
      timeZoneName: "short",
    });

  return (
    <section className="pane" aria-label="Radar">
      <h2>Radar</h2>
      {error && (
        <p className="notice error" role="alert">
          {frames ? "Showing earlier radar. " : ""}
          {error}
        </p>
      )}
      <div className="map" ref={container} />
      {frames && last >= 0 && (
        <div className="playback">
          <button
            type="button"
            onClick={() => setPlaying(!playing)}
            aria-label={playing ? "Pause radar" : "Play radar"}
          >
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <input
            type="range"
            min={0}
            max={last}
            value={index}
            onChange={(event) => {
              const next = Number(event.target.value);
              setPlaying(false);
              setSelected(next === last ? null : next);
            }}
            aria-label="Radar time"
            aria-valuetext={time}
          />
          <output>{time}</output>
        </div>
      )}
    </section>
  );
}
