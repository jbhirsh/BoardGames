import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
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

const subgames = () => screen.queryByRole('group', { name: 'Versions' });

describe('GameLine', () => {
  it("names the game, toggles with the game's name, and says its players and time", () => {
    const { onToggle, container } = renderLine(quickGame, false);
    expect(screen.getByRole('heading', { level: 3, name: quickGame.name })).toBeInTheDocument();
    expect(container.querySelector('.line-meta')).toHaveTextContent('2–4 10 min');
    fireEvent.click(screen.getByRole('button', { name: `More about ${quickGame.name}` }));
    expect(onToggle).toHaveBeenCalledWith(quickGame.name, `game-${quickGame.slug}`);
  });

  it('puts a Play arrow to the rulebook page at the right, and none for a game with no rulebook', () => {
    const { onToggle, unmount } = renderLine(quickGame, false);
    const play = screen.getByRole('link', { name: `Play ${quickGame.name}` });
    expect(play).toHaveAttribute('href', expect.stringContaining('/rules/'));
    fireEvent.click(play);
    expect(onToggle).not.toHaveBeenCalled();
    unmount();
    renderLine({ ...quickGame, rules: undefined }, false);
    expect(screen.queryByRole('link', { name: /^Play / })).toBeNull();
  });

  it('pages through the games inside it in the pop-up, once open and when they fit', () => {
    renderLine(addonGame, true);
    expect(subgames()).toBeInTheDocument();
    expect(
      within(within(screen.getByRole('dialog')).getByRole('group', { name: 'Versions' })).getByRole('button', {
        name: 'Big Box',
      }),
    ).toBeInTheDocument();
  });

  it('keeps the pop-up out while the line is shut', () => {
    renderLine(addonGame, false);
    expect(subgames()).toBeNull();
  });

  it('keeps the dots out when none of the games inside fits the filters', () => {
    renderLine(addonGame, true, '/?p=2');
    expect(subgames()).toBeNull();
  });

  it('pages the ones that fit when the filters are on, and has no dots for a game with nothing inside', () => {
    const { unmount } = renderLine(addonGame, true, '/?p=4');
    expect(subgames()).toBeInTheDocument();
    unmount();
    renderLine(quickGame, true);
    expect(subgames()).toBeNull();
  });
});

describe('GameLine version pager', () => {
  const sub = addonGame.subgames![0]!;

  it('flips the line to a game inside it with its dots, and back', () => {
    const { container } = renderLine(addonGame, false);
    fireEvent.click(screen.getByRole('button', { name: sub.name }));
    expect(screen.getByRole('heading', { level: 3, name: sub.name })).toBeInTheDocument();
    expect(container.querySelector('.line-meta')).toHaveTextContent(sub.players);
    fireEvent.click(screen.getByRole('button', { name: addonGame.name }));
    expect(screen.getByRole('heading', { level: 3, name: addonGame.name })).toBeInTheDocument();
  });

  it("doesn't open the pop-up when a dot is tapped", () => {
    const { onToggle } = renderLine(addonGame, false);
    fireEvent.click(screen.getByRole('button', { name: sub.name }));
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('has no dots for a game with nothing inside it', () => {
    const { container } = renderLine(quickGame, false);
    expect(container.querySelector('[aria-current]')).toBeNull();
  });
});
