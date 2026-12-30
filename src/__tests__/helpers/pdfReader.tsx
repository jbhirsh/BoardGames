import { vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import PdfReader from '../../components/PdfReader';
import { pdf } from './pdfjsFake';

// The worker's port: one for the whole module, as in the app.
export const ports: EventTarget[] = [];
// Each page's visibility callback, so a test can scroll a page away.
export const observers: ((e: { isIntersecting: boolean }[]) => void)[] = [];
// What each page's observer was made with, and how many have let go.
export const watching = { options: [] as unknown[], disconnected: 0, resizeDisconnected: 0 };
// The column's size callback, so a test can turn the phone.
export let resize: (width: number) => void = () => {};

/** A fresh fake pdf.js, and the browser's worker and observers stood in. */
export function stubReader() {
  pdf.pages = [];
  pdf.fail = false;
  pdf.failPage = 0;
  pdf.destroyed = 0;
  pdf.renders = 0;
  pdf.rendered = [];
  pdf.failRender = 0;
  pdf.slowPage = 0;
  pdf.heights = [];
  pdf.paint = null;
  pdf.away = false;
  pdf.stepwise = false;
  pdf.steps = [];
  pdf.slowText = 0;
  pdf.opened = [];
  pdf.calls = [];
  pdf.drawn = [];
  pdf.hangFrom = '';
  pdf.failNext = '';
  pdf.slowDoc = '';
  pdf.renderArgs = [];
  pdf.textCancels = 0;
  pdf.textLayers = 0;
  pdf.layerHolds = [];
  pdf.pageAsks = [];
  watching.resizeDisconnected = 0;
  observers.length = 0;
  watching.options.length = 0;
  watching.disconnected = 0;
  vi.stubGlobal(
    'Worker',
    class extends EventTarget {
      constructor() {
        super();
        ports.push(this);
      }
    },
  );
  // Every page starts on screen, and the column is 300px wide.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      cb: (e: { isIntersecting: boolean }[]) => void;
      constructor(cb: (e: { isIntersecting: boolean }[]) => void, options?: unknown) {
        this.cb = cb;
        watching.options.push(options);
      }
      observe() {
        observers.push(this.cb);
        this.cb([{ isIntersecting: !pdf.away }]);
      }
      disconnect() {
        watching.disconnected++;
      }
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      cb: (e: { contentRect: { width: number } }[]) => void;
      constructor(cb: (e: { contentRect: { width: number } }[]) => void) {
        this.cb = cb;
      }
      observe() {
        resize = (width) => this.cb([{ contentRect: { width } }]);
        resize(300);
      }
      disconnect() {
        watching.resizeDisconnected++;
      }
    },
  );
}

export async function open(pages: string[][]) {
  pdf.pages = pages;
  const view = render(<PdfReader src="/rules/x.pdf" title="X rules" />);
  // Once loaded, drawing and text follow as promises; a flush settles them,
  // even textless or failed pages.
  await screen.findAllByRole('group');
  await flush();
  return view;
}

export async function search(text: string) {
  if (!screen.queryByRole('search')) fireEvent.click(screen.getByRole('button', { name: 'Search the rulebook' }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search the rulebook' }), { target: { value: text } });
  fireEvent.submit(screen.getByRole('search'));
  await act(async () => {});
}

/** Lets every promise in flight settle, the reader's queue included. */
export const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

export const marks = () => [...document.querySelectorAll('mark.pdf-hit')].map((m) => m.textContent);
export const currentMark = () => document.querySelector('mark.pdf-hit--current')?.textContent;

/** Runs the animation frames asked for so far. */
export const runDue = (frames: Map<number, FrameRequestCallback>) =>
  act(() => {
    const due = [...frames.values()];
    frames.clear();
    for (const cb of due) cb(0);
  });
