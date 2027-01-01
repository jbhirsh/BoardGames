import { fireEvent, renderHook } from '@testing-library/react';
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
  document.documentElement.removeAttribute('style');
});

const locked = () => document.documentElement.style.overflow === 'hidden';

/** One finger dragging on `el` from (100, 100) to (x, y). True when the page was stopped from moving. */
function drag(el: Element, x: number, y: number, fingers = 1): boolean {
  fireEvent.touchStart(el, { touches: [{ clientX: 100, clientY: 100 }] });
  const touches = Array.from({ length: fingers }, () => ({ clientX: x, clientY: y }));
  return !fireEvent.touchMove(el, { touches });
}

/** A scrolling box `at` pixels into its 200 of room, with a child to put a finger on. */
function box(at: number, axis: 'Y' | 'X' = 'Y'): Element {
  const outer = document.createElement('div');
  outer.style[`overflow${axis}`] = 'auto';
  const inner = outer.appendChild(document.createElement('p'));
  document.body.append(outer);
  Object.defineProperties(outer, {
    scrollTop: { value: axis === 'Y' ? at : 0 },
    scrollLeft: { value: axis === 'X' ? at : 0 },
    scrollHeight: { value: 300 },
    scrollWidth: { value: 300 },
    clientHeight: { value: 100 },
    clientWidth: { value: 100 },
  });
  return inner;
}

it('holds the page without pinning it, which opens iOS Safari’s toolbar, and puts its scroll back on close', () => {
  scrollY = 300;
  const { unmount } = renderHook(() => useScrollLock(true));
  expect(locked()).toBe(true);
  expect(document.body.style.position).toBe('');
  unmount();
  expect(locked()).toBe(false);
  expect(vi.spyOn(window, 'scrollTo')).toHaveBeenCalledWith({ top: 300, behavior: 'instant' });
});

it('keeps the first lock when a sheet opens over a sheet', () => {
  scrollY = 300;
  const outer = renderHook(() => useScrollLock(true));
  scrollY = 0;
  const inner = renderHook(() => useScrollLock(true));
  inner.unmount();
  // The outer sheet is still open: the page stays held and nothing is scrolled yet.
  expect(locked()).toBe(true);
  expect(vi.spyOn(window, 'scrollTo')).not.toHaveBeenCalled();
  outer.unmount();
  expect(locked()).toBe(false);
  expect(vi.spyOn(window, 'scrollTo')).toHaveBeenCalledExactlyOnceWith({ top: 300, behavior: 'instant' });
});

it('lets the page go at once for a link that leaves, and the close then puts nothing back twice', () => {
  scrollY = 300;
  const { unmount } = renderHook(() => useScrollLock(true));
  releaseScrollLock();
  expect(locked()).toBe(false);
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
  renderHook(() => useScrollLock(true)).unmount();
  expect(document.body.style.width).toBe('');
});

it('stops a finger from moving the page, until the lock is gone', () => {
  const { unmount } = renderHook(() => useScrollLock(true));
  expect(drag(document.body, 100, 60)).toBe(true);
  expect(drag(document.body, 100, 140)).toBe(true);
  unmount();
  expect(drag(document.body, 100, 60)).toBe(false);
});

it.each([
  ['up, with more below', 0, 'Y', 100, 60, false],
  ['down, already at the top', 0, 'Y', 100, 140, true],
  ['down, with more above', 50, 'Y', 100, 140, false],
  ['up, already at the foot', 200, 'Y', 100, 60, true],
  ['sideways along a strip', 0, 'X', 60, 100, false],
  ['sideways past its start', 0, 'X', 140, 100, true],
] as const)('lets a box in the sheet scroll: a finger %s', (...[, at, axis, x, y, stopped]) => {
  const target = box(at, axis);
  renderHook(() => useScrollLock(true)).rerender();
  expect(drag(target, x, y)).toBe(stopped);
  target.parentElement!.remove();
});

it('leaves two fingers to zoom, and a zoomed page to pan', () => {
  const { unmount } = renderHook(() => useScrollLock(true));
  expect(drag(document.body, 100, 60, 2)).toBe(false);
  vi.stubGlobal('visualViewport', { scale: 2 });
  expect(drag(document.body, 100, 60)).toBe(false);
  vi.unstubAllGlobals();
  unmount();
});
