import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { releaseScrollLock, useScrollLock } from '../hooks/useScrollLock';

let scrollY = 0;
beforeEach(() => {
  scrollY = 0;
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => scrollY });
  window.scrollTo = vi.fn();
});
afterEach(() => {
  document.body.removeAttribute('style');
});

it('pins the page where it was and puts it back on close', () => {
  scrollY = 300;
  const { unmount } = renderHook(() => useScrollLock(true));
  expect(document.body.style.top).toBe('-300px');
  expect(document.body.style.position).toBe('fixed');
  unmount();
  expect(document.body.style.position).toBe('');
  expect(vi.spyOn(window, 'scrollTo')).toHaveBeenCalledWith({ top: 300, behavior: 'instant' });
});

it('keeps the first lock when a sheet opens over a sheet, instead of re-reading the pinned page as scrolled to the top', () => {
  scrollY = 300;
  const outer = renderHook(() => useScrollLock(true));
  // Pinned with position:fixed, the window reports no scroll at all.
  scrollY = 0;
  const inner = renderHook(() => useScrollLock(true));
  expect(document.body.style.top).toBe('-300px');
  inner.unmount();
  // The outer sheet is still open: the page stays pinned and nothing is scrolled yet.
  expect(document.body.style.position).toBe('fixed');
  expect(vi.spyOn(window, 'scrollTo')).not.toHaveBeenCalled();
  outer.unmount();
  expect(document.body.style.position).toBe('');
  expect(vi.spyOn(window, 'scrollTo')).toHaveBeenCalledTimes(1);
  expect(vi.spyOn(window, 'scrollTo')).toHaveBeenCalledWith({ top: 300, behavior: 'instant' });
});

it('lets the page go at once for a link that leaves, and the close then puts nothing back twice', () => {
  scrollY = 300;
  const { unmount } = renderHook(() => useScrollLock(true));
  releaseScrollLock();
  expect(document.body.style.position).toBe('');
  expect(vi.spyOn(window, 'scrollTo')).toHaveBeenCalledWith({ top: 300, behavior: 'instant' });
  unmount();
  expect(vi.spyOn(window, 'scrollTo')).toHaveBeenCalledTimes(1);
});

it('has nothing to let go when nothing is locked', () => {
  releaseScrollLock();
  expect(vi.spyOn(window, 'scrollTo')).not.toHaveBeenCalled();
});

it("keeps the page's width less its scrollbar's, so what is behind a pop-up doesn't widen and re-wrap", () => {
  const client = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(window.innerWidth - 6);
  const { unmount } = renderHook(() => useScrollLock(true));
  expect(document.body.style.width).toBe('calc(100% - 6px)');
  unmount();
  expect(document.body.style.width).toBe('');
  client.mockReturnValue(window.innerWidth);
  renderHook(() => useScrollLock(true));
  expect(document.body.style.width).toBe('100%');
});
