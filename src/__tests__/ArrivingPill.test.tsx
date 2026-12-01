import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ArrivingPill from '../components/ArrivingPill';
import GameRow from '../components/GameRow';
import GameLine from '../components/GameLine';
import { FilterProvider } from '../context/FilterContext';
import { COMING_SOON, SHELF } from './helpers/collection';
import { CollectionFixture } from './helpers/GamesFixture';

describe('ArrivingPill', () => {
  it.each([
    ['December 2', 'Arriving December 2'],
    ['late December 2027, if the printer allows', 'Arriving late December 2027, if the printer allows'],
    ['', 'Arriving'],
  ])('says what the owner typed after "Arriving" (%j)', (arriving, shown) => {
    render(<ArrivingPill arriving={arriving} />);
    expect(screen.getByText(shown, { exact: true })).toBeInTheDocument();
  });
});

function renderIn(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <CollectionFixture>
        <FilterProvider>{ui}</FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

describe('a game on its way in the list', () => {
  const coming = COMING_SOON[0]!;
  const owned = SHELF[0]!;

  it('wears the pill under its name in a table row, and an owned game does not', () => {
    const { container } = renderIn(
      <table>
        <tbody>
          <GameRow game={coming} isOpen={false} onToggle={() => {}} />
          <GameRow game={owned} isOpen={false} onToggle={() => {}} />
        </tbody>
      </table>,
    );
    const rows = container.querySelectorAll('tr.game-row');
    expect(within(rows[0] as HTMLElement).getByText(`Arriving ${coming.arriving}`)).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).queryByText(/^Arriving/)).not.toBeInTheDocument();
  });

  it('wears it between the name and the meta line of a phone line', () => {
    const { container } = renderIn(
      <ul>
        <GameLine game={coming} isOpen={false} onToggle={() => {}} />
        <GameLine game={owned} isOpen={false} onToggle={() => {}} />
      </ul>,
    );
    const lines = container.querySelectorAll('li.line');
    const first = lines[0] as HTMLElement;
    const pill = within(first).getByText(`Arriving ${coming.arriving}`);
    expect(pill.compareDocumentPosition(first.querySelector('.line-meta')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(lines[1] as HTMLElement).queryByText(/^Arriving/)).not.toBeInTheDocument();
  });
});
