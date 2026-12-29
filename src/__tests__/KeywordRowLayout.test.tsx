import { describe, it, expect, vi, afterEach, type Mock } from 'vitest';
import { render, screen, act, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import KeywordRow from '../components/KeywordRow';
import { FilterProvider } from '../context/FilterContext';
import type { KeywordId } from '../data/types';

// Fakes browser layout: pill widths (natural state), row width and padding, the clipping card.
const WIDTHS: Record<string, number> = { 'quick-play': 30, 'card-game': 40, cooperative: 50 };
const KEYS: KeywordId[] = ['cooperative', 'quick-play', 'card-game'];

type Layout = {
  client?: number;
  padLeft?: string;
  padRight?: string;
  flexGrow?: string;
  widths?: Record<string, number>;
  clip?: { left: number; right: number; width: number } | null;
  more?: { right: number };
  bubble?: number;
  lefts?: number[];
};
let layout: Layout = {};

const realComputedStyle = window.getComputedStyle.bind(window);
const observers: { cb: () => void; target?: Element; disconnect: Mock<() => void> }[] = [];

function stub(l: Layout) {
  layout = l;
  observers.length = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      rec: (typeof observers)[number];
      constructor(cb: () => void) {
        this.rec = { cb, disconnect: vi.fn() };
        observers.push(this.rec);
      }
      observe(target: Element) {
        this.rec.target = target;
      }
      unobserve() {}
      disconnect() {
        this.rec.disconnect();
      }
    },
  );
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    const kw = this.dataset.kw;
    if (kw) return this.parentElement?.hasAttribute('data-natural') ? ((layout.widths ?? WIDTHS)[kw] ?? 0) : 0;
    const folded = this.dataset.folded;
    if (folded) return (layout.widths ?? WIDTHS)[folded] ?? 0;
    return this.hasAttribute('data-bubble') ? (layout.bubble ?? 0) : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    const i = Array.from(this.parentElement?.children ?? []).indexOf(this);
    return layout.lefts?.[i] ?? 0;
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('card-kw') ? (layout.client ?? 0) : 0;
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.hasAttribute('data-clip')) return { ...layout.clip } as DOMRect;
    if (this.hasAttribute('data-more')) return { right: layout.more?.right ?? 0 } as DOMRect;
    return { left: 0, right: 0, width: 0 } as DOMRect;
  });
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
    const base = { display: 'block', visibility: 'visible', overflowX: 'visible' };
    if (el.hasAttribute('data-kw')) return { ...base, flexGrow: layout.flexGrow ?? '0' } as CSSStyleDeclaration;
    if (el.classList.contains('card-kw'))
      return {
        ...base,
        paddingLeft: layout.padLeft ?? '',
        paddingRight: layout.padRight ?? '',
        // what the row's class says under the stylesheet: whether its pills share it equally
        getPropertyValue: (name: string) => (name === '--kw-share' && layout.flexGrow === '1' ? '1' : ''),
      } as CSSStyleDeclaration;
    if (el.hasAttribute('data-clip')) return { ...base, overflowX: 'hidden' } as CSSStyleDeclaration;
    return realComputedStyle(el);
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function row(props: Partial<Parameters<typeof KeywordRow>[0]> = {}, url = '/', clip = false) {
  const inner = <KeywordRow keywords={KEYS} {...props} />;
  return render(
    <MemoryRouter initialEntries={[url]}>
      <FilterProvider>
        {clip ? (
          <div data-clip="">
            <div data-testid="inner">{inner}</div>
          </div>
        ) : (
          inner
        )}
      </FilterProvider>
    </MemoryRouter>,
  );
}
const pills = () => Array.from(document.querySelectorAll('[data-kw]')).map((el) => el.textContent);
const rowEl = () => document.querySelector('.card-kw') as HTMLElement;

/** The row refits on the frame after it is told of a resize. */
const nextFrame = () => act(() => new Promise((done) => requestAnimationFrame(done)));

