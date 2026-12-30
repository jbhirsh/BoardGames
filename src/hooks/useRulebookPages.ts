import { useEffect, useState } from 'react';
import { openDocument } from '../pdfjs/documents';

/** How many pages are drawn for the owner to turn through, and how wide each is, in pixels. */
export const PAGES_SHOWN = 20;
const PAGE_WIDTH = 480;

/**
 * A reviewed rulebook's first pages, drawn small in the owner's browser (#503): the server never opens the stranger's
 * PDF.
 */
export interface RulebookPages {
  /** The pages drawn so far, each a data address. */
  pictures: string[];
  /** The PDF's page count, once it has opened. */
  pages: number | null;
  /** Whether the PDF couldn't be opened or drawn. */
  failed: boolean;
}

const NONE: RulebookPages = { pictures: [], pages: null, failed: false };

/** Opens the PDF at `src` and draws its first pages as they come, one after another. */
export function useRulebookPages(src: string): RulebookPages {
  // What was drawn is kept with the address it came from: a new address reads as nothing drawn yet.
  const [drawn, setState] = useState<RulebookPages & { src: string }>({ src, ...NONE });
  useEffect(() => {
    let cancelled = false;
    // Read by a call after an await: the cleanup may have run while it waited.
    const gone = () => cancelled;
    const task = openDocument(src);
    void (async () => {
      try {
        const doc = await task.promise;
        if (gone()) return;
        setState((s) => ({ ...(s.src === src ? s : { src, ...NONE }), pages: doc.numPages }));
        for (let n = 1; n <= Math.min(doc.numPages, PAGES_SHOWN); n++) {
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: PAGE_WIDTH / base.width });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          await page.render({ canvas, viewport }).promise;
          if (gone()) return;
          const picture = canvas.toDataURL('image/webp', 0.7);
          setState((s) => ({ ...s, pictures: [...s.pictures, picture] }));
        }
      } catch {
        if (!gone()) setState((s) => ({ ...(s.src === src ? s : { src, ...NONE }), failed: true }));
      }
    })();
    return () => {
      cancelled = true;
      void task.destroy();
    };
  }, [src]);
  if (drawn.src !== src) return NONE;
  const { pictures, pages, failed } = drawn;
  return { pictures, pages, failed };
}
