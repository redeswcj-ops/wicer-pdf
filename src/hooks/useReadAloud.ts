import { useState } from 'react';
import type { DocumentTab } from '../types/pdf';

/** Lee en voz alta la página a la vista. */
export function useReadAloud(activeTab: DocumentTab | null, showToast: (text: string) => void) {
  const [isSpeaking, setIsSpeaking] = useState(false);

  const toggleReadAloud = () => {
    if (!('speechSynthesis' in window) || !activeTab) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    const pageText = activeTab.nativeTextBlocks
      .filter((b) => b.pageIndex === activeTab.currentPage && !b.isDeleted)
      .map((b) => b.currentText)
      .join('. ');
    if (!pageText.trim()) {
      showToast('No hay texto seleccionable en esta página. Prueba OCR primero.');
      return;
    }
    const utter = new SpeechSynthesisUtterance(pageText);
    utter.lang = 'es-ES';
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  return { isSpeaking, toggleReadAloud };
}
