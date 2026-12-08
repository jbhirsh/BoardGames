import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import GameLine from '../components/GameLine';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { addonGame, quickGame } from './testData';
import type { Game } from '../data/types';

function renderLine(game: Game, isOpen: boolean, url = '/') {
  const onToggle = vi.fn();
  const view = render(
    <MemoryRouter initialEntries={[url]}>
      <CollectionFixture>
        <FilterProvider>
          <ul>
            <GameLine game={game} isOpen={isOpen} onToggle={onToggle} />
          </ul>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
  return { ...view, onToggle };
}

const subgames = () => screen.queryByRole('heading', { level: 3, name: 'Expansions' });

describe('GameLine', () => {
  it("names the game, toggles with the game's name, and says its players and time", () => {
    const { onToggle, container } = renderLine(quickGame, false);
    expect(screen.getByRole('heading', { level: 3, name: quickGame.name })).toBeInTheDocument();
    expect(container.querySelector('.line-meta')).toHaveTextContent('2–4 players · 10 min');
    fireEvent.click(screen.getByRole('button', { name: `Show details for ${quickGame.name}` }));
    expect(onToggle).toHaveBeenCalledWith(quickGame.name);
  });

  it('lists the games inside it, under their own heading, once open and when they fit', () => {
    renderLine(addonGame, true);
    expect(subgames()).toBeInTheDocument();
    expect(screen.getByText('Big Box', { exact: false })).toBeInTheDocument();
  });

  it('keeps that list out while the line is shut', () => {
    renderLine(addonGame, false);
    expect(subgames()).toBeNull();
  });

  it('keeps that list out when none of the games inside fits the filters', () => {
    renderLine(addonGame, true, '/?p=2');
    expect(subgames()).toBeNull();
  });

  it('lists the ones that fit when the filters are on, and has no list for a game with nothing inside', () => {
    const { unmount } = renderLine(addonGame, true, '/?p=4');
    expect(subgames()).toBeInTheDocument();
    unmount();
    renderLine(quickGame, true);
    expect(subgames()).toBeNull();
  });
});
