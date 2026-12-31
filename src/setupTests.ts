import '@testing-library/jest-dom/vitest';
import { cleanup, configure, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { vi } from 'vitest';

// Full-page role queries take 300-500ms in jsdom, so the default 1s waitFor allowed too few tries
// on slow CI.
configure({ asyncUtilTimeout: 3000 });

// ResizeObserver is not available in jsdom
globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// IntersectionObserver is not available in jsdom either; tests that need
// its callbacks stub their own.
globalThis.IntersectionObserver = class IntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
} as unknown as typeof IntersectionObserver;

// jsdom's scrollTo only logs "Not implemented" (~90 times a run); mock it, except in Node files
// without window.
if (typeof window !== 'undefined') window.scrollTo = vi.fn();

// jsdom has no FontFaceSet: a component listening for the fonts to load gets an inert one.
if (typeof document !== 'undefined')
  Object.defineProperty(document, 'fonts', {
    value: { addEventListener() {}, removeEventListener() {} },
    configurable: true,
  });

// jsdom has no Web Animations: an element has none running, which the pop-up's
// close cancels before it slides away. A test with one running sets its own.
if (typeof Element !== 'undefined') Element.prototype.getAnimations = () => [];

// The games query (GamesContext) answers by default with the fixture's wishlist; other requests
// fail as unstubbed. Tests override; not in Node files.
if (typeof window !== 'undefined') {
  const { graphqlFetch } = await import('./__tests__/helpers/graphqlFetch');
  const { gamesAnswer } = await import('./__tests__/helpers/wishlist');
  globalThis.fetch = graphqlFetch({ Games: () => gamesAnswer() });
}

// jsdom's Range lacks getBoundingClientRect: return an empty box, which measuring tests stub.
if (typeof Range !== 'undefined') Range.prototype.getBoundingClientRect = () => new DOMRect();

// React, jsdom and the role queries each build their tables on first use, about 45 ms. It is no
// test's own work, so it is done here and not timed as part of the first test.
if (typeof document !== 'undefined') {
  render(createElement('button', { className: 'warm', style: { width: 1 }, onClick: () => {} }, 'Warm up'));
  fireEvent.click(screen.getByRole('button', { name: 'Warm up' }));
  cleanup();
}

// jsdom is 1024px wide, where the Rule Helper is a dock at the bottom (#886). Tests read the desktop page, with its
// column beside the rulebook, unless they ask for the dock (stubMatchMedia).
if (typeof window !== 'undefined') {
  const real = window.matchMedia.bind(window);
  window.matchMedia = (query) =>
    query === '(max-width: 1399px)'
      ? ({ media: query, matches: false, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList)
      : real(query);
}