describe('KeywordRow fitting', () => {
  it('still shares the row equally after a moment with room for no pill', async () => {
    stub({ client: 140, flexGrow: '1' });
    row({ spread: true });
    const shown = () => document.querySelectorAll('[data-kw]').length;
    // Equal shares need 3 × 50 + 8 = 158, though the pills' own widths add to 128.
    const atFirst = shown();
    expect(atFirst).toBeLessThan(KEYS.length);
    const refit = async (client: number) => {
      layout.client = client;
      await act(
        () =>
          new Promise<void>((done) => {
            for (const o of observers) o.cb();
            requestAnimationFrame(() => done());
          }),
      );
    };
    await refit(20);
    expect(shown()).toBe(0);
    await refit(140);
    expect(shown()).toBe(atFirst);
  });

  it('shares the row equally once the stylesheet arrives, though no pill was on it then', async () => {
    // Before the stylesheet: every pill as wide as the row, so none fits beside "+N".
    stub({ client: 156, flexGrow: '0', widths: { 'quick-play': 156, 'card-game': 156, cooperative: 156 } });
    row({ spread: true });
    expect(pills()).toHaveLength(0);
    // It arrives: the row narrows, and the pills take their own widths.
    Object.assign(layout, { client: 140, flexGrow: '1', widths: WIDTHS });
    act(() => observers[0].cb());
    await nextFrame();
    // Equal shares need 3 × 50 + 8 = 158, though the pills' own widths add to 128.
    expect(pills()).toHaveLength(2);
  });

  it('fits a shared row with no keywords at all', () => {
    stub({ client: 300, flexGrow: '1' });
    row({ spread: true, keywords: [] });
    expect(pills()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /more/ })).toBeNull();
  });

  it('unfolds again when the pills it folded shrink back, as after a smaller text size', async () => {
    stub({ client: 138 });
    row();
    expect(pills()).toHaveLength(3);
    // Larger text: only one pill fits beside "+N".
    layout.widths = { 'quick-play': 60, 'card-game': 80, cooperative: 100 };
    act(() => observers[0].cb());
    await nextFrame();
    expect(pills()).toHaveLength(1);
    // And back: the folded pills' old, wide widths are not kept.
    layout.widths = WIDTHS;
    act(() => observers[0].cb());
    await nextFrame();
    expect(pills()).toHaveLength(3);
  });

  it('keeps a folded pill’s last width while the bubble is not laid out', async () => {
    stub({ client: 138, widths: { 'quick-play': 60, 'card-game': 80, cooperative: 100 } });
    row();
    expect(pills()).toHaveLength(1);
    // Only the pill on the row can be measured: the folded ones read 0.
    layout.widths = { 'quick-play': 60 };
    act(() => observers[0].cb());
    await nextFrame();
    expect(pills()).toHaveLength(1);
  });

  it('keeps pills out of sight until there is room to measure, and while there is none', () => {
    stub({ client: 0 });
    row();
    expect(rowEl().className).toContain('opacity-0');
    expect(rowEl().hasAttribute('inert')).toBe(true);
    cleanup();
    stub({ client: 1 });
    row();
    expect(rowEl().className).not.toContain('opacity-0');
    expect(rowEl().hasAttribute('inert')).toBe(false);
  });

  it('carries its own class and the open state', () => {
    stub({ client: 300 });
    row({ className: 'mine' });
    expect(rowEl().className).toContain('mine');
    expect(rowEl().className).not.toContain('undefined');
    expect(rowEl()).not.toHaveAttribute('data-open');
    cleanup();
    stub({ client: 10 });
    row();
    fireEvent.click(screen.getByRole('button', { name: /more/ }));
    expect(rowEl()).toHaveAttribute('data-open');
    fireEvent.pointerDown(document.body);
    expect(rowEl()).not.toHaveAttribute('data-open');
  });

  it('measures the pills in their natural state and leaves the row as it was', () => {
    stub({ client: 128 });
    row();
    expect(pills()).toHaveLength(3);
    expect(rowEl()).not.toHaveAttribute('data-natural');
  });

  it('fits to the pixel: all of them at 128, two at 112, one below that', () => {
    const cases: [number, number][] = [
      [128, 3],
      [127, 2],
      [112, 2],
      [111, 1],
      [67, 0],
      [68, 1],
    ];
    for (const [client, shown] of cases) {
      stub({ client });
      row();
      expect(pills(), `at ${client}`).toHaveLength(shown);
      if (shown < 3) expect(screen.getByRole('button', { name: new RegExp(`^${3 - shown} more`) })).toBeInTheDocument();
      else expect(screen.queryByRole('button', { name: /more/ })).toBeNull();
      cleanup();
      vi.restoreAllMocks();
    }
  });

  it('takes the row padding out of the room', () => {
    stub({ client: 144, padLeft: '10px', padRight: '6px' });
    row();
    expect(pills()).toHaveLength(3);
    cleanup();
    stub({ client: 143, padLeft: '10px', padRight: '6px' });
    row();
    expect(pills()).toHaveLength(2);
    cleanup();
    stub({ client: 137, padLeft: '10px', padRight: '' });
    row();
    expect(pills()).toHaveLength(2);
    cleanup();
    stub({ client: 134, padLeft: '', padRight: '6px' });
    row();
    expect(pills()).toHaveLength(3);
  });

  it('gives every pill the widest one’s room where they share the row equally', () => {
    stub({ client: 157, flexGrow: '1' });
    row({ spread: true });
    expect(pills()).toHaveLength(2);
    cleanup();
    stub({ client: 158, flexGrow: '1' });
    row({ spread: true });
    expect(pills()).toHaveLength(3);
    cleanup();
    stub({ client: 128, flexGrow: '0' });
    row({ spread: true });
    expect(pills()).toHaveLength(3);
    cleanup();
    stub({ client: 128, flexGrow: '1' });
    row();
    expect(pills()).toHaveLength(3);
  });

  it('shows everything when a pill has no width yet, or the row has none', () => {
    stub({ client: 20, widths: { 'quick-play': 30, 'card-game': 0, cooperative: 50 } });
    row();
    expect(pills()).toHaveLength(3);
    cleanup();
    stub({ client: 0 });
    row();
    expect(pills()).toHaveLength(3);
    cleanup();
    stub({ client: 0, padLeft: '10px' });
    row();
    expect(pills()).toHaveLength(3);
  });

  it('refits as the row resizes, and stops watching when it goes', async () => {
    stub({ client: 128 });
    const { unmount } = row();
    expect(observers.every((o) => o.target === rowEl())).toBe(true);
    expect(pills()).toHaveLength(3);
    layout.client = 112;
    act(() => observers.filter((o) => o.target).forEach((o) => o.cb()));
    await nextFrame();
    expect(pills()).toHaveLength(2);
    unmount();
    expect(observers.length).toBeGreaterThan(1);
    expect(observers.every((o) => o.disconnect.mock.calls.length > 0)).toBe(true);
  });

  it('keeps one refit waiting at a time, and drops it when it goes', () => {
    stub({ client: 128 });
    let id = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => ++id);
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    const { unmount } = row();
    const mine = observers.find((o) => o.target)!;
    act(() => mine.cb());
    const first = id;
    act(() => mine.cb());
    expect(cancel).toHaveBeenCalledWith(first);
    const second = id;
    unmount();
    expect(cancel).toHaveBeenCalledWith(second);
  });

  it('lists the lit ones first, then by length', () => {
    stub({ client: 300 });
    row({}, '/?k=cooperative,card-game');
    expect(pills()).toEqual(['Cards', 'Cooperative', 'Quick']);
    cleanup();
    row({}, '/?k=card-game');
    expect(pills()).toEqual(['Cards', 'Quick', 'Cooperative']);
  });

  it('passes its sizes and shapes down to the pills', () => {
    stub({ client: 300 });
    row();
    expect(document.querySelector('[data-kw]')?.className).toContain('shrink-0');
    expect(document.querySelector('[data-kw]')?.className).not.toContain('flex-1');
    expect(document.querySelector('.h-6')).toBeNull();
    cleanup();
    row({ spread: true });
    expect(document.querySelector('[data-kw]')?.className).toContain('sm:flex-1');
    cleanup();
    row({ spread: true, plain: true, tiny: true });
    expect(document.querySelector('[data-kw]')?.className).not.toContain('sm:flex-1');
    expect(document.querySelector('[data-kw]')?.className).toContain('flex-1');
    expect(document.querySelector('.h-6')).not.toBeNull();
  });
});

