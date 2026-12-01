import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText } from './api';

/**
 * Una acción que no se puede lanzar dos veces a la vez (doble clic, Enter
 * repetido) y que deja su error a la vista en lugar de perderlo en la consola.
 */
export function useAction() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** `action` dice qué no se hizo si falla: «No se pudo pausar.» */
  const run = useCallback(async (fn: () => Promise<unknown>, action: string): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (err) {
      setError(errorText(err, action));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  return { run, busy, error, setError };
}

/**
 * Carga datos y guarda el error si falla. Si llega una respuesta vieja después
 * de una nueva (búsquedas rápidas), se descarta.
 */
export function useLoad<T>(fetcher: () => Promise<T>, deps: unknown[], delayMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(() => {
    const n = ++seq.current;
    return fetcher().then(
      (d) => {
        if (n !== seq.current) return;
        setData(d);
        setError(null);
      },
      (err) => {
        if (n !== seq.current) return;
        setError(errorText(err));
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (!delayMs) {
      load();
      return;
    }
    const t = setTimeout(load, delayMs);
    return () => clearTimeout(t);
  }, [load, delayMs]);

  return { data, error, reload: load };
}
