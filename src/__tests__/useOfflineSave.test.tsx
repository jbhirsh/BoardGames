import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useOfflineSave } from '../hooks/useOfflineSave';

// Pandemic's 16 MB is too big to keep; Azul's 1.5 MB saves itself (the sizes the games answer gives).
const LARGE = '/rules/pandemic.pdf';
const SMALL = '/rules/azul.pdf';
const BYTES: Record<string, number> = { [LARGE]: 16_445_120, [SMALL]: 1_470_444 };

/** A controlling (or not, `controlling` false) service worker. */
function serviceWorker(controlling = true) {
  const postMessage = vi.fn<(message: { path: string; save: boolean }, transfer: Transferable[]) => void>();
  const container = Object.assign(new EventTarget(), { controller: controlling ? { postMessage } : null });
  Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
  return {
    asks: () => postMessage.mock.calls.map(([m]) => `${m.path} ${m.save ? 'save' : 'ask'}`),
    /** Takes charge of the page, as a first visit's worker does with clients.claim(). */
    claim: () =>
      act(() => {
        container.controller = { postMessage };
        container.dispatchEvent(new Event('controllerchange'));
      }),
  };
}

function hook(pdf: string, saved: boolean | 'asking' = false, online = true) {
  return renderHook(
    (p: { pdf: string; saved: boolean | 'asking'; online: boolean }) =>
      useOfflineSave(p.pdf, BYTES[p.pdf] ?? null, p.saved, p.online),
    { initialProps: { pdf, saved, online } },
  );
}

afterEach(() => {
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
  delete (navigator as { connection?: unknown }).connection;
});

describe('useOfflineSave', () => {
  it('asks the worker to save a small rulebook', () => {
    const sw = serviceWorker();
    hook(SMALL);
    expect(sw.asks()).toEqual([`${SMALL} save`]);
  });

  it('asks nothing for a large rulebook, a saved or unchecked one, or offline', () => {
    const sw = serviceWorker();
    hook(LARGE);
    hook(SMALL, true);
    hook(SMALL, 'asking');
    hook(SMALL, false, false);
    expect(sw.asks()).toEqual([]);
  });

  it('asks nothing while the browser saves data', () => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
    const sw = serviceWorker();
    hook(SMALL);
    expect(sw.asks()).toEqual([]);
  });

  it('asks once a first visit’s worker takes charge', () => {
    const sw = serviceWorker(false);
    hook(SMALL);
    expect(sw.asks()).toEqual([]);
    sw.claim();
    expect(sw.asks()).toEqual([`${SMALL} save`]);
  });

  it('does nothing without a service worker', () => {
    expect(() => hook(SMALL)).not.toThrow();
  });
});
