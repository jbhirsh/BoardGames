import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { heldDocument, openDocument, sharedWorker, type PageTextData } from '../pdfjs/documents';
import { present } from '../../shared/must.ts';

/** The reader's rulebook, keyed by PDF so each book gets a fresh one, with its pages' texts. */
export function useRulebookDocument(src: string, onFail: ((src: string) => void) | undefined) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const failedNow = useEffectEvent(() => onFail?.(src));
  const [ratio, setRatio] = useState(1.3);
  const texts = useRef(new Map<number, Promise<PageTextData>>());
  useEffect(() => {
    let cancelled = false as boolean;
    const fail = () => {
      if (cancelled) return;
      setFailed(true);
      failedNow();
    };
    const { port } = sharedWorker();
    // A worker that never started never answers, which would leave the
    // reader loading for good.
    port.addEventListener('error', fail);
    // A warmed book (warmPage) is shown as is, left open for the page. If
    // it failed, reopen once.
    const held = heldDocument(src);
    let task = held ? null : openDocument(src);
    if (held) texts.current = held.texts;
    const loaded = held
      ? held.promise.catch(() => {
          if (cancelled) throw new Error('closed');
          texts.current = new Map();
          task = openDocument(src);
          return task.promise;
        })
      : present(task).promise;
    loaded
      .then(async (pdf) => {
        const first = (await pdf.getPage(1)).getViewport({ scale: 1 });
        setRatio(first.height / first.width);
        setDoc(pdf);
      })
      .catch(fail);
    return () => {
      cancelled = true;
      port.removeEventListener('error', fail);
      held?.release();
      void task?.destroy();
    };
  }, [src]);

  return { doc, failed, ratio, texts };
}