describe('KeywordRow pills', () => {
  it('toggle their keyword on a tap, shown or folded away, and light up', () => {
    stub({ client: 112 });
    row();
    const shown = () => screen.getAllByRole('button', { pressed: false });
    expect(shown().length).toBeGreaterThan(0);
    fireEvent.click(document.querySelector('[data-kw] [role="button"]') as HTMLElement);
    expect(document.querySelector('[data-kw] [aria-pressed="true"]')).not.toBeNull();
    const folded = document.querySelector('[data-bubble] [role="button"]') as HTMLElement;
    expect(folded).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(folded);
    expect(document.querySelector('[data-bubble] [aria-pressed="true"]')).not.toBeNull();
  });

  it('are plain labels where the filter is not theirs to change', () => {
    stub({ client: 112 });
    row({ plain: true }, '/?k=cooperative');
    expect(document.querySelectorAll('[data-kw] [role="button"]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-bubble] [role="button"]')).toHaveLength(0);
    expect(document.querySelector('.lit')).toBeNull();
  });

  it('stagger as the bubble opens', () => {
    stub({ client: 10 });
    row();
    const delays = Array.from(document.querySelectorAll<HTMLElement>('[data-bubble] > span')).map(
      (s) => s.style.transitionDelay,
    );
    expect(delays).toEqual(['0ms', '30ms', '60ms']);
  });

  it('light up in the bubble when the filter has them', () => {
    stub({ client: 112 });
    row({}, '/?k=cooperative');
    const bubble = document.querySelector('[data-bubble]') as HTMLElement;
    expect(bubble.querySelector('.lit')).toBeNull();
    cleanup();
    stub({ client: 10 });
    row({}, '/?k=cooperative');
    expect(document.querySelector('[data-bubble] .lit')).not.toBeNull();
  });
});

