import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { mountPad } from './helpers/startPad';
import { CollectionFixture } from './helpers/GamesFixture';

function renderPage(path = '/score/7-wonders') {
  return mountPad(
    <CollectionFixture>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/score/:slug" element={<ScoreCalculatorPage />} />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>,
  );
}

describe('ScoreCalculatorPage', () => {
  const noCards = (path: string, cardsStatus: 'loading' | 'failed', reload = () => {}) =>
    render(
      <CollectionFixture cards={undefined} cardsStatus={cardsStatus} reload={reload}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/score/:slug" element={<ScoreCalculatorPage />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );

  it('draws no not-found page while the cards are still to come', () => {
    noCards('/score/mysterium', 'loading');
    expect(screen.queryByRole('heading', { name: 'No score calculator' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("says a card-drawn pad didn't load when the cards didn't, and asks again on Try again", () => {
    const reload = vi.fn();
    noCards('/score/mysterium', 'failed', reload);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('shows loading only for a pad that waits for the cards', () => {
    noCards('/score/mysterium', 'loading');
    expect(screen.getByTestId('page-header')).toHaveAttribute('aria-busy', 'true');
    cleanup();
    noCards('/score/7-wonders', 'loading');
    expect(screen.getByTestId('page-header')).not.toHaveAttribute('aria-busy');
  });

  it('opens a pad written in code without the cards', () => {
    noCards('/score/7-wonders', 'failed');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  // The page saves the game in progress; each test starts from a fresh one.
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('shows the not-found page for a game with no score calculator', () => {
    // Risk has no calculator: the slug decides, without falling back to 7
    // Wonders.
    renderPage('/score/risk');
    expect(screen.getByRole('heading', { level: 1, name: 'No score calculator' })).toBeInTheDocument();
    expect(screen.getByText(/There's no score calculator for that game/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse the collection' })).toHaveAttribute('href', '/');
    expect(screen.queryByText('Score Calculator')).not.toBeInTheDocument();
    expect(screen.queryByText('7 Wonders')).not.toBeInTheDocument();
  });

  it('shows the not-found page for a slug that is no game at all', () => {
    renderPage('/score/not-a-game');
    expect(screen.getByRole('heading', { level: 1, name: 'No score calculator' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  /** The nudge the pad's box (ScorePadFrame) hands its score boxes. */
  const nudge = (container: HTMLElement) =>
    container.querySelector<HTMLElement>('[style*="--digit-nudge"]')!.style.getPropertyValue('--digit-nudge');

  it("nudges the score boxes' digits to the middle for the font in use", () => {
    // The page lays out a hidden line: 17px tall, its cap-high marker
    // sitting on a baseline 13px down. jsdom lays out nothing, so fake it.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const rect =
        this.tagName === 'SPAN' ? { top: 101, bottom: 113, height: 12 } : { top: 100, bottom: 117, height: 17 };
      return { ...rect, left: 0, right: 0, width: 0, x: 0, y: rect.top, toJSON: () => ({}) } as DOMRect;
    });
    // Any pad's boxes take the nudge: this one has the fewest.
    const { container } = renderPage('/score/arkham-horror-remastered');
    expect(nudge(container)).toBe('1.5px');
  });

  it('leaves the digits be where nothing is laid out', () => {
    const { container } = renderPage();
    expect(nudge(container)).toBe('0px');
    // The probe line is gone again.
    expect(document.body.querySelector('[style*="visibility: hidden"]')).toBeNull();
  });

  it('renders the score calculator title and 7 Wonders name', () => {
    renderPage();
    expect(screen.getByText('Score Calculator')).toBeInTheDocument();
    expect(screen.getByText('7 Wonders')).toBeInTheDocument();
  });

  it('keeps the screen on while scoring', async () => {
    const request = vi.fn(async () =>
      Object.assign(new EventTarget(), { released: false, release: vi.fn(async () => {}) }),
    );
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    try {
      const { unmount } = renderPage();
      await act(async () => {});
      expect(request).toHaveBeenCalledWith('screen');
      unmount();
      // No calculator, no lock.
      request.mockClear();
      renderPage('/score/risk');
      await act(async () => {});
      expect(request).not.toHaveBeenCalled();
    } finally {
      delete (navigator as { wakeLock?: unknown }).wakeLock;
    }
  });
});
