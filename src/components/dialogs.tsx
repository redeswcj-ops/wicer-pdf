import React, { useEffect, useId, useRef, useState } from 'react';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface OverlayProps {
  label: string;
  onClose: () => void;
  /** Cerrar al pulsar fuera. Desactivado en formularios para no perder lo escrito. */
  dismissOnBackdrop?: boolean;
  className?: string;
  children: React.ReactNode;
}

/** Fondo común de todas las ventanas: retiene el foco, cierra con Esc y devuelve el foco al salir. */
export const Overlay: React.FC<OverlayProps> = ({ label, onClose, dismissOnBackdrop, className = 'z-[60]', children }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = ref.current;
    if (root && !root.contains(document.activeElement)) {
      const target = root.querySelector<HTMLElement>('[data-autofocus], input:not([type="radio"]):not([type="checkbox"]):not([type="file"]):not([type="hidden"]), textarea');
      (target ?? root).focus();
    }
    return () => previous?.focus?.();
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !ref.current) return;
    const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === ref.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onMouseDown={(e) => {
        if (dismissOnBackdrop && e.target === e.currentTarget) onClose();
      }}
      className={`touch-area fixed inset-0 ${className} bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 outline-none [&>*]:max-h-[92dvh] [&>*]:overflow-y-auto max-sm:[&>*]:rounded-b-none max-sm:[&>*]:max-w-none max-sm:[&>*]:animate-[wicer-sheet_240ms_cubic-bezier(0.2,0.8,0.2,1)] sm:[&>*]:animate-[wicer-rise_200ms_cubic-bezier(0.2,0.8,0.2,1)]`}
    >
      {children}
    </div>
  );
};

interface TextRequest {
  title: string;
  message?: string;
  label: string;
  defaultValue?: string;
  placeholder?: string;
  password?: boolean;
  confirmLabel?: string;
}

interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
}

type Pending =
  | { id: number; kind: 'text'; req: TextRequest; resolve: (v: string | null) => void }
  | { id: number; kind: 'confirm'; req: ConfirmRequest; resolve: (v: boolean) => void };

let queue: Pending[] = [];
let nextId = 1;
let notify: (() => void) | null = null;

const push = (p: Pending) => {
  queue = [...queue, p];
  notify?.();
};

/** Pide un texto en una ventana propia. Devuelve null si se cancela. */
export const askText = (req: TextRequest) =>
  new Promise<string | null>((resolve) => push({ id: nextId++, kind: 'text', req, resolve }));

export const askConfirm = (req: ConfirmRequest) =>
  new Promise<boolean>((resolve) => push({ id: nextId++, kind: 'confirm', req, resolve }));

export const askPassword = (message: string) =>
  askText({
    title: 'Documento protegido',
    message,
    label: 'Contraseña',
    password: true,
    confirmLabel: 'Abrir',
  });

const DialogCard: React.FC<{ item: Pending; onDone: () => void }> = ({ item, onDone }) => {
  const [value, setValue] = useState(item.kind === 'text' ? item.req.defaultValue ?? '' : '');
  const inputId = useId();
  const finish = (accepted: boolean) => {
    onDone();
    if (item.kind === 'text') item.resolve(accepted ? value : null);
    else item.resolve(accepted);
  };
  const isText = item.kind === 'text';

  return (
    <Overlay label={item.req.title} onClose={() => finish(false)} className="z-[80]">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          finish(true);
        }}
        className="w-full max-w-md rounded-2xl bg-app-panel border border-app-border shadow-2xl p-6"
      >
        <h2 className="text-lg font-semibold tracking-tight text-app-text">{item.req.title}</h2>
        {item.req.message && (
          <p className="mt-2 text-sm leading-relaxed text-app-sec whitespace-pre-line break-words">{item.req.message}</p>
        )}
        {item.kind === 'text' && (
          <div className="mt-4">
            <label htmlFor={inputId} className="block mb-1.5 text-xs font-medium text-app-sec">
              {item.req.label}
            </label>
            <input
              id={inputId}
              type={item.req.password ? 'password' : 'text'}
              autoComplete="off"
              value={value}
              placeholder={item.req.placeholder}
              onChange={(e) => setValue(e.target.value)}
              onFocus={(e) => e.target.select()}
              className="field"
            />
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={() => finish(false)} className="btn btn-secondary">
            {(!isText && item.req.cancelLabel) || 'Cancelar'}
          </button>
          <button type="submit" data-autofocus={isText ? undefined : true} className="btn btn-primary">
            {item.req.confirmLabel ?? 'Aceptar'}
          </button>
        </div>
      </form>
    </Overlay>
  );
};

/** Se monta una sola vez, en la raíz de la app. */
export const DialogHost: React.FC = () => {
  const [, refresh] = useState(0);
  useEffect(() => {
    notify = () => refresh((n) => n + 1);
    notify();
    return () => {
      notify = null;
    };
  }, []);
  const item = queue[0];
  if (!item) return null;
  return (
    <DialogCard
      key={item.id}
      item={item}
      onDone={() => {
        queue = queue.filter((q) => q !== item);
        notify?.();
      }}
    />
  );
};
