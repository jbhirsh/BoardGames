import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import KeywordTiles from '../components/KeywordTiles';
import { FilterProvider } from '../context/FilterContext';
import type { KeywordId } from '../data/types';

const SIX: KeywordId[] = ['party', 'social', 'deduction', 'hidden-roles', 'cooperative', 'classic'];

/** Lays the list out `room` wide, with each word `word` wide. */
function lay(room: number, word = 40) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(room);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-word') && this.style.width === 'min-content' ? word : 0;
  });
}

let resized: () => void = () => {};
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        resized = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
  Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'fonts');
});

function tiles(props: Partial<React.ComponentProps<typeof KeywordTiles>> = {}, url = '/') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <FilterProvider>
        <KeywordTiles keywords={SIX} {...props} />
      </FilterProvider>
    </MemoryRouter>,
  );
}
const items = () => within(screen.getByRole('list', { name: 'Keywords' })).getAllByRole('listitem');
const widths = () => [...new Set(items().map((li) => li.style.width))];
/** The tiles that start a line have no line at their left. */
const starts = () => items().flatMap((li, i) => (li.className.includes('border-l') ? [] : [i]));

describe('KeywordTiles', () => {
  it('shows every keyword, shortest name first, and no button', () => {
    tiles();
    expect(items().map((li) => li.textContent)).toEqual([
      'Party',
      'Social',
      'Classic',
      'Deduction',
      'Cooperative',
      'Hidden Roles',
    ]);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('puts what the filter has lit first, and Expansion ahead of that', () => {
    tiles({ expansion: true }, '/?k=cooperative');
    expect(
      items()
        .slice(0, 3)
        .map((li) => li.textContent),
    ).toEqual(['Expansion', 'Cooperative', 'Party']);
  });

  it('keeps them on one line where every word fits', () => {
    lay(6 * 45);
    tiles();
    expect(widths()).toEqual([expect.stringMatching(/^16\.6/)]);
    expect(starts()).toEqual([0]);
  });

  it('takes two even lines once a word would not fit', () => {
    lay(6 * 45 - 1);
    tiles();
    expect(starts()).toEqual([0, 3]);
    expect(widths()).toEqual([expect.stringMatching(/^33\.3/)]);
  });

  it('takes as many lines as the words need, down to one tile each', () => {
    lay(100, 40);
    tiles();
    expect(starts()).toEqual([0, 2, 4]);
    act(() => {
      lay(50, 80);
      document.fonts.dispatchEvent(new Event('loadingdone'));
    });
    expect(starts()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('fits again when its width changes', async () => {
    lay(600);
    tiles();
    lay(3 * 45);
    resized();
    await act(() => new Promise((done) => requestAnimationFrame(() => done(undefined))));
    expect(starts()).toEqual([0, 3]);
  });

  it('draws its icons by default', () => {
    const drawn = () => document.querySelector('svg')?.getAttribute('class')?.includes('animate-[ink');
    tiles();
    expect(drawn()).toBe(true);
  });

  it('leaves them still on a page turned to', () => {
    tiles({ draw: false });
    expect(document.querySelector('svg')?.getAttribute('class')).not.toContain('animate-[ink');
    expect(document.querySelector('path, circle, rect')).toHaveAttribute('pathLength', '1');
  });
});
