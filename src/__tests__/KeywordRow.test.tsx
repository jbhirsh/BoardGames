import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import KeywordRow from '../components/KeywordRow';
import { FilterProvider } from '../context/FilterContext';
import { stubResizeObserver } from './helpers/stubResizeObserver';
import type { KeywordId } from '../data/types';

afterEach(() => vi.restoreAllMocks());

function renderRow(keywords: KeywordId[], url = '/') {
  const ui = (kws: KeywordId[]) => (
    <MemoryRouter initialEntries={[url]}>
      <FilterProvider>
        <KeywordRow keywords={kws} />
      </FilterProvider>
    </MemoryRouter>
  );
  const view = render(ui(keywords));
  return { ...view, again: (kws: KeywordId[]) => view.rerender(ui(kws)) };
}

const pills = () => Array.from(document.querySelectorAll('[data-kw]')).map((el) => el.textContent);

/** The row refits on the frame after it is told of a resize. */
const nextFrame = () => act(() => new Promise((done) => requestAnimationFrame(done)));

describe('KeywordRow', () => {
  it('lists every keyword, shortest label first, where there is no layout to measure', () => {
    stubResizeObserver();
    renderRow(['cooperative', 'quick-play', 'card-game']);
    expect(pills()).toEqual(['Quick', 'Cards', 'Cooperative']);
    expect(screen.queryByLabelText(/ more: /)).not.toBeInTheDocument();
  });

  it('puts the keywords the filter has lit first, ahead of shorter labels', () => {
    stubResizeObserver();
    renderRow(['cooperative', 'quick-play', 'card-game'], '/?k=cooperative');
    expect(pills()).toEqual(['Cooperative', 'Quick', 'Cards']);
  });

  it('keeps what fits and folds the rest into a +N pill that names them, and follows new keywords', () => {
    stubResizeObserver();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(50);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    const { again } = renderRow(['cooperative', 'quick-play', 'card-game']);
    // 34 for the pill, then 50 + 4 for the first; the next would not fit.
    expect(pills()).toHaveLength(1);
    expect(screen.getByRole('button', { name: /^2 more: / })).toHaveTextContent('+2');
    again(['cooperative', 'quick-play']);
    expect(pills()).toHaveLength(1);
    expect(screen.getByRole('button', { name: '1 more: Cooperative' })).toBeInTheDocument();
  });

  it('opens the hidden keywords on a tap of +N without reaching the card, and closes on a tap elsewhere', () => {
    stubResizeObserver();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(50);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    const onCard = vi.fn();
    renderRow(['cooperative', 'quick-play', 'card-game']);
    document.body.addEventListener('click', onCard);
    const more = screen.getByRole('button', { name: /^2 more: / });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(onCard).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(more).toHaveAttribute('aria-expanded', 'false');
    document.body.removeEventListener('click', onCard);
  });

  it('shows all when they fit, and refits when the row is resized', async () => {
    const { resize } = stubResizeObserver();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(50);
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    renderRow(['cooperative', 'quick-play', 'card-game']);
    expect(pills()).toHaveLength(3);
    width.mockReturnValue(60);
    act(() => resize(60));
    await nextFrame();
    expect(pills()).toHaveLength(0);
    expect(screen.getByRole('button', { name: /^3 more: / })).toBeInTheDocument();
  });
});