describe('KeywordRow bubble', () => {
  const clipRect = { left: 10, right: 210, width: 200 };

  it('narrows to the card that clips it and slides right until it fits', () => {
    stub({ client: 10, clip: clipRect, more: { right: 150 }, bubble: 120, lefts: [20, 35, 60] });
    row({}, '/', true);
    const bubble = document.querySelector('[data-bubble]') as HTMLElement;
    expect(bubble.style.maxWidth).toBe('184px');
    expect(bubble.style.right).toBe('-4px');
  });

  it('is held off the card edge on the right, and kept clear of the left one', () => {
    stub({
      client: 10,
      clip: { left: 10, right: 100, width: 90 },
      more: { right: 150 },
      bubble: 120,
      lefts: [20, 35, 60],
    });
    row({}, '/', true);
    const bubble = document.querySelector('[data-bubble]') as HTMLElement;
    expect(bubble.style.maxWidth).toBe('74px');
    expect(bubble.style.right).toBe('58px');
    cleanup();
    stub({ client: 10, clip: clipRect, more: { right: 50 }, bubble: 120, lefts: [20, 35, 60] });
    row({}, '/', true);
    expect((document.querySelector('[data-bubble]') as HTMLElement).style.right).toBe('-68px');
  });

  it('measures from the nearest ancestor that clips, however many sit between', () => {
    stub({ client: 10, clip: clipRect, more: { right: 150 }, bubble: 120, lefts: [20] });
    row({}, '/', true);
    expect((document.querySelector('[data-bubble]') as HTMLElement).style.maxWidth).toBe('184px');
  });

  it('is left alone with no clipping card, or one with no width', () => {
    stub({ client: 10, clip: clipRect, more: { right: 150 }, bubble: 120, lefts: [20] });
    row();
    expect((document.querySelector('[data-bubble]') as HTMLElement).style.maxWidth).toBe('');
    cleanup();
    stub({ client: 10, clip: { left: 0, right: 0, width: 0 }, bubble: 120, more: { right: 150 } });
    row({}, '/', true);
    expect((document.querySelector('[data-bubble]') as HTMLElement).style.maxWidth).toBe('');
    expect((document.querySelector('[data-bubble]') as HTMLElement).style.right).toBe('');
    cleanup();
    stub({ client: 10, clip: { left: 0, right: 5, width: -5 }, bubble: 120, more: { right: 150 } });
    row({}, '/', true);
    expect((document.querySelector('[data-bubble]') as HTMLElement).style.maxWidth).toBe('');
    expect((document.querySelector('[data-bubble]') as HTMLElement).style.right).toBe('');
  });

  it('is placed again as the card resizes, and when the folded pills change', () => {
    stub({ client: 10, clip: clipRect, more: { right: 150 }, bubble: 120, lefts: [20, 35, 60] });
    row({}, '/', true);
    const bubble = document.querySelector('[data-bubble]') as HTMLElement;
    layout.more = { right: 50 };
    act(() => observers.filter((o) => o.target).forEach((o) => o.cb()));
    expect(bubble.style.right).toBe('-68px');
  });

  describe('as a grid of two equal columns', () => {
    const wrapper = (kw: string) => document.querySelector(`[data-kw="${kw}"]`)!;

    it('gives a pill wider than half the row a whole row, and the others half each', () => {
      // 100 - 4 gap = two 48 cells: quick and card-game share row one, cooperative alone.
      stub({ client: 100 });
      row({ grid: true });
      expect(rowEl().className).toContain('grid-cols-2');
      expect(rowEl().className).not.toContain('flex-nowrap');
      expect(pills()).toHaveLength(3);
      expect(wrapper('cooperative').className).toContain('col-span-2');
      expect(wrapper('quick-play').className).not.toContain(' col-span-2');
      expect(wrapper('card-game').className).not.toContain(' col-span-2');
    });

    it('takes a pill that is exactly half the row as a half', () => {
      stub({ client: 100, widths: { 'quick-play': 30, 'card-game': 40, cooperative: 48, family: 20 } });
      row({ grid: true, keywords: [...KEYS, 'family'] });
      expect(pills()).toHaveLength(4);
      for (const kw of ['family', 'quick-play', 'card-game', 'cooperative'])
        expect(wrapper(kw).className).not.toContain(' col-span-2');
    });

    it('folds what does not fit in two rows into a "+N" that fills a half', () => {
      stub({ client: 60 });
      row({ grid: true });
      expect(pills()).toHaveLength(1);
      const more = screen.getByRole('button', { name: /^2 more/ });
      expect(more.className).toContain('w-full');
      expect(more.className).toContain('justify-center');
      expect(more.className).not.toContain('shrink-0');
    });

    it('gives a "+N" alone on its row the whole of it', () => {
      // Cell 48: family (60) too wide for half; row two alone, so "+N" has nothing beside.
      stub({ client: 100, widths: { 'quick-play': 30, 'card-game': 30, family: 60, cooperative: 60 } });
      row({ grid: true, keywords: [...KEYS, 'family'] });
      expect(document.querySelector('[data-more]')!.className).toContain('col-span-2');
    });

    it('measures a pill against half the row less the gap between the columns', () => {
      // Shortest first. The 50px family pill exceeds cell 48, taking row two; the last goes to "+2".
      stub({ client: 100, widths: { 'quick-play': 30, 'card-game': 30, family: 50, cooperative: 30 } });
      row({ grid: true, keywords: [...KEYS, 'family'] });
      expect(pills()).toHaveLength(2);
      expect(screen.getByRole('button', { name: /^2 more/ })).toBeInTheDocument();
    });

    it('lays out as a row of its own when it is not a grid', () => {
      stub({ client: 100 });
      row();
      expect(rowEl().className).toContain('flex-nowrap');
      expect(rowEl().className).not.toContain('grid-cols-2');
      expect(wrapper('quick-play').className).not.toContain('col-span-2');
      cleanup();
      stub({ client: 10 });
      row();
      expect(document.querySelector('[data-more]')!.className).toContain('shrink-0');
    });
  });

  describe('the open bubble', () => {
    it('closes on a tap outside the row, not on one inside it, and listens only while open', () => {
      stub({ client: 10 });
      const add = vi.spyOn(document, 'addEventListener');
      const remove = vi.spyOn(document, 'removeEventListener');
      row();
      expect(add).not.toHaveBeenCalledWith('pointerdown', expect.any(Function));
      fireEvent.click(screen.getByRole('button', { name: /more/ }));
      expect(add).toHaveBeenCalledWith('pointerdown', expect.any(Function));
      fireEvent.pointerDown(rowEl());
      expect(rowEl()).toHaveAttribute('data-open');
      fireEvent.pointerDown(document.body);
      expect(rowEl()).not.toHaveAttribute('data-open');
      expect(remove).toHaveBeenCalledWith('pointerdown', expect.any(Function));
    });

    it('closes when a pill in the row changes the filter, so the bubble never outlives the order it was drawn for', () => {
      stub({ client: 100 });
      row();
      fireEvent.click(screen.getByRole('button', { name: /more/ }));
      expect(rowEl()).toHaveAttribute('data-open');
      fireEvent.click(document.querySelector('[data-kw] .kw-pill')!);
      expect(rowEl()).not.toHaveAttribute('data-open');
    });
  });
});
