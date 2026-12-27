import React, { useEffect, useRef, useState } from 'react';
import { GitCompare, Upload, X } from 'lucide-react';
import {
  ADDED_COLOR,
  type PageDiffReport,
  REMOVED_COLOR,
  comparePdfs,
  currentVersion,
} from '../services/comparePdfs';
import { loadPdfProxy } from '../services/pdfEngine';
import { unlockPdf } from '../services/unlockPdf';
import type { DocumentTab } from '../types/pdf';
import { askPassword } from './dialogs';

const percent = (value: number) => {
  if (value === 0) return '0 %';
  if (value < 0.01) return 'Menos del 0,01 %';
  return `${value.toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`;
};

const pageTitle = ({ pageA, pageB, changed }: PageDiffReport) => {
  if (pageA === undefined) return `Página nueva (${pageB} del segundo PDF)`;
  if (pageB === undefined) return `Página ${pageA}: quitada`;
  const place = pageA === pageB ? `Página ${pageA}` : `Página ${pageA} (ahora la ${pageB})`;
  return `${place}: ${changed ? 'con cambios' : 'sin cambios'}`;
};

const Dot: React.FC<{ color: string }> = ({ color }) => (
  <span aria-hidden="true" className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
);

const LineList: React.FC<{ title: string; color: string; sign: string; lines: string[]; empty: string }> = ({
  title,
  color,
  sign,
  lines,
  empty,
}) => (
  <section className="p-3.5 rounded-xl bg-app-card space-y-2">
    <h3 className="flex items-center gap-2 text-sm font-semibold text-app-text">
      <Dot color={color} />
      {title} ({lines.length})
    </h3>
    {lines.length === 0 ? (
      <p className="text-xs text-app-sec">{empty}</p>
    ) : (
      <ul className="space-y-1.5">
        {lines.map((line, i) => (
          <li key={i} className="text-xs text-app-text bg-app-panel border border-app-border px-2.5 py-2 rounded-lg break-words">
            {sign} {line}
          </li>
        ))}
      </ul>
    )}
  </section>
);

type Status =
  | { step: 'idle' }
  | { step: 'working'; text: string }
  | { step: 'error'; text: string }
  | { step: 'done'; name: string; reports: PageDiffReport[] };

