import { useCallback, useEffect, useState } from 'react';

/**
 * A tiny localStorage-backed state hook with JSON serialisation.
 * Reads lazily on first render and writes on every change.
 */
export function useLocalStorage<T>(
  key: string,
  initialValue: T
): [T, (value: T | ((previous: T) => T)) => void] {
  const [stored, setStored] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return initialValue;
      return JSON.parse(raw) as T;
    } catch {
      return initialValue;
    }
  });

  const setValue = useCallback(
    (value: T | ((previous: T) => T)) => {
      setStored((previous) => {
        const next = typeof value === 'function' ? (value as (previous: T) => T)(previous) : value;
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Storage may be unavailable in private mode — keep in-memory state.
        }
        return next;
      });
    },
    [key]
  );

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(stored));
    } catch {
      // ignore
    }
  }, [key, stored]);

  return [stored, setValue];
}
