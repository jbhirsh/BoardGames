import { afterEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, cleanup, act } from '@testing-library/react';
import DifficultyMeta from '../components/DifficultyMeta';

const item = { weight: 2.3 };

describe('DifficultyMeta bars', () => {
  it('keeps the words in a tooltip on a card, which a tap pins open and a tap elsewhere closes', () => {
    const { container } = render(<DifficultyMeta item={item} bars />);
    const meter = screen.getByRole('button', { name: /Difficulty: Medium/ });
    expect(container.querySelector('.cursor-help')).toBeNull();
    expect(screen.getByText('Medium', { selector: '[aria-hidden="true"].pointer-events-none' })).toBeInTheDocument();
    expect(meter).not.toHaveAttribute('data-open');
    fireEvent.click(meter);
    expect(meter).toHaveAttribute('data-open');
    fireEvent.pointerDown(document.body);
    expect(meter).not.toHaveAttribute('data-open');
    fireEvent.keyDown(meter, { key: 'Enter' });
    expect(meter).toHaveAttribute('data-open');
  });

  it('shows the words while a mouse is over it, and not for a finger', () => {
    render(<DifficultyMeta item={item} bars />);
    const meter = screen.getByRole('button', { name: /Difficulty: Medium/ });
    fireEvent.pointerEnter(meter, { pointerType: 'touch' });
    expect(meter).not.toHaveAttribute('data-hover');
    fireEvent.pointerEnter(meter, { pointerType: 'mouse' });
    expect(meter).toHaveAttribute('data-hover');
    fireEvent.pointerLeave(meter, { pointerType: 'mouse' });
    expect(meter).not.toHaveAttribute('data-hover');
  });

  it('writes the level beside the bars, with no hover, where there is room', () => {
    const { container } = render(<DifficultyMeta item={item} bars labelled />);
    expect(container.querySelector('.cursor-help')).toBeNull();
    expect(screen.getByText('Medium')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Difficulty: Medium to learn')).toBeInTheDocument();
  });
});

const tooltip = (c: HTMLElement) => c.querySelector('.pointer-events-none') as HTMLElement;

describe('DifficultyMeta bars, closely', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    cleanup();
  });

  it('shows no bars unless asked, and no written level unless labelled', () => {
    const plain = render(<DifficultyMeta item={item} />);
    expect(plain.container.querySelector('rect')).toBeNull();
    plain.unmount();
    const bars = render(<DifficultyMeta item={item} bars />);
    expect(bars.container.querySelector('rect')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Difficulty: Medium' })).toBeInTheDocument();
  });

  it('draws three bars, lit up to the level, in its colour', () => {
    const rows = [
      { weight: 1.2, word: 'Light', lit: [1, 0.55, 0.55], tone: 'text-ok-fg' },
      { weight: 2.3, word: 'Medium', lit: [1, 1, 0.55], tone: 'text-gold' },
      { weight: 3.9, word: 'Heavy', lit: [1, 1, 1], tone: 'text-error-fg' },
    ];
    for (const r of rows) {
      const { container, unmount } = render(<DifficultyMeta item={{ weight: r.weight }} bars />);
      const rects = [...container.querySelectorAll('rect')];
      expect(rects.map((x) => x.getAttribute('opacity'))).toEqual(r.lit.map(String));
      expect(rects.map((x) => x.getAttribute('x'))).toEqual(['1', '5.5', '10']);
      expect(rects.map((x) => x.getAttribute('y'))).toEqual(['8.5', '5', '1.5']);
      expect(rects.map((x) => x.getAttribute('height'))).toEqual(['3.5', '7', '10.5']);
      expect(container.querySelector('svg')?.parentElement?.className).toContain(r.tone);
      unmount();
    }
  });

  it('shows a deck as its two ends with a dash between', () => {
    const { container } = render(
      <DifficultyMeta item={{ subgames: [{ weight: 1.2 }, { weight: 3.5 }] as never }} bars />,
    );
    expect(container.querySelectorAll('svg')).toHaveLength(2);
    expect(container.textContent).toContain('–');
    const first = container.querySelector('svg')?.parentElement as HTMLElement;
    expect(first.textContent).not.toContain('–');
    const last = container.querySelectorAll('svg')[1]?.parentElement as HTMLElement;
    expect(last.textContent).toContain('–');
  });

  it('hangs the words from the right edge past the middle of the page, and the left before it', () => {
    const left = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    const { container } = render(<DifficultyMeta item={item} bars />);
    const meter = screen.getByRole('button', { name: /Difficulty/ });
    const at = (x: number) => left.mockReturnValue({ left: x } as DOMRect);
    at(600);
    fireEvent.pointerEnter(meter, { pointerType: 'mouse' });
    expect(tooltip(container).className).toContain('right-0');
    at(400);
    fireEvent.pointerEnter(meter, { pointerType: 'mouse' });
    expect(tooltip(container).className).toContain('left-0');
    expect(tooltip(container).className).not.toContain('right-0');
    at(window.innerWidth / 2);
    fireEvent.click(meter);
    expect(tooltip(container).className).toContain('left-0');
    at(window.innerWidth / 2 + 1);
    fireEvent.click(meter);
    expect(tooltip(container).className).toContain('right-0');
    at(400);
    fireEvent.click(meter);
    expect(tooltip(container).className).toContain('left-0');
  });

  it('keeps the words when a finger leaves, and a click stays on the meter', () => {
    const outer = vi.fn();
    render(
      <div role="button" aria-label="Card" tabIndex={-1} onClick={outer} onKeyDown={outer}>
        <DifficultyMeta item={item} bars />
      </div>,
    );
    const meter = screen.getByRole('button', { name: /Difficulty/ });
    fireEvent.pointerEnter(meter, { pointerType: 'mouse' });
    fireEvent.pointerLeave(meter, { pointerType: 'touch' });
    expect(meter).toHaveAttribute('data-hover');
    fireEvent.click(meter);
    expect(outer).not.toHaveBeenCalled();
  });

  it('opens on Enter or Space, and only those', () => {
    render(<DifficultyMeta item={item} bars />);
    const meter = screen.getByRole('button', { name: /Difficulty/ });
    expect(fireEvent.keyDown(meter, { key: 'a' })).toBe(true);
    expect(meter).not.toHaveAttribute('data-open');
    expect(fireEvent.keyDown(meter, { key: ' ' })).toBe(false);
    expect(meter).toHaveAttribute('data-open');
    expect(fireEvent.keyDown(meter, { key: 'Enter' })).toBe(false);
    expect(meter).not.toHaveAttribute('data-open');
  });

  it('listens for a tap elsewhere only while open, and not for one on itself', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    render(<DifficultyMeta item={item} bars />);
    const meter = screen.getByRole('button', { name: /Difficulty/ });
    const taps = () => add.mock.calls.filter((c) => c[0] === 'pointerdown').length;
    expect(taps()).toBe(0);
    fireEvent.click(meter);
    expect(taps()).toBe(1);
    fireEvent.pointerDown(meter);
    expect(meter).toHaveAttribute('data-open');
    fireEvent.pointerDown(document.body);
    expect(meter).not.toHaveAttribute('data-open');
    expect(remove.mock.calls.some((c) => c[0] === 'pointerdown')).toBe(true);
  });
});

