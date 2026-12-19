import React from 'react';
import { BookOpen, Sparkles } from 'lucide-react';
import { DocumentTab } from '../types/pdf';
import { splitWordForBionic } from '../services/beyondIntelligence';

interface ReflowReaderViewProps {
  tab: DocumentTab;
  onToggleBionic: () => void;
  onExitReflow: () => void;
}

export const ReflowReaderView: React.FC<ReflowReaderViewProps> = ({
  tab,
  onToggleBionic,
  onExitReflow,
}) => {
  return (
    <div className="max-w-3xl mx-auto my-4 p-8 rounded-3xl bg-app-panel border border-app-border shadow-lg text-app-text space-y-6">
      <div className="flex items-center justify-between border-b border-app-border pb-4">
        <div className="flex items-center gap-2.5">
          <BookOpen className="w-5 h-5 text-teal-600" />
          <div>
            <h2 className="text-base font-bold text-app-text">Modo Lectura Líquida & Enfoque Biónico</h2>
            <p className="text-xs text-app-muted">
              Reconstrucción tipográfica adaptativa con fijación sacádica para lectura rápida sin fatiga.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleBionic}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              tab.bionicReading
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-app-card text-app-text border-app-border hover:bg-app-hover'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{tab.bionicReading ? 'Bionic Activo' : 'Activar Bionic'}</span>
          </button>
          <button
            type="button"
            onClick={onExitReflow}
            className="px-3 py-1.5 rounded-xl text-xs font-medium bg-app-card hover:bg-app-hover border border-app-border text-app-text"
          >
            Volver al Lienzo PDF
          </button>
        </div>
      </div>

      {Array.from({ length: tab.pageCount }).map((_, pIdx) => {
        const blocks = tab.nativeTextBlocks
          .filter((b) => b.pageIndex === pIdx && !b.isDeleted && b.currentText.trim())
          .sort((a, b) => (Math.abs(a.y - b.y) > 0.008 ? a.y - b.y : a.x - b.x));

        return (
          <section key={pIdx} className="space-y-3 pb-6 border-b border-app-border last:border-b-0">
            <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-indigo-600">
              Página {pIdx + 1} de {tab.pageCount}
            </div>
            {blocks.map((blk) => {
              const isHeading = blk.fontSizePt >= 12.2 || blk.bold;
              const words = blk.currentText.split(/\s+/);

              return (
                <p
                  key={blk.id}
                  className={
                    isHeading
                      ? 'text-lg font-bold text-app-text pt-2'
                      : 'text-base leading-relaxed text-app-sec'
                  }
                >
                  {tab.bionicReading && !isHeading
                    ? words.map((w, idx) => {
                        const { boldPart, restPart } = splitWordForBionic(w);
                        return (
                          <React.Fragment key={idx}>
                            <strong className="font-bold text-app-text">{boldPart}</strong>
                            <span>{restPart}</span>{' '}
                          </React.Fragment>
                        );
                      })
                    : blk.currentText}
                </p>
              );
            })}
          </section>
        );
      })}
    </div>
  );
};
