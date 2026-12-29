import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Monitor, Moon, Sun } from 'lucide-react';
import { UiTheme } from '../types/pdf';

const THEMES: Array<{ id: UiTheme; label: string; Icon: typeof Sun }> = [
  { id: 'light', label: 'Claro', Icon: Sun },
  { id: 'dark', label: 'Oscuro', Icon: Moon },
  { id: 'auto', label: 'Automático', Icon: Monitor },
];

export const ThemeSwitch: React.FC<{ value: UiTheme; onChange: (t: UiTheme) => void }> = ({ value, onChange }) => (
  <div role="group" aria-label="Tema" className="inline-flex p-0.5 rounded-lg bg-app-hover">
    {THEMES.map(({ id, label, Icon }) => (
      <button
        key={id}
        type="button"
        aria-label={`Tema ${label.toLowerCase()}`}
        title={label}
        aria-pressed={value === id}
        onClick={() => onChange(id)}
        className={`inline-flex items-center justify-center w-9 h-8 max-md:w-11 max-md:h-11 rounded-md transition-colors duration-150 ${
          value === id ? 'bg-app-panel text-app-text shadow-sm' : 'text-app-muted hover:text-app-text'
        }`}
      >
        <Icon className="w-4 h-4" />
      </button>
    ))}
  </div>
);

/** El mismo dibujo que public/icon.svg. */
export const Logo: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => {
  const id = useId();
  return (
    <svg aria-hidden viewBox="0 0 512 512" className={`${className} shrink-0`}>
      <defs>
        <linearGradient id={`${id}fondo`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a4a50" />
          <stop offset="1" stopColor="#1c1c1e" />
        </linearGradient>
        <linearGradient id={`${id}pliegue`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e8452c" />
          <stop offset="1" stopColor="#ff9a6b" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="114" fill={`url(#${id}fondo)`} />
      <path d="M144 374h80l72-198h-80zM288 374h80l78-236h-80z" fill={`url(#${id}pliegue)`} />
      <path d="M66 138h80l78 236h-80zM216 176h80l72 198h-80z" fill="#fff" />
    </svg>
  );
};

interface MenuButtonProps {
  label: string;
  /** Contenido del botón. */
  trigger: React.ReactNode;
  triggerClassName?: string;
  align?: 'left' | 'right';
  side?: 'bottom' | 'top';
  width?: string;
  disabled?: boolean;
  children: React.ReactNode;
}

/**
 * Botón con menú. En escritorio se despliega junto al botón; en móvil sube desde abajo.
 * Se dibuja en <body> para que no lo recorte ninguna barra con desplazamiento.
 * Cualquier botón del menú lo cierra, salvo los que lleven `data-keep-open`.
 */
export const MenuButton: React.FC<MenuButtonProps> = ({
  label,
  trigger,
  triggerClassName = 'btn-icon',
  align = 'left',
  side = 'bottom',
  width = 'sm:w-64',
  disabled,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const [pos, setPos] = useState<React.CSSProperties>({});

  useLayoutEffect(() => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!open || !r) return;
    if (window.innerWidth < 640) return setPos({});
    const w = panelRef.current?.offsetWidth ?? 256;
    const left = align === 'right' ? r.right - w : r.left;
    setPos({
      left: Math.max(8, Math.min(left, window.innerWidth - w - 8)),
      ...(side === 'top'
        ? { bottom: window.innerHeight - r.top + 8, maxHeight: r.top - 16 }
        : { top: r.bottom + 8, maxHeight: window.innerHeight - r.bottom - 16 }),
    });
  }, [open, align, side]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!rootRef.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false);
    };
    const onResize = () => setOpen(false);
    window.addEventListener('resize', onResize);
    document.addEventListener('pointerdown', onDown, true);
    panelRef.current?.querySelector<HTMLElement>('button:not([disabled]), input')?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      btnRef.current?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...(panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])];
      if (!items.length) return;
      e.preventDefault();
      e.stopPropagation();
      const i = items.indexOf(document.activeElement as HTMLElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
    }
  };

  return (
    <div ref={rootRef} className="relative shrink-0" onKeyDown={onKeyDown}>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <>
            <div className="sm:hidden fixed inset-0 z-[55] bg-black/40" onClick={() => setOpen(false)} />
            <div
              id={panelId}
              ref={panelRef}
              role="group"
              aria-label={label}
              style={pos}
              onClick={(e) => {
                const b = (e.target as HTMLElement).closest('button');
                if (!b || b.closest('[data-keep-open]')) return;
                setOpen(false);
                btnRef.current?.focus({ preventScroll: true });
              }}
              className={`menu fixed z-[56] overflow-y-auto text-app-text max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[75dvh] max-sm:rounded-b-none max-sm:p-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:animate-[wicer-sheet_240ms_cubic-bezier(0.2,0.8,0.2,1)] sm:animate-[wicer-rise_150ms_ease-out] ${width}`}
            >
              {children}
            </div>
          </>,
          document.body
        )}
    </div>
  );
};

/** Nombre visible de cada tipo de elemento colocado sobre la página */
export const KIND_LABELS: Record<string, string> = {
  text: 'Texto',
  image: 'Imagen',
  signature: 'Firma',
  stamp: 'Sello',
  highlight: 'Resaltado',
  underline: 'Subrayado',
  strikeout: 'Tachado',
  rect: 'Rectángulo',
  ellipse: 'Elipse',
  cloud: 'Nube',
  line: 'Línea',
  arrow: 'Flecha',
  freehand: 'Trazo',
  'sticky-note': 'Nota',
  callout: 'Globo',
  link: 'Enlace',
  redaction: 'Censura',
  measurement: 'Medida',
  'form-field': 'Campo',
};