describe('DifficultyMeta labelled, in a row', () => {
  const tops = { before: 0, box: 0 };
  let observed: Element | undefined;
  let refit: (() => void) | undefined;
  const disconnect = vi.fn();

  const setup = () => {
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.previousElementSibling ? tops.box : tops.before;
    });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          refit = cb;
        }
        observe(el: Element) {
          observed = el;
        }
        unobserve() {}
        disconnect = disconnect;
      },
    );
  };
  const row = (it: { weight: number }, lead = true) => (
    <div data-testid="row">
      {lead ? <span>2-4 players</span> : null}
      <DifficultyMeta item={it} bars labelled />
    </div>
  );

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    cleanup();
    refit = undefined;
    observed = undefined;
    disconnect.mockClear();
  });

  it('keeps the written level where it fits on the line', () => {
    setup();
    tops.before = 3;
    tops.box = 5;
    render(row(item));
    const word = screen.getByText('Medium');
    expect(word).not.toHaveAttribute('hidden');
    expect(screen.queryByRole('button', { name: /Difficulty/ })).toBeNull();
  });

  it('shrinks to its bars when it would wrap, a tap away from the words', () => {
    setup();
    tops.before = 0;
    tops.box = 4;
    render(row(item));
    expect(screen.getByText('Medium', { selector: 'span.ml-1' })).toHaveAttribute('hidden');
    expect(screen.getByRole('button', { name: /Difficulty/ })).toBeInTheDocument();
  });

  it('weighs the drop against the line before it, not the sum', () => {
    setup();
    tops.before = 3;
    tops.box = 5;
    render(row(item));
    expect(screen.getByText('Medium', { selector: 'span.ml-1' })).not.toHaveAttribute('hidden');
    cleanup();
    tops.before = 5;
    tops.box = 3;
    render(row(item));
    expect(screen.getByText('Medium', { selector: 'span.ml-1' })).not.toHaveAttribute('hidden');
  });

  it('has nothing to compare with when it starts the line', () => {
    setup();
    tops.before = 0;
    tops.box = 20;
    render(row(item, false));
    expect(screen.getByText('Medium', { selector: 'span.ml-1' })).not.toHaveAttribute('hidden');
  });

  it('measures again as the row resizes, the fonts load or the level changes, and stops on unmount', () => {
    setup();
    const add = vi.spyOn(document.fonts, 'addEventListener');
    const remove = vi.spyOn(document.fonts, 'removeEventListener');
    // The observer's refit waits for the next frame (inside it the row's reflow ends the frame with a loop error).
    let next = 0;
    const cancelled: number[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      cb();
      return ++next;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => cancelled.push(id));
    tops.before = 0;
    tops.box = 0;
    const { container, rerender, unmount } = render(row(item));
    expect(observed).toBe(container.firstElementChild);
    const word = () => screen.getByText(/^(Light|Medium|Heavy)$/, { selector: 'span.ml-1' });
    expect(word()).not.toHaveAttribute('hidden');
    tops.box = 20;
    act(() => refit?.());
    expect(word()).toHaveAttribute('hidden');
    tops.box = 0;
    act(() => refit?.());
    expect(word()).not.toHaveAttribute('hidden');
    expect(add).toHaveBeenCalledWith('loadingdone', expect.any(Function));
    tops.box = 20;
    act(() => (add.mock.calls[0]?.[1] as () => void)());
    expect(word()).toHaveAttribute('hidden');
    tops.box = 0;
    rerender(row({ weight: 3.5 }));
    expect(word()).not.toHaveAttribute('hidden');
    expect(word()).toHaveTextContent('Heavy');
    // Each resize cancels the frame before it, and a new level (cleanup) the one still waiting.
    expect(cancelled).toEqual([0, 1, 2]);
    unmount();
    expect(cancelled).toEqual([0, 1, 2, 0]);
    expect(disconnect).toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith('loadingdone', add.mock.calls[0]?.[1]);
  });
});
