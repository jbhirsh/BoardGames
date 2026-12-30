import { useEffect, useState } from 'react';
import { askWorker, waitsForSave, type Controller } from '../pdfjs/saved';

/** The service worker in charge of the page, followed as one takes charge (clients.claim() on a first visit). */
function useController(): Controller | null {
  const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  const [controller, setController] = useState<Controller | null>(() => sw?.controller ?? null);
  useEffect(() => {
    if (!sw) return;
    const change = () => setController(sw.controller);
    sw.addEventListener('controllerchange', change);
    return () => sw.removeEventListener('controllerchange', change);
  }, [sw]);
  return controller;
}

/**
 * Has the service worker save a small rulebook, the reader's files with it, so it reads offline. A
 * large one (or any under data saver, waitsForSave) isn't saved; its Download button keeps a copy.
 */
export function useOfflineSave(pdf: string, bytes: number | null, saved: boolean | 'asking', online: boolean): void {
  const worker = useController();
  const waits = waitsForSave(bytes);
  const ask = worker !== null && saved === false && online && !waits;
  useEffect(() => {
    // Nothing is shown of it, so the worker's answers aren't followed.
    if (ask) return askWorker(worker, pdf, true, () => {});
  }, [ask, worker, pdf]);
}
