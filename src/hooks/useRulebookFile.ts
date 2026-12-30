import { useCallback, useEffect, useRef, useState } from 'react';
import { reportRulebookFailure } from '../client/loadFailures';
import { head, outOfReach, savedCopy } from '../pdfjs/saved';
import type { Rulebook } from '../utils/rulebooks';
import { useOfflineSave } from './useOfflineSave';
import { useOnline } from './useOnline';
import { present } from '../../shared/must.ts';

/**
 * The PDF's HEAD, asked once per reader (`attempt`). `reached` lets a failing reader check
 * outOfReach without a second HEAD, reporting a dead network sooner.
 */
function usePdfHead(pdf: string, attempt: number, wanted: boolean) {
  const answer = useRef<{ pdf: string; attempt: number; reached: Promise<boolean> } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    answer.current = { pdf, attempt, reached: head(pdf, controller.signal).then((res) => res !== null) };
    return () => controller.abort();
  }, [pdf, attempt, wanted]);
  /** Whether the network answered this reader's HEAD, or a new one if it hasn't been sent. */
  return useCallback((of: string, at: number) => {
    const a = present(answer.current);
    return a.pdf === of && a.attempt === at ? a.reached : head(of).then((res) => res !== null);
  }, []);
}

/**
 * Whether the rulebook is saved, for the offline notice. Re-asked when going
 * offline ('asking' unless already saved). Other tabs keep their last answer meanwhile, so notices
 * don't flicker.
 */
function useSaved(pdf: string, online: boolean): boolean | 'asking' {
  const [known, setKnown] = useState<{ pdf: string; online: boolean; saved: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    void savedCopy(pdf).then((saved) => {
      if (live) setKnown({ pdf, online, saved });
    });
    return () => {
      live = false;
    };
  }, [pdf, online]);
  if (known === null) return 'asking';
  if (known.pdf === pdf && known.online !== online && !known.saved) return 'asking';
  return known.saved;
}

/** The open rulebook as a file: whether the reader could show it, and its copy saved for offline. */
export function useRulebookFile(book: Rulebook | undefined) {
  // The unshowable rulebook, and whether for lack of network (undefined until known). Forgotten
  // when another opens (a fresh reader may load) or the network returns.
  const [failure, setFailure] = useState<{ pdf: string; unreachable?: boolean } | null>(null);
  // Readers given that other go: a new one each, keyed by it.
  const [attempt, setAttempt] = useState(0);
  if (failure !== null && failure.pdf !== book?.pdf) setFailure(null);
  const reached = usePdfHead(book?.pdf ?? '', attempt, book !== undefined);
  const size = book?.bytes ?? null;
  const online = useOnline();
  const saved = useSaved(book?.pdf ?? '', online);
  useOfflineSave(book?.pdf ?? '', size, saved, online);
  const readerFails = useCallback(
    (pdf: string) => {
      // This failure, and not one after it, is what the answer is for.
      const mine = { pdf };
      setFailure(mine);
      void outOfReach(pdf, () => reached(pdf, attempt)).then((unreachable) => {
        reportRulebookFailure(pdf, !unreachable);
        setFailure((f) => (f === mine ? { pdf, unreachable } : f));
      });
    },
    [reached, attempt],
  );
  // A failed rulebook retries when the network returns. While it's failed, citations open the PDF
  // (a jump would hit the note). A fresh reader takes them again.
  const failed = failure !== null;
  useEffect(() => {
    if (!failed) return;
    const retry = () => {
      setFailure(null);
      setAttempt((n) => n + 1);
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [failed]);
  return { failure, attempt, failed, saved, readerFails };
}
