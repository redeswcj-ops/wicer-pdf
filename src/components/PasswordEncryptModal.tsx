import React, { useState } from 'react';
import { KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { Overlay } from './dialogs';
import { PdfPasswordProtectionConfig } from '../services/encryptionEngine';

interface PasswordEncryptModalProps {
  isOpen: boolean;
  docName: string;
  onClose: () => void;
  onConfirmEncrypt: (cfg: PdfPasswordProtectionConfig) => Promise<void>;
}

export const PasswordEncryptModal: React.FC<PasswordEncryptModalProps> = ({
  isOpen,
  docName,
  onClose,
  onConfirmEncrypt,
}) => {
  const [cfg, setCfg] = useState<PdfPasswordProtectionConfig>({
    mode: 'standard-pdf',
    userPassword: '',
    ownerPassword: '',
    allowPrinting: true,
    allowCopying: false,
    allowModifying: false,
    allowAnnotating: true,
    allowFillingForms: true,
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg.userPassword.trim()) {
      setErr('Introduce una contraseña de apertura.');
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      await onConfirmEncrypt(cfg);
      onClose();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Overlay label="Proteger con contraseña" onClose={onClose}>
      <div className="w-full max-w-lg rounded-2xl bg-app-panel border border-app-border shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-app-topbar border-b border-app-border">
          <div className="flex items-center gap-2 text-sm font-semibold text-app-text">
            <Lock className="w-4 h-4 text-app-accent" />
            <span>Proteger con contraseña</span>
          </div>
          <button type="button" onClick={onClose} className="btn-icon -mr-2" aria-label="Cerrar">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="space-y-1.5">
            <span className="text-app-sec font-medium text-xs">Formato</span>
            <div className="grid grid-cols-1 gap-2">
              {[
                {
                  id: 'standard-pdf' as const,
                  title: 'PDF con contraseña (recomendado)',
                  desc: 'Cifrado AES-256. Pide la contraseña en cualquier lector actual.',
                },
                {
                  id: 'aes256-html-capsule' as const,
                  title: 'Archivo para el navegador (.html)',
                  desc: 'Se abre con la contraseña en cualquier navegador, sin instalar nada.',
                },
                {
                  id: 'aes256-vault' as const,
                  title: 'Archivo privado de WICER (.aes256)',
                  desc: 'Solo se abre arrastrándolo a WICER PDF.',
                },
              ].map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    cfg.mode === opt.id
                      ? 'bg-app-accentsoft border-app-accent text-app-text'
                      : 'bg-app-card border-app-border text-app-sec hover:border-app-borderstrong'
                  }`}
                >
                  <input
                    type="radio"
                    name="encMode"
                    checked={cfg.mode === opt.id}
                    onChange={() => setCfg({ ...cfg, mode: opt.id })}
                    className="mt-0.5 accent-app-accent"
                  />
                  <div>
                    <div className="font-semibold text-app-text">{opt.title}</div>
                    <div className="text-xs text-app-muted">{opt.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-app-text font-semibold flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5 text-app-accent" /> Contraseña para abrir
              </span>
              <input
                type="password"
                required
                value={cfg.userPassword}
                onChange={(e) => setCfg({ ...cfg, userPassword: e.target.value })}
                placeholder=""
                className="field"
              />
            </label>

            {cfg.mode === 'standard-pdf' && (
              <label className="space-y-1">
                <span className="text-app-text font-semibold">Contraseña de permisos</span>
                <input
                  type="password"
                  value={cfg.ownerPassword}
                  onChange={(e) => setCfg({ ...cfg, ownerPassword: e.target.value })}
                  placeholder="Opcional"
                  className="field"
                />
              </label>
            )}
          </div>

          {cfg.mode === 'standard-pdf' && (
            <div className="p-3 rounded-xl bg-app-card border border-app-border space-y-2">
              <div className="text-xs font-semibold text-app-text">Permisos</div>
              <div className="grid grid-cols-2 gap-2 text-xs text-app-sec">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={cfg.allowPrinting}
                    onChange={(e) => setCfg({ ...cfg, allowPrinting: e.target.checked })}
                    className="accent-app-accent"
                  />
                  <span>Imprimir</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={cfg.allowCopying}
                    onChange={(e) => setCfg({ ...cfg, allowCopying: e.target.checked })}
                    className="accent-app-accent"
                  />
                  <span>Copiar texto</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={cfg.allowModifying}
                    onChange={(e) => setCfg({ ...cfg, allowModifying: e.target.checked })}
                    className="accent-app-accent"
                  />
                  <span>Modificar páginas</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={cfg.allowAnnotating}
                    onChange={(e) => setCfg({ ...cfg, allowAnnotating: e.target.checked })}
                    className="accent-app-accent"
                  />
                  <span>Comentar</span>
                </label>
              </div>
              <p className="text-xs text-app-muted">
                Estas restricciones dependen de que el lector las respete. Si no pones una contraseña de propietario
                distinta, quien abra el PDF podrá quitarlas.
              </p>
            </div>
          )}

          {err && <div className="p-2.5 rounded-lg bg-app-dangersoft border border-app-danger/35 text-app-danger font-medium">{err}</div>}

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-app-muted truncate max-w-[210px]">{docName}</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="btn btn-secondary"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn btn-primary"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{busy ? 'Protegiendo…' : 'Proteger y descargar'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </Overlay>
  );
};
