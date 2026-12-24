import { vi } from 'vitest';

/**
 * Fakes ResizeObserver: `resize(width)` reports a new content width to the
 * last observed element. vi.unstubAllGlobals() undoes it.
 */
export function stubResizeObserver(): { resize: (width: number) => void } {
  let resize: ((width: number) => void) | undefined;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      readonly cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb;
      }
      observe(target: Element) {
        resize = (width) =>
          this.cb(
            [{ target, contentRect: { width } } as unknown as ResizeObserverEntry],
            this as unknown as ResizeObserver,
          );
      }
      unobserve() {}
      disconnect() {}
    },
  );
  return {
    resize: (width) => {
      if (!resize) throw new Error('Nothing is observed yet');
      resize(width);
    },
  };
}
