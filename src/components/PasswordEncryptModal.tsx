import React, { useState } from 'react';
import { KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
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
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-950 border-b border-slate-800">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Lock className="w-4 h-4 text-emerald-400" />
            <span>Cifrado con Contraseña & Bóveda AES-256</span>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="space-y-1.5">
            <span className="text-slate-400 font-semibold uppercase text-[10px]">Modo Criptográfico</span>
            <div className="grid grid-cols-1 gap-2">
              {[
                {
                  id: 'standard-pdf' as const,
                  title: 'PDF Protegido Estándar (.pdf)',
                  desc: 'Pide contraseña al abrir en Adobe Reader, Foxit, Chrome, Edge y móviles + control de permisos.',
                },
                {
                  id: 'aes256-html-capsule' as const,
                  title: 'Cápsula Auto-Descifrable AES-256-GCM (.html)',
                  desc: 'Cifrado autenticado NIST AES-256-GCM (PBKDF2 250.000 iteraciones) abrible en cualquier navegador sin instalar nada.',
                },
                {
                  id: 'aes256-vault' as const,
                  title: 'Bóveda Binaria Pura AES-256-GCM (.aes256)',
                  desc: 'Contenedor cifrado binario reabrible arrastrándolo directamente a WICER PDF.',
                },
              ].map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    cfg.mode === opt.id
                      ? 'bg-indigo-600/15 border-indigo-500 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="encMode"
                    checked={cfg.mode === opt.id}
                    onChange={() => setCfg({ ...cfg, mode: opt.id })}
                    className="mt-0.5 accent-indigo-500"
                  />
                  <div>
                    <div className="font-bold">{opt.title}</div>
                    <div className="text-[11px] text-slate-400">{opt.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-slate-300 font-medium flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5 text-emerald-400" /> Contraseña de Apertura *
              </span>
              <input
                type="password"
                required
                value={cfg.userPassword}
                onChange={(e) => setCfg({ ...cfg, userPassword: e.target.value })}
                placeholder="Clave requerida para abrir"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
              />
            </label>

            {cfg.mode === 'standard-pdf' && (
              <label className="space-y-1">
                <span className="text-slate-300 font-medium">Contraseña Propietario (Permisos)</span>
                <input
                  type="password"
                  value={cfg.ownerPassword}
                  onChange={(e) => setCfg({ ...cfg, ownerPassword: e.target.value })}
                  placeholder="Opcional (por defecto igual)"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                />
              </label>
            )}
          </div>

          {cfg.mode === 'standard-pdf' && (
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <div className="text-[11px] font-bold text-slate-300">Restricciones y Permisos del Documento PDF</div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-300">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={cfg.allowPrinting}
                    onChange={(e) => setCfg({ ...cfg, allowPrinting: e.target.checked })}
                    className="accent-indigo-500"
                  />
                  <span>Permitir Impresión</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={cfg.allowCopying}
                    onChange={(e) => setCfg({ ...cfg, allowCopying: e.target.checked })}
                    className="accent-indigo-500"
                  />
                  <span>Permitir Copiar Texto</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={cfg.allowModifying}
                    onChange={(e) => setCfg({ ...cfg, allowModifying: e.target.checked })}
                    className="accent-indigo-500"
                  />
                  <span>Permitir Modificar Páginas</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={cfg.allowAnnotating}
                    onChange={(e) => setCfg({ ...cfg, allowAnnotating: e.target.checked })}
                    className="accent-indigo-500"
                  />
                  <span>Permitir Comentarios</span>
                </label>
              </div>
            </div>
          )}

          {err && <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-300">{err}</div>}

          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] text-slate-400 truncate max-w-[210px]">Origen: {docName}</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{busy ? 'Cifrando...' : 'Cifrar y Descargar'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
