import { useCallback, useEffect, useState } from 'react';

/** Aviso breve en pantalla, y una forma única de contar los errores. */
export function useToast() {
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [toast]);

  /** Ejecuta una acción mostrando siempre el error, si lo hay. */
  const runSafely = useCallback(
    async (action: () => unknown, failure: string) => {
      try {
        await action();
      } catch (err) {
        console.error(err);
        showToast(err instanceof Error && err.message ? `${failure} ${err.message}` : failure);
      }
    },
    [showToast]
  );

  return { toast, showToast, runSafely };
}

export type RunSafely = ReturnType<typeof useToast>['runSafely'];
