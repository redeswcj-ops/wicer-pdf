import { useEffect, useState } from 'react';
import type { UiTheme } from '../types/pdf';

export function useTheme() {
  const [uiTheme, setUiTheme] = useState<UiTheme>(() => {
    const stored = localStorage.getItem('wicer_ui_theme');
    if (stored === 'light' || stored === 'dark' || stored === 'auto') return stored;
    // Temas de versiones anteriores
    if (stored === 'twilight') return 'dark';
    if (stored === 'daylight' || stored === 'sand') return 'light';
    return 'auto';
  });

  // Aplica el tema; en automático sigue al sistema mientras la app está abierta
  useEffect(() => {
    localStorage.setItem('wicer_ui_theme', uiTheme);
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = uiTheme === 'dark' || (uiTheme === 'auto' && system.matches);
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#242426' : '#ffffff');
    };
    apply();
    system.addEventListener('change', apply);
    return () => system.removeEventListener('change', apply);
  }, [uiTheme]);

  return [uiTheme, setUiTheme] as const;
}