/** Compara el documento abierto, tal como está ahora, con otro PDF. */
export const CompareDialog: React.FC<{ tab: DocumentTab; onClose: () => void }> = ({ tab, onClose }) => {
  const [status, setStatus] = useState<Status>({ step: 'idle' });
  const [pageIdx, setPageIdx] = useState(0);
  const [view, setView] = useState<'changes' | 'side-by-side'>('changes');
  const inputRef = useRef<HTMLInputElement>(null);
  const openRef = useRef(true);

  useEffect(() => {
    openRef.current = true;
    return () => {
      openRef.current = false;
    };
  }, []);

  const compareWith = async (file: File) => {
    const update = (next: Status) => {
      if (openRef.current) setStatus(next);
    };
    update({ step: 'working', text: 'Preparando los documentos…' });

    let second: { name: string; bytes: Uint8Array };
    try {
      second = await unlockPdf(file.name, new Uint8Array(await file.arrayBuffer()), askPassword);
      await (await loadPdfProxy(second.bytes)).destroy();
    } catch (err) {
      console.warn(err);
      const needsPassword = err instanceof Error && err.message.includes('hace falta la contraseña');
      update({
        step: 'error',
        text: needsPassword
          ? `No se ha comparado «${file.name}»: hace falta su contraseña.`
          : `No se ha podido abrir «${file.name}». Puede que esté dañado o que no sea un PDF.`,
      });
      return;
    }

    try {
      const reports = await comparePdfs(await currentVersion(tab), second, (page, total) =>
        update({ step: 'working', text: `Comparando la página ${page} de ${total}…` })
      );
      if (!openRef.current) return;
      setPageIdx(Math.max(0, reports.findIndex((r) => r.changed)));
      update({ step: 'done', name: second.name, reports });
    } catch (err) {
      console.error(err);
      update({ step: 'error', text: 'No se han podido comparar los documentos. Vuelve a intentarlo.' });
    }
  };

  const reports = status.step === 'done' ? status.reports : [];
  const rep = reports[pageIdx];
  const changedCount = reports.filter((r) => r.changed).length;
  const working = status.step === 'working';

  return (
    <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl bg-app-panel border border-app-border shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 bg-app-topbar border-b border-app-border">
        <div className="flex items-center gap-2 text-sm font-semibold text-app-text">
          <GitCompare className="w-4 h-4 text-app-accent" />
          <h2>Comparar dos versiones</h2>
        </div>
        <button type="button" onClick={onClose} className="btn-icon -mr-2" aria-label="Cerrar">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-5 py-3 border-b border-app-border flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          data-autofocus
          disabled={working}
          onClick={() => inputRef.current?.click()}
          className={`btn ${rep ? 'btn-secondary' : 'btn-primary'} max-sm:w-full`}
        >
          <Upload className="w-4 h-4" />
          {rep ? 'Elegir otro PDF' : 'Elegir el segundo PDF'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf,.aes256"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Permite volver a elegir el mismo archivo.
            e.target.value = '';
            if (file) void compareWith(file);
          }}
        />

        {rep && (
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
            <div role="group" aria-label="Forma de ver" className="flex bg-app-card p-1 rounded-lg max-sm:w-full">
              {(
                [
                  ['changes', 'Cambios'],
                  ['side-by-side', 'Lado a lado'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors duration-150 max-sm:flex-1 ${
                    view === id ? 'bg-app-panel text-app-text shadow-sm' : 'text-app-sec hover:text-app-text'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <select
              aria-label="Página"
              value={pageIdx}
              onChange={(e) => setPageIdx(Number(e.target.value))}
              className="field !w-auto max-sm:!w-full"
            >
              {reports.map((r, idx) => (
                <option key={idx} value={idx}>
                  {pageTitle(r)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {status.step === 'working' && (
          <p role="status" className="py-16 text-center text-sm text-app-sec">
            {status.text}
          </p>
        )}
        {status.step === 'error' && (
          <p role="alert" className="py-16 text-center text-sm text-app-danger">
            {status.text}
          </p>
        )}
        {status.step === 'idle' && (
          <div className="py-14 text-center space-y-1.5">
            <p className="text-sm text-app-text">Elige otra versión de «{tab.name}» para ver qué ha cambiado.</p>
            <p className="text-xs text-app-sec">Se tienen en cuenta los cambios que hayas hecho aquí, aunque no los hayas exportado.</p>
          </div>
        )}
        {status.step === 'done' && rep && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 flex justify-center items-start bg-app-canvas p-4 rounded-xl">
              {view === 'changes' ? (
                <img
                  src={rep.diffImageUrl}
                  alt={`Cambios. ${pageTitle(rep)}`}
                  className="max-h-[58vh] max-w-full object-contain rounded shadow-md"
                />
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ['Tu documento', rep.imgDataUrlA, rep.pageA],
                      ['Segundo PDF', rep.imgDataUrlB, rep.pageB],
                    ] as const
                  ).map(([label, src, page]) => (
                    <figure key={label}>
                      <figcaption className="text-xs font-medium text-app-sec mb-1.5 text-center">
                        {page === undefined ? label : `${label}, página ${page}`}
                      </figcaption>
                      {page === undefined ? (
                        <p className="py-16 px-3 text-center text-xs text-app-sec">No tiene esta página.</p>
                      ) : (
                        <img
                          src={src}
                          alt={`${label}, página ${page}`}
                          className="max-h-[54vh] max-w-full object-contain rounded shadow-md"
                        />
                      )}
                    </figure>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <section className="p-3.5 rounded-xl bg-app-card">
                <p role="status" className="text-base font-semibold text-app-text">
                  {changedCount === 0
                    ? 'No hay diferencias'
                    : reports.length === 1
                      ? 'Hay cambios'
                      : `${changedCount} de ${reports.length} páginas con cambios`}
                </p>
                <p className="text-xs text-app-sec mt-1 break-words">Comparado con «{status.name}»</p>
                <p className="text-xs text-app-sec mt-1">
                  Superficie distinta en esta página: {percent(rep.changedPixelRatioPct)}
                </p>
                {rep.renumbered && (
                  <p className="text-xs text-app-sec mt-1">El número de página ha cambiado, pero no se cuenta como cambio.</p>
                )}
                {view === 'changes' && (
                  <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-app-text mt-3">
                    <span className="flex items-center gap-1.5">
                      <Dot color={ADDED_COLOR} /> Verde: añadido
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Dot color={REMOVED_COLOR} /> Rojo: quitado
                    </span>
                  </p>
                )}
              </section>
              <LineList
                title="Texto añadido"
                color={ADDED_COLOR}
                sign="+"
                lines={rep.addedLines}
                empty="No hay texto nuevo en esta página."
              />
              <LineList
                title="Texto quitado"
                color={REMOVED_COLOR}
                sign="−"
                lines={rep.removedLines}
                empty="No se ha quitado texto en esta página."
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
