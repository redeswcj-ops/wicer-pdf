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
    <div className="max-w-3xl mx-auto my-6 p-8 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl text-slate-200 space-y-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-emerald-400" />
          <div>
            <h2 className="text-base font-bold text-white">Modo Lectura Líquida & Enfoque Biónico</h2>
            <p className="text-xs text-slate-400">
              Reconstrucción tipográfica adaptativa con fijación sacádica para lectura rápida sin fatiga.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleBionic}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              tab.bionicReading
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-slate-800 text-slate-300 border-slate-700'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{tab.bionicReading ? 'Bionic Activo' : 'Activar Bionic'}</span>
          </button>
          <button
            type="button"
            onClick={onExitReflow}
            className="px-3 py-1.5 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-slate-200"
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
          <section key={pIdx} className="space-y-3 pb-6 border-b border-slate-800/70 last:border-b-0">
            <div className="text-[11px] font-mono uppercase tracking-wider text-indigo-400">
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
                      ? 'text-lg font-bold text-white pt-2'
                      : 'text-base leading-relaxed text-slate-300'
                  }
                >
                  {tab.bionicReading && !isHeading
                    ? words.map((w, idx) => {
                        const { boldPart, restPart } = splitWordForBionic(w);
                        return (
                          <React.Fragment key={idx}>
                            <strong className="font-bold text-white">{boldPart}</strong>
                            <span className="text-slate-300/90">{restPart}</span>{' '}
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
