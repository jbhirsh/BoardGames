import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import KingdomPicker from '../components/KingdomPicker';
import { KINGDOM_LIST, dealKingdom, sortCards, type KingdomCardInfo, type Pill } from '../utils/kingdomCards';

const find = (name: string) => KINGDOM_LIST.find((c) => c.name === name)!;
const shuffle = (names: string[]) => names.map(find);

describe('sortCards', () => {
  const cards = shuffle(['Upgrade', 'Cellar', 'Mill', 'Courtyard', 'Village', 'Duke']).reverse();
  it('lists the base game before Intrigue, each A to Z, whatever order it was given', () => {
    const out = sortCards(cards, 'set').map((c) => c.name);
    expect(out).toEqual(['Cellar', 'Village', 'Courtyard', 'Duke', 'Mill', 'Upgrade']);
  });
  it('lists by name even from a reversed list', () => {
    expect(sortCards(cards, 'name').map((c) => c.name)).toEqual([
      'Cellar',
      'Courtyard',
      'Duke',
      'Mill',
      'Upgrade',
      'Village',
    ]);
  });
});

describe('dealKingdom with a fixed luck', () => {
  const pool = KINGDOM_LIST.slice(0, 14);
  it('keeps the pool order when luck is always the top of the range', () => {
    expect(dealKingdom(pool, false, () => 0.999)).toEqual(pool.slice(0, 10).map((c) => c.name));
  });
  it('swaps each place with the first when luck is always the bottom', () => {
    const four = pool.slice(0, 4).map((c) => c.name);
    // i=3: swap 3 and 0, i=2: swap 2 and 0, i=1: swap 1 and 0.
    expect(dealKingdom(pool.slice(0, 4), false, () => 0)).toEqual([four[1], four[2], four[3], four[0]]);
  });
  it('spreads over the cost bands when asked, and not otherwise', () => {
    const even = dealKingdom(pool, true, () => 0.999);
    const any = dealKingdom(pool, false, () => 0.999);
    expect(even).not.toEqual(any);
    expect(new Set(even).size).toBe(10);
  });
  it('picks every card of a pool smaller than ten', () => {
    expect(dealKingdom(pool.slice(0, 3), true, () => 0.5).sort()).toEqual(
      pool
        .slice(0, 3)
        .map((c) => c.name)
        .sort(),
    );
  });
});

/** jsdom lays nothing out, so each pill's measures are given by what its label says. */
function measures(map: (label: string) => { scroll: number; client: number; height: number; offset: number }) {
  const at = (el: Element) => map(el.getAttribute('aria-label') ?? '');
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return at(this).scroll;
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.getAttribute('role') === 'img' ? at(this).client : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return at(this).offset;
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, 0, 10, at(this).height);
  });
}

