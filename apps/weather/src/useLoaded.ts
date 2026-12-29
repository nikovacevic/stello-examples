import { useEffect, useState } from "react";

export interface Loaded<T> {
  data: T | null;
  error: string | null;
}

const EMPTY = { data: null, error: null };

/**
 * Load something now and again every `minutes`. `key` identifies what is being loaded: when it
 * changes, the old data is dropped. A `null` key loads nothing. If a later refresh fails, the
 * last good data is kept alongside the error.
 */
export function useLoaded<T>(
  key: string | null,
  load: (signal: AbortSignal) => Promise<T>,
  minutes: number,
): Loaded<T> {
  const [state, setState] = useState<Loaded<T> & { key: string | null }>({ ...EMPTY, key });

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const data = await load(controller.signal);
        if (!controller.signal.aborted) setState({ key, data, error: null });
      } catch (error) {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        setState((old) => ({ key, data: old.key === key ? old.data : null, error: message }));
      }
    };
    refresh();
    const timer = setInterval(refresh, minutes * 60_000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
    // `key` stands in for everything `load` depends on.
  }, [key, minutes]);

  return state.key === key ? state : EMPTY;
}
