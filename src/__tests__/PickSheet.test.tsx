import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PickSheet from '../components/PickSheet';

const covers = ['/1.webp', '/2.webp', '/3.webp', '/4.webp', '/5.webp'];

function show(props: Partial<Parameters<typeof PickSheet>[0]> = {}) {
  const onPick = vi.fn();
  render(<PickSheet line="From 30 games" covers={covers} onPick={onPick} onClose={() => {}} {...props} />);
  const art = (name: string) => screen.getByRole('button', { name }).firstElementChild!;
  return { onPick, art };
}

const sources = (el: Element) => [...el.querySelectorAll('img')].map((img) => img.getAttribute('src'));
const has = (el: Element, name: string) => [...el.children].map((child) => child.classList.contains(name));

describe('the pictures on the three ways', () => {
  it('draws the spotlight as nine covers with the middle one lit, going round again where few', () => {
    const { art } = show();
    const grid = art('Spotlight').firstElementChild!;
    expect(sources(grid)).toEqual([...covers, ...covers.slice(0, 4)]);
    expect(has(grid, 'outline-gold')).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => i === 4));
    expect(has(grid, 'opacity-50')).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => i !== 4));
  });

  it('draws the slot machine as three lines, from the fourth cover on, the middle one lit', () => {
    const { art } = show();
    const reel = art('Slot machine').firstElementChild!;
    expect(sources(reel)).toEqual(['/4.webp', '/5.webp', '/1.webp']);
    expect(has(reel, 'border-gold')).toEqual([false, true, false]);
    expect(has(reel, 'opacity-45')).toEqual([true, false, true]);
  });

  it('draws three card backs fanned, each with its shadow, the middle one raised', () => {
    const { art } = show();
    const cards = [...art('Fortune cards').querySelectorAll('g')];
    const at = (el: Element, names: string[]) => names.map((name) => el.getAttribute(name));
    expect(
      cards.map((g) => [
        g.getAttribute('transform'),
        at(g.querySelector('rect')!, ['x', 'y']),
        at(g.querySelector('image')!, ['x', 'y']),
      ]),
    ).toEqual([
      ['rotate(-12 32 50)', ['8', '12'], ['8', '10']],
      ['rotate(0 48 43)', ['24', '5'], ['24', '3']],
      ['rotate(12 64 50)', ['40', '12'], ['40', '10']],
    ]);
  });

  it('picks the way tapped', () => {
    const { onPick } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Slot machine' }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith('slot');
  });
});
