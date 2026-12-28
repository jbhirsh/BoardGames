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
    expect(even).toHaveLength(10);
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

/** jsdom lays nothing out, so each pill's width and line are given by what its label says. */
type Measure = { width: number; top: number };
function measures(map: (label: string) => Measure, body = 1000) {
  const at = (el: Element) => map(el.getAttribute('aria-label') ?? '');
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.getAttribute('role') === 'img' ? 0 : body;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return at(this).top;
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, 0, at(this).width, 20);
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
// From the base set, as a picker showing 26 cards draws in half the time.
const subject = KINGDOM_LIST.find((c) => c.set === 'base' && mergeable(c))!;
// `hidden` skips the visibility check, the costly part across 52 cards.
const tile = (name: string) =>
  screen.getByRole('button', { name: (label: string) => label.startsWith(name), hidden: true });
const rowsOf = (name: string) => tile(name).querySelectorAll('.flex.w-full.flex-wrap').length;

describe('a card whose rows join into one line when they fit', () => {
  const fits: Measure = { width: 40, top: 0 };
  const firstPill = (subject.rows.flat().find((p) => typeof p !== 'string') as Pill).label;
  const render1 = () => {
    const view = render(<KingdomPicker expansion={false} picked={[]} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'View', hidden: true }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Icons', hidden: true }));
    return view;
  };
  const pillCount = subject.rows.flat().filter((p) => typeof p !== 'string' && !p.count).length;
  const room = pillCount * 40 + (pillCount - 1) * 16;

  it('keeps the rows joined when the pills and the air between them just fit', () => {
    measures(() => fits, room);
    render1();
    expect(rowsOf(subject.name)).toBe(1);
  });
  it('splits the rows when the air between pills is short by a pixel', () => {
    measures(() => fits, room - 1);
    render1();
    expect(rowsOf(subject.name)).toBe(subject.rows.length);
  });
  it('splits the rows when one pill sits on a second line', () => {
    measures((label) => (label === firstPill ? { ...fits, top: 24 } : fits), room + 100);
    render1();
    expect(rowsOf(subject.name)).toBe(subject.rows.length);
  });
  it('splits when only the last of several pills sits on another line', () => {
    const last = [...subject.rows.flat()].reverse().find((p) => typeof p !== 'string' && !p.count) as Pill;
    measures((label) => (label === last.label ? { ...fits, top: 24 } : fits), room + 100);
    render1();
    expect(rowsOf(subject.name)).toBe(subject.rows.length);
  });

  it('looks again, joined, when the card is resized, and not when its width is the same', () => {
    measures(() => fits, room);
    const view = render1();
    expect(observers.every((o) => o.observe.mock.calls.length === 1)).toBe(true);
    const before = rowsOf(subject.name);
    // A card too narrow now: the pills no longer fit, so the rows split.
    measures(() => fits, room - 50);
    act(() => {
      observers.forEach((o) =>
        o.callback([{ contentRect: { width: 123 } } as ResizeObserverEntry], {} as ResizeObserver),
      );
    });
    expect(before).toBe(1);
    expect(rowsOf(subject.name)).toBe(subject.rows.length);
    view.unmount();
  });

  it('does not look again for the width it already had', () => {
    measures(() => fits, room);
    render1();
    measures(() => fits, room - 50);
    act(() => {
      observers.forEach((o) =>
        o.callback([{ contentRect: { width: room } } as ResizeObserverEntry], {} as ResizeObserver),
      );
    });
    expect(rowsOf(subject.name)).toBe(1);
  });

  it('watches only cards that can join, and lets go of them on unmount', () => {
    measures(() => fits, room);
    const { unmount } = render1();
    const joinable = KINGDOM_LIST.filter((c) => c.set === 'base' && mergeable(c)).length;
    expect(observers).toHaveLength(joinable);
    unmount();
    expect(observers.every((o) => o.disconnect.mock.calls.length === 1)).toBe(true);
  });
});

describe('what a tap on a chip or Clear choices leaves behind', () => {
  const onChange = vi.fn();
  afterEach(() => onChange.mockReset());

  it('counts only the picks of a set that is on, whatever the pad holds', () => {
    const pressed = () =>
      screen.getAllByRole('button', { pressed: true }).filter((b) => b.closest('[aria-label="Cards"]'));
    render(<KingdomPicker expansion picked={['Cellar', 'Mill']} onChange={() => {}} />);
    expect(pressed()).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Intrigue' }));
    // The component shows its own sets; a pad still holding Mill counts only Cellar.
    expect(pressed()).toHaveLength(1);
  });

  it('puts the highlight out when a set is turned off after a deal', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const { rerender } = render(<KingdomPicker expansion picked={[]} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Deal 10' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Any cards/ }));
    const dealtNames = onChange.mock.calls.at(-1)![0] as string[];
    rerender(<KingdomPicker expansion picked={dealtNames} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Deal 10' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Intrigue' }));
    const kept = onChange.mock.calls.at(-1)![0] as string[];
    expect(kept.every((n) => find(n).set === 'base')).toBe(true);
    rerender(<KingdomPicker expansion picked={dealtNames} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Deal 10' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('empties the picks and puts the highlight out on Clear choices', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const { rerender } = render(<KingdomPicker expansion={false} picked={[]} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Deal 10' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Any cards/ }));
    rerender(<KingdomPicker expansion={false} picked={['Cellar']} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear choices' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
    // The pad keeps one pick: the highlight must already be out.
    rerender(<KingdomPicker expansion={false} picked={['Cellar']} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Deal 10' })).toHaveAttribute('aria-pressed', 'false');
  });
});
