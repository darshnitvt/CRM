"use client";

import { useCallback, useEffect, useState } from "react";

export type AsyncState<T> = {
  data: T | null;
  error: unknown;
  loading: boolean;
  reload: () => void;
};

type Settled<T> = { key: string; data: T | null; error: unknown };

/**
 * Runs a Supabase query or rpc call and tracks loading and errors.
 * `deps` works like useEffect's dependency list.
 *
 * `loading` is derived during render by comparing the key of the request we
 * want with the key of the result we hold, so the effect never calls setState
 * synchronously (which would cascade renders).
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [tick, setTick] = useState(0);
  const [settled, setSettled] = useState<Settled<T>>({ key: "", data: null, error: null });

  // Cheap enough to compute every render; the deps here are ids, dates and flags.
  let serialised: string;
  try {
    serialised = JSON.stringify(deps);
  } catch {
    serialised = String(deps);
  }
  const key = `${serialised}#${tick}`;

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let cancelled = false;

    fn()
      .then((data) => {
        if (!cancelled) setSettled({ key, data, error: null });
      })
      .catch((error) => {
        if (!cancelled) setSettled({ key, data: null, error });
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return {
    data: settled.key === key ? settled.data : null,
    error: settled.key === key ? settled.error : null,
    loading: settled.key !== key,
    reload,
  };
}