type Observer = {
  callback: ResizeObserverCallback;
  observe: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
};
let observers: Observer[] = [];
beforeEach(() => {
  observers = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(callback: ResizeObserverCallback) {
        observers.push({ callback, observe: this.observe, disconnect: this.disconnect });
      }
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const mergeable = (c: KingdomCardInfo) =>
  c.rows.length > 1 && c.rows.flat().filter((p) => typeof p !== 'string' && !p.count).length > 1;
const subject = KINGDOM_LIST.find(mergeable)!;
const tile = (name: string) => screen.getByRole('button', { name: (label: string) => label.startsWith(name) });
const rowsOf = (name: string) => tile(name).querySelectorAll('.flex.w-full.flex-wrap').length;

describe('a card whose rows join into one line when they fit', () => {
  const fits = { scroll: 40, client: 40, height: 20, offset: 40 };
  const render1 = () => render(<KingdomPicker picked={[]} onChange={() => {}} />);

  it('keeps the rows joined when every pill fits, with room to spare at the limit', () => {
    measures(() => ({ ...fits, scroll: 40.5 }));
    render1();
    expect(rowsOf(subject.name)).toBe(1);
  });
  it('splits the rows when one pill is cut off, by even half a pixel', () => {
    measures((label) =>
      label === (subject.rows.flat().find((p) => typeof p !== 'string') as Pill).label ? { ...fits, scroll: 41 } : fits,
    );
    render1();
    expect(rowsOf(subject.name)).toBe(subject.rows.length);
  });
  it('splits the rows when one pill wraps onto a second line', () => {
    measures((label) =>
      label === (subject.rows.flat().find((p) => typeof p !== 'string') as Pill).label ? { ...fits, height: 23 } : fits,
    );
    render1();
    expect(rowsOf(subject.name)).toBe(subject.rows.length);
  });
  it('keeps the rows joined when every pill is exactly one line tall', () => {
    measures(() => ({ ...fits, height: 22 }));
    render1();
    expect(rowsOf(subject.name)).toBe(1);
  });
  it('splits when only one of several pills does not fit', () => {
    const last = [...subject.rows.flat()].reverse().find((p) => typeof p !== 'string') as Pill;
    measures((label) => (label === last.label ? { ...fits, height: 30 } : fits));
    render1();
    expect(rowsOf(subject.name)).toBe(subject.rows.length);
  });

  it('looks again, joined, when the card is resized, and not when its width is the same', () => {
    measures(() => fits);
    render1();
    const observer = observers.find((o) => o.observe.mock.calls.length > 0)!;
    expect(observers.every((o) => o.observe.mock.calls.length === 1)).toBe(true);
    // A card too narrow now: the pills no longer fit, so the rows split.
    measures((label) =>
      label === (subject.rows.flat().find((p) => typeof p !== 'string') as Pill).label ? { ...fits, scroll: 90 } : fits,
    );
    const before = rowsOf(subject.name);
    act(() => {
      observers.forEach((o) =>
        o.callback([{ contentRect: { width: 123 } } as ResizeObserverEntry], {} as ResizeObserver),
      );
    });
    expect(before).toBe(1);
    expect(rowsOf(subject.name)).toBe(subject.rows.length);
    expect(observer.disconnect).not.toHaveBeenCalled();
  });

  it('does not look again for the width it already had', () => {
    measures(() => fits);
    render1();
    measures((label) =>
      label === (subject.rows.flat().find((p) => typeof p !== 'string') as Pill).label ? { ...fits, scroll: 90 } : fits,
    );
    act(() => {
      observers.forEach((o) =>
        o.callback([{ contentRect: { width: 0 } } as ResizeObserverEntry], {} as ResizeObserver),
      );
    });
    expect(rowsOf(subject.name)).toBe(1);
  });

  it('watches only cards that can join, and lets go of them on unmount', () => {
    measures(() => fits);
    const { unmount } = render1();
    const joinable = KINGDOM_LIST.filter(mergeable).length;
    expect(observers).toHaveLength(joinable);
    unmount();
    expect(observers.every((o) => o.disconnect.mock.calls.length === 1)).toBe(true);
  });
});

describe('the long description', () => {
  it('measures each sentence from its own words', () => {
    const select = vi.spyOn(Range.prototype, 'selectNodeContents');
    Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 50, 10);
    render(<KingdomPicker picked={[]} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Long description' }));
    expect(select).toHaveBeenCalled();
    const sentence = document.querySelector<HTMLElement>('[data-sentence]')!;
    expect(sentence.style.width).toBe('50px');
  });
});

describe('what a tap on a chip or Clear choices leaves behind', () => {
  const onChange = vi.fn();
  afterEach(() => onChange.mockReset());

  it('counts only the picks of a set that is on, whatever the pad holds', () => {
    render(<KingdomPicker picked={['Cellar', 'Mill']} onChange={() => {}} />);
    expect(screen.getByText(/ of 10$/).textContent).toBe('2 of 10');
    fireEvent.click(screen.getByRole('button', { name: 'Intrigue' }));
    // The component shows its own sets; a pad still holding Mill counts only Cellar.
    expect(screen.getByText(/ of 10$/).textContent).toBe('1 of 10');
  });

  it('puts the highlight out when a set is turned off after a deal', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const { rerender } = render(<KingdomPicker picked={[]} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Random 10' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Any cards/ }));
    const dealtNames = onChange.mock.calls.at(-1)![0] as string[];
    rerender(<KingdomPicker picked={dealtNames} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Random 10' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Intrigue' }));
    const kept = onChange.mock.calls.at(-1)![0] as string[];
    expect(kept.every((n) => find(n).set === 'base')).toBe(true);
    rerender(<KingdomPicker picked={dealtNames} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Random 10' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('empties the picks and puts the highlight out on Clear choices', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const { rerender } = render(<KingdomPicker picked={[]} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Random 10' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Any cards/ }));
    rerender(<KingdomPicker picked={['Cellar']} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear choices' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
    // The pad keeps one pick: the highlight must already be out.
    rerender(<KingdomPicker picked={['Cellar']} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Random 10' })).toHaveAttribute('aria-pressed', 'false');
  });
});
