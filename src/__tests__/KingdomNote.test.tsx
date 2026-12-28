import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, expect, it, vi } from 'vitest';
import KingdomPicker from '../components/KingdomPicker';
import type * as Cards from '../utils/kingdomCards';

// A note with each word the picker draws as an icon, and two that only contain one.
vi.mock('../utils/kingdomCards', async (load) => {
  const real = await load<typeof Cards>();
  const card = { ...real.KINGDOM_LIST[0]!, note: 'cardboard: trash an Action for 2 cards, discard' };
  return { ...real, KINGDOM_LIST: [card] };
});

beforeAll(() => {
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 50, 10);
});

it('draws trash, card and Action in a note as icons, and no word that only holds one', () => {
  const { container } = render(<KingdomPicker expansion picked={[]} onChange={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'View' }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Icons' }));
  const drawn = [...container.querySelectorAll('.align-\\[-3px\\]')];
  expect(drawn.map((icon) => icon.querySelector('.sr-only')!.textContent)).toEqual(['trash', 'Action', 'cards']);
  // "cards" and "card" are drawn alike, and neither as trash or an action
  expect(new Set(drawn.map((icon) => icon.innerHTML.replace(icon.textContent!, ''))).size).toBe(3);
  expect(container.textContent).toContain('cardboard: ');
  expect(container.textContent).toContain(', discard');
});
