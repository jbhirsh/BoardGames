import { useCallback, useEffect, useRef, useState } from 'react';
import { askWorker, waitsForSave, type Controller, type SaveState } from '../pdfjs/saved';

/** How long the service worker is given to answer before it counts as one that never will (an older one). */
export const NO_REPLY_MS = 1500;
/** How often a save under way is asked after again, in case the worker saving it was stopped. */
export const RECHECK_MS = 10_000;

/** What the rules page shows of a rulebook's place on this device. */
export interface OfflineSave {
  /** What its Save for offline item says, or null for no item. */
  state: SaveState | null;
  /**
   * Hidden but holding place until the saved check (never flashing Save) and until a first-visit
   * service worker takes charge.
   */
  hidden: boolean;
  /** Has the service worker save the rulebook, the reader's files with it. */
  save: () => void;
}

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
 * The rulebook's offline state and `save`. Shown from first paint with a worker and online, or
 * saved. No reply within NO_REPLY_MS: no item. While saving, re-asks every RECHECK_MS and on
 * return, as stopped workers never report.
 */
export function useOfflineSave(
  pdf: string,
  bytes: number | null,
  saved: boolean | 'asking',
  online: boolean,
): OfflineSave {
  const worker = useController();
  // Worker replies per rulebook, so a left tab's answer doesn't apply to the current one.
  const [heard, setHeard] = useState<Readonly<Record<string, SaveState>>>({});
  // A worker that didn't answer in time.
  const [silent, setSilent] = useState<Controller | null>(null);
  const hear = useCallback((src: string, state: SaveState) => setHeard((h) => ({ ...h, [src]: state })), []);
  const waits = waitsForSave(bytes);

  const ask = worker !== null && saved === false && online;
  useEffect(() => {
    if (!ask) return;
    const timer = setTimeout(() => setSilent(worker), NO_REPLY_MS);
    const stop = askWorker(worker, pdf, !waits, (state) => {
      clearTimeout(timer);
      setSilent((s) => (s === worker ? null : s));
      hear(pdf, state);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [ask, worker, pdf, waits, hear]);

  let state: SaveState | null = null;
  let hidden = false;
  if (saved === true) state = 'saved';
  else if (online && worker !== null) {
    state = heard[pdf] ?? (silent === worker ? null : waits ? 'unsaved' : 'saving');
    hidden = saved === 'asking';
  } else if (online && import.meta.env.PROD && navigator.serviceWorker) {
    // A first visit, the service worker installing: its place kept.
    state = waits ? 'unsaved' : 'saving';
    hidden = true;
  }

  const recheck = worker !== null && state === 'saving' && !hidden;
  useEffect(() => {
    if (!recheck) return;
    let stop = () => {};
    const again = () => {
      stop();
      stop = askWorker(worker, pdf, false, (answer) => hear(pdf, answer));
    };
    const timer = setInterval(again, RECHECK_MS);
    const shown = () => {
      if (document.visibilityState === 'visible') again();
    };
    document.addEventListener('visibilitychange', shown);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', shown);
      stop();
    };
  }, [recheck, worker, pdf, hear]);

  // Asked at the first manual save: Safari clears unpersisted storage after weeks unvisited.
  const persisted = useRef(false);
  const save = useCallback(() => {
    if (worker === null) return;
    if (!persisted.current) {
      persisted.current = true;
      navigator.storage?.persist?.().catch(() => {});
    }
    hear(pdf, 'saving');
    askWorker(worker, pdf, true, (answer) => hear(pdf, answer));
  }, [worker, pdf, hear]);

  return { state, hidden, save };
}
