import { useCallback, useEffect, useMemo, useState } from 'react';
import { applySeoHeadForPath, matchSeoRoute } from '../services/seoRoutes';

/** Dirección de cada herramienta (/unir-pdf…), con su título y descripción. Cambiar de dirección lleva a la portada. */
export function useSeoPath(goHome: () => void) {
  const [currentSeoPath, setCurrentSeoPath] = useState(() => window.location.pathname);

  useEffect(() => {
    applySeoHeadForPath(currentSeoPath);
  }, [currentSeoPath]);

  useEffect(() => {
    const onPopState = () => {
      setCurrentSeoPath(window.location.pathname);
      goHome();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [goHome]);

  const navigateSeoPath = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setCurrentSeoPath(path);
    goHome();
  }, [goHome]);

  const activeSeoRoute = useMemo(() => matchSeoRoute(currentSeoPath), [currentSeoPath]);

  return { activeSeoRoute, navigateSeoPath };
}
