import { useEffect, useRef } from 'react';
import type { DocumentTab } from '../types/pdf';

interface ShortcutActions {
  /** El documento a la vista, o null en la portada. */
  currentTab: () => DocumentTab | null;
  toggleCommands: () => void;
  exportPdf: () => void;
  setZoom: (zoom: number) => void;
  undo: () => void;
  redo: () => void;
  /** Borra el objeto elegido; null si no hay ninguno. */
  deleteSelected: (() => void) | null;
  cancel: () => void;
}

/** Atajos de teclado: Ctrl + S, K, Z, Y, +, − y 0, Supr y Esc. */
export function useShortcuts(actions: ShortcutActions) {
  const latest = useRef(actions);
  latest.current = actions;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const { currentTab, toggleCommands, exportPdf, setZoom, undo, redo, deleteSelected, cancel } = latest.current;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggleCommands();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (currentTab()) exportPdf();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) {
        const cur = currentTab();
        if (cur) {
          e.preventDefault();
          setZoom(cur.zoom + 0.15);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === '-' || e.key === '_')) {
        const cur = currentTab();
        if (cur) {
          e.preventDefault();
          setZoom(cur.zoom - 0.15);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        if (currentTab()) {
          e.preventDefault();
          setZoom(1.0);
        }
        return;
      }
      if (!isTyping && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
        return;
      }
      if (!isTyping && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (!isTyping && (e.key === 'Delete' || e.key === 'Backspace') && deleteSelected) {
        e.preventDefault();
        deleteSelected();
      }
      if (e.key === 'Escape') {
        cancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
