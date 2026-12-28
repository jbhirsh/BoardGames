import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import KingdomPicker from '../components/KingdomPicker';
import { PillRow } from '../components/KingdomPills';
import { KINGDOM_LIST } from '../utils/kingdomCards';

// jsdom draws nothing, so a range has no size; the long description fits its sentences to it.
beforeAll(() => {
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 50, 10);
});

/** What each card says it does is the whole point of the list, so every card's data is pinned. */
describe('the Kingdom card list', () => {
  it.each(KINGDOM_LIST.map((c) => [c.name, c] as const))('%s says what it does', (_name, card) => {
    expect(card).toMatchSnapshot();
  });
});

describe('a card as pills', () => {
  it.each(KINGDOM_LIST.map((c) => [c.name, c] as const))('draws %s as pills', (_name, card) => {
    const { container } = render(
      <div>
        {card.rows.map((row, i) => (
          <div key={i}>
            <PillRow row={row} />
          </div>
        ))}
      </div>,
    );
    expect(container.innerHTML).toMatchSnapshot();
  });
});

describe('the Kingdom picker as drawn', () => {
  const picked = ['Cellar', 'Gardens', 'Nobles'];

  it('draws every card in icons and words, with a few picked', () => {
    const { container } = render(<KingdomPicker expansion picked={picked} onChange={() => {}} />);
    expect(container.innerHTML).toMatchSnapshot('long');
  });

  it('draws its menus open', () => {
    const { container } = render(<KingdomPicker expansion picked={[]} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sort' }));
    expect(container.innerHTML).toMatchSnapshot('sort menu');
    fireEvent.click(screen.getByRole('button', { name: 'Deal 10' }));
    expect(container.innerHTML).toMatchSnapshot('random menu');
  });

  it('draws every card in icons, with a few picked', () => {
    const { container } = render(<KingdomPicker expansion picked={picked} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'View' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Icons' }));
    expect(container.innerHTML).toMatchSnapshot('short');
  });
});
