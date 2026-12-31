import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

// pdf.js is the shared worker's (pdfjs/documents.ts, tested on its own): a fake document here.
const pdf = vi.hoisted(() => ({
  open: vi.fn(),
}));
vi.mock('../pdfjs/documents', () => ({ openDocument: pdf.open }));

import { PAGES_SHOWN, useRulebookPages } from '../hooks/useRulebookPages';
import { waitForHook } from './helpers/waitForHook';

/** A document of `pages` pages 100 wide, drawing onto whatever canvas it is given. */
function fakeDoc(pages: number, drawing: () => Promise<void> = async () => {}) {
  const getPage = vi.fn(() =>
    Promise.resolve({
      getViewport: ({ scale }: { scale: number }) => ({ width: 100 * scale, height: 150 * scale }),
      render: () => ({ promise: drawing() }),
    }),
  );
  const destroy = vi.fn(async () => {});
  return { task: { promise: Promise.resolve({ numPages: pages, getPage }), destroy }, getPage, destroy };
}

afterEach(() => vi.restoreAllMocks());

describe('useRulebookPages', () => {
  it('opens the PDF, counts its pages, and draws each as a small WebP, one after another', async () => {
    const doc = fakeDoc(3);
    pdf.open.mockReturnValue(doc.task);
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/webp;base64,AA');
    const { result } = renderHook(() => useRulebookPages('https://store/x.pdf'));
    expect(result.current).toEqual({ pictures: [], pages: null, failed: false });
    await waitForHook(() => expect(result.current.pictures).toHaveLength(3));
    expect(result.current).toEqual({ pictures: Array(3).fill('data:image/webp;base64,AA'), pages: 3, failed: false });
    expect(pdf.open).toHaveBeenCalledWith('https://store/x.pdf');
    expect(toDataURL).toHaveBeenCalledWith('image/webp', 0.7);
  });

  it('draws each page 640 pixels wide', async () => {
    pdf.open.mockReturnValue(fakeDoc(1).task);
    const sizes: number[][] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (this: HTMLCanvasElement) {
      sizes.push([this.width, this.height]);
      return 'data:image/webp;base64,AA';
    });
    const { result } = renderHook(() => useRulebookPages('https://store/x.pdf'));
    await waitForHook(() => expect(result.current.pictures).toHaveLength(1));
    expect(sizes).toEqual([[640, 960]]);
  });

  it('draws no more than PAGES_SHOWN pages of a long rulebook, and still says how long it is', async () => {
    const doc = fakeDoc(PAGES_SHOWN + 5);
    pdf.open.mockReturnValue(doc.task);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/webp;base64,AA');
    const { result } = renderHook(() => useRulebookPages('https://store/x.pdf'));
    await waitForHook(() => expect(result.current.pictures).toHaveLength(PAGES_SHOWN));
    expect(result.current.pages).toBe(PAGES_SHOWN + 5);
    expect(doc.getPage).toHaveBeenCalledTimes(PAGES_SHOWN);
  });

  it('says it failed when the PDF will not open or a page will not draw', async () => {
    pdf.open.mockReturnValue({ promise: Promise.reject(new Error('bad')), destroy: vi.fn(async () => {}) });
    const first = renderHook(() => useRulebookPages('https://store/a.pdf'));
    await waitForHook(() => expect(first.result.current.failed).toBe(true));
    pdf.open.mockReturnValue(fakeDoc(2, () => Promise.reject(new Error('draw'))).task);
    const second = renderHook(() => useRulebookPages('https://store/b.pdf'));
    await waitForHook(() => expect(second.result.current).toEqual({ pictures: [], pages: 2, failed: true }));
  });

  it('closes the PDF when the review goes, and draws nothing more for it', async () => {
    let finish!: () => void;
    const doc = fakeDoc(2, () => new Promise<void>((resolve) => (finish = resolve)));
    pdf.open.mockReturnValue(doc.task);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/webp;base64,AA');
    const { result, unmount } = renderHook(() => useRulebookPages('https://store/x.pdf'));
    await waitForHook(() => expect(doc.getPage).toHaveBeenCalled());
    unmount();
    expect(doc.destroy).toHaveBeenCalled();
    finish();
    await Promise.resolve();
    expect(result.current.pictures).toEqual([]);
  });

  it('starts over for another PDF', async () => {
    pdf.open.mockReturnValue(fakeDoc(1).task);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/webp;base64,AA');
    const { result, rerender } = renderHook(({ src }) => useRulebookPages(src), {
      initialProps: { src: 'https://store/a.pdf' },
    });
    await waitForHook(() => expect(result.current.pictures).toHaveLength(1));
    pdf.open.mockReturnValue(fakeDoc(2).task);
    rerender({ src: 'https://store/b.pdf' });
    await waitForHook(() => expect(result.current.pages).toBe(2));
    expect(pdf.open).toHaveBeenLastCalledWith('https://store/b.pdf');
  });
});
