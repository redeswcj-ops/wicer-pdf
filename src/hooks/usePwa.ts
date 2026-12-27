import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Instalación de la app y estado de la conexión. */
export function usePwa() {
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [deferredPwaPrompt, setDeferredPwaPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPwaPrompt(e as BeforeInstallPromptEvent);
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const installPwa = async () => {
    if (!deferredPwaPrompt) return;
    await deferredPwaPrompt.prompt();
    setDeferredPwaPrompt(null);
  };

  return { isOnline, canInstallPwa: Boolean(deferredPwaPrompt), installPwa };
}

/** «Abrir con → WICER PDF» en el explorador de Windows. */
export function useLaunchedFiles(openFile: (name: string, bytes: Uint8Array) => Promise<void>) {
  useEffect(() => {
    const winWithLaunch = window as Window & {
      launchQueue?: {
        setConsumer: (cb: (params: { files?: Array<{ getFile: () => Promise<File> }> }) => void) => void;
      };
    };
    if (winWithLaunch.launchQueue) {
      winWithLaunch.launchQueue.setConsumer(async (launchParams) => {
        if (!launchParams.files || launchParams.files.length === 0) return;
        for (const handle of launchParams.files) {
          const file = await handle.getFile();
          const buf = new Uint8Array(await file.arrayBuffer());
          await openFile(file.name, buf);
        }
      });
    }
  }, [openFile]);
}
