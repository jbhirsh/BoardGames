import { must } from '../../shared/must.ts';
// A reader's page draw order, like pdf.js's PDFRenderingQueue. One worker on slow phones draws one
// page at a time, most important first, so not all finish late.

/** Where a page's box is, in pixels from the top of the screen. */
export interface Place {
  top: number;
  bottom: number;
}

/** The order of the page a citation or a search asks for, which doesn't wait for a place. */
export const FIRST = -Infinity;

/** An order after every page on screen and before every page off it. */
export const OFF_SCREEN = 0;

/**
 * Draw priority, lowest first: the `urgent` cited or searched page, visible pages (more showing
 * first), then nearer offscreen ones. `screen` is screen height.
 */
export function drawOrder(place: Place, screen: number, urgent: boolean): number {
  if (urgent) return FIRST;
  const shown = Math.min(place.bottom, screen) - Math.max(place.top, 0);
  if (shown > 0) return -shown;
  return place.bottom <= 0 ? -place.bottom : place.top - screen;
}

/**
 * A page to draw: `order` is asked as places free, since positions change; `run` settles when over.
 */
export interface RenderJob {
  order: () => number;
  run: () => Promise<unknown>;
}

export interface RenderQueue {
  /** Adds a job; returns a call that takes it back out if it hasn't started. One that has is stopped by its own means, and its place goes to the next. */
  add: (job: RenderJob) => () => void;
  /** Starts what can start, in order: for a waiting job that has just been asked for. */
  next: () => void;
}

/**
 * Runs up to `limit` jobs, lowest order first, plus one FIRST job, so the requested page neither
 * waits nor blocks.
 */
export function renderQueue(limit: number): RenderQueue {
  const waiting: RenderJob[] = [];
  const running = { asked: 0, rest: 0 };
  // A job whose order can't be told (its page gone mid-unmount) goes after those on screen.
  const orderOf = (job: RenderJob) => {
    try {
      return job.order();
    } catch {
      return OFF_SCREEN;
    }
  };
  const next = () => {
    const orders = new Map(waiting.map((job) => [job, orderOf(job)]));
    // Compared rather than subtracted: FIRST less FIRST is no number.
    waiting.sort((a, b) => Math.sign(must(orders.get(a)) - must(orders.get(b))) || 0);
    for (const job of [...waiting]) {
      const lane = orders.get(job) === FIRST ? 'asked' : 'rest';
      if (running[lane] >= (lane === 'asked' ? 1 : limit)) {
        // Another asked-for page is being drawn; the rest still may be.
        if (lane === 'asked') continue;
        return;
      }
      waiting.splice(waiting.indexOf(job), 1);
      running[lane]++;
      void Promise.resolve()
        .then(job.run)
        .catch(() => {})
        .finally(() => {
          running[lane]--;
          next();
        });
    }
  };
  return {
    add: (job) => {
      waiting.push(job);
      // After the rest of the pages that came near with it have been added.
      queueMicrotask(next);
      return () => {
        const at = waiting.indexOf(job);
        if (at >= 0) waiting.splice(at, 1);
      };
    },
    next,
  };
}
