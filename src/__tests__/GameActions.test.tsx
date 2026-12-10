import { describe, it, expect, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import GameActions from '../components/GameActions';
import { FilterProvider } from '../context/FilterContext';
import { quickGame, bananagramsGame, sevenWondersGame } from './testData';
import type { Game } from '../data/types';
import { renderRouted } from './routed';

function renderActions(game: Game, onOuter = vi.fn()) {
  // The row's click handler stands in for the list row the bar sits in.
  const router = renderRouted(
    <FilterProvider>
      <table>
        <tbody>
          <tr onClick={onOuter}>
            <td data-testid="cell">
              <GameActions game={game} />
            </td>
          </tr>
        </tbody>
      </table>
    </FilterProvider>,
  );
  const cell = screen.getByTestId('cell');
  return { router, cell, bar: cell.firstElementChild as HTMLElement | null, onOuter };
}

describe('GameActions', () => {
  it.each([
    ['7 Wonders', sevenWondersGame],
    ['Bananagrams', bananagramsGame],
  ])('offers only Play to %s, whatever tools it has', (name, game) => {
    const { bar } = renderActions(game);
    expect(
      within(bar!)
        .getAllByRole('link')
        .map((a) => a.getAttribute('aria-label')),
    ).toEqual([`Play ${name}`]);
  });

  it('shows no Score, Timer, Word Checker or video', () => {
    const { cell } = renderActions(sevenWondersGame);
    expect(within(cell).queryByRole('link', { name: /Score|Timer|Word Checker|YouTube/ })).not.toBeInTheDocument();
  });

  it('closes an open row, with no tooltip but its name', () => {
    const { bar } = renderActions(quickGame);
    expect(bar).toHaveClass('row-expand-foot');
    expect(within(bar!).getByRole('link', { name: 'Play Quick Game' })).toHaveAttribute('title', 'Play Quick Game');
  });

  it('shows nothing for a game with no rulebook, not even a search for one', () => {
    const { cell } = renderActions({ ...quickGame, rules: undefined });
    expect(cell).toBeEmptyDOMElement();
  });

  it('opens the game as leaving the list, without toggling the row', () => {
    const { router, onOuter } = renderActions(sevenWondersGame);
    fireEvent.click(screen.getByRole('link', { name: 'Play 7 Wonders' }));
    expect(router.state.location).toMatchObject({ pathname: '/rules/7-wonders', state: { fromList: true } });
    expect(onOuter).not.toHaveBeenCalled();
  });
});
