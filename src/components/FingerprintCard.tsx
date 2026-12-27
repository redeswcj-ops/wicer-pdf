import React, { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Fingerprint } from 'lucide-react';
import { triggerBlobDownload } from '../services/conversionAndOcr';
import { computeSha256Hex, parseSha256 } from '../services/securityAndPii';

interface FingerprintCardProps {
  /** Descarga el PDF y devuelve exactamente lo descargado; null si no se completó. */
  onDownload: () => Promise<{ name: string; bytes: Uint8Array } | null>;
}

/** Huella SHA-256 de un archivo: permite saber después si ha cambiado, no quién lo hizo. */
export const FingerprintCard: React.FC<FingerprintCardProps> = ({ onDownload }) => {
  const [made, setMade] = useState<{ name: string; hash: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expected, setExpected] = useState('');
  const [checked, setChecked] = useState<{ name: string; hash: string } | null>(null);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const expectedHash = parseSha256(expected);
  const matches = checked && expectedHash === checked.hash;

  const create = async () => {
    setBusy(true);
    try {
      const file = await onDownload();
      if (file) setMade({ name: file.name, hash: await computeSha256Hex(file.bytes) });
    } finally {
      setBusy(false);
    }
  };

  const check = async (file: File) => {
    setError('');
    try {
      setChecked({ name: file.name, hash: await computeSha256Hex(new Uint8Array(await file.arrayBuffer())) });
    } catch {
      setChecked(null);
      setError('No se pudo leer ese archivo.');
    }
  };

  return (
    <div className="p-3 rounded-xl bg-app-card border border-app-border space-y-3 text-xs">
      <div className="space-y-1">
        <div className="flex items-center gap-1.5 font-semibold text-app-text">
          <Fingerprint className="w-4 h-4 text-app-accent" />
          <span>Huella del archivo (SHA-256)</span>
        </div>
        <p className="text-app-sec leading-relaxed">
          Un código único del archivo: si cambia un solo dato, la huella es otra. Sirve para detectar cambios; no es una
          firma ni dice quién lo creó.
        </p>
      </div>

      <button type="button" disabled={busy} onClick={() => void create()} className="btn btn-primary w-full">
        {busy ? 'Preparando…' : 'Descargar PDF con su huella'}
      </button>

      {made && (
        <div className="p-2.5 rounded-lg bg-app-panel border border-app-border space-y-2">
          <div className="text-app-sec break-words">{made.name}</div>
          <code className="block break-all text-app-text select-all">{made.hash}</code>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-secondary flex-1"
              onClick={() =>
                void navigator.clipboard.writeText(made.hash).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                })
              }
            >
              {copied ? 'Copiada' : 'Copiar'}
            </button>
            <button
              type="button"
              className="btn btn-secondary flex-1"
              onClick={() =>
                triggerBlobDownload(
                  new Blob([`${made.hash}  ${made.name}\n`], { type: 'text/plain;charset=utf-8' }),
                  `${made.name}.sha256.txt`
                )
              }
            >
              Guardar en .txt
            </button>
          </div>
        </div>
      )}

      <div className="pt-3 border-t border-app-border space-y-2">
        <label htmlFor="expected-hash" className="block font-semibold text-app-text">
          Comprobar un archivo
        </label>
        <input
          id="expected-hash"
          type="text"
          value={expected}
          onChange={(e) => setExpected(e.target.value)}
          placeholder="Pega aquí la huella original"
          spellCheck={false}
          autoComplete="off"
          className="field w-full"
        />
        <button type="button" className="btn btn-secondary w-full" onClick={() => fileRef.current?.click()}>
          Elegir archivo
        </button>
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void check(file);
          }}
        />
        <div role="status" className="space-y-1">
          {error && <p className="text-app-danger">{error}</p>}
          {checked && (
            <>
              {expectedHash ? (
                <p
                  className={`flex items-start gap-1.5 font-semibold ${matches ? 'text-app-text' : 'text-app-danger'}`}
                >
                  {matches ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-app-accent" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  {matches ? 'Coincide: el archivo no ha cambiado.' : 'No coincide: no es el mismo archivo o ha cambiado.'}
                </p>
              ) : (
                <p className="text-app-sec">
                  {expected.trim() ? 'Lo que has pegado no es una huella SHA-256.' : 'Pega la huella original para compararla.'}
                </p>
              )}
              <p className="text-app-sec break-words">{checked.name}</p>
              <code className="block break-all text-app-text select-all">{checked.hash}</code>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
