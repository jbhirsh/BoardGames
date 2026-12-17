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
    ['December 2', 'Catan: arriving December 2'],
    ['late December 2027, if the printer allows', 'Catan: arriving late December 2027, if the printer allows'],
    ['', 'Catan: arriving soon'],
  ])('is a calendar button that names what the owner typed (%j)', (arriving, label) => {
    render(<ArrivingPill name="Catan" arriving={arriving} />);
    expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    expect(screen.queryByText(/^Arriving/)).not.toBeInTheDocument();
  });

  it('is the same pill as the Play arrow it stands in for', () => {
    render(<ArrivingPill name="Catan" arriving="" />);
    expect(screen.getByRole('button')).toHaveClass('h-6', 'w-8', 'rounded-full');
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

  it('has the calendar in the actions cell of a table row, and an owned game does not', () => {
    const { container } = renderIn(
      <table>
        <tbody>
          <GameRow game={coming} isOpen={false} onToggle={() => {}} />
          <GameRow game={owned} isOpen={false} onToggle={() => {}} />
        </tbody>
      </table>,
    );
    const rows = container.querySelectorAll('tr.game-row');
    const calendar = within(rows[0] as HTMLElement).getByRole('button', {
      name: `${coming.name}: arriving ${coming.arriving}`,
    });
    expect(calendar.closest('td.col-actions')).not.toBeNull();
    expect(within(rows[1] as HTMLElement).queryByRole('button', { name: /: arriving/ })).not.toBeInTheDocument();
  });

  it("wears it in the action column of a phone line, beside the line's text", () => {
    const { container } = renderIn(
      <ul>
        <GameLine game={coming} isOpen={false} onToggle={() => {}} />
        <GameLine game={owned} isOpen={false} onToggle={() => {}} />
      </ul>,
    );
    const lines = container.querySelectorAll('li.line');
    const first = lines[0] as HTMLElement;
    const pill = within(first).getByRole('button', { name: `${coming.name}: arriving ${coming.arriving}` });
    expect(pill.closest('.flex-none.flex-col')).not.toBeNull();
    expect(within(lines[1] as HTMLElement).queryByRole('button', { name: /: arriving/ })).not.toBeInTheDocument();
  });

  it('keeps the rules link beside the calendar of a game on its way, on a line, so Play still opens its rules', () => {
    const { container } = renderIn(
      <ul>
        <GameLine game={coming} isOpen={false} onToggle={() => {}} />
      </ul>,
    );
    const line = container.querySelector('li.line') as HTMLElement;
    const calendar = within(line).getByRole('button', { name: `${coming.name}: arriving ${coming.arriving}` });
    const play = within(line).getByRole('link', { name: `Play ${coming.name}` });
    expect(play.parentElement).toContainElement(calendar);
  });
});
