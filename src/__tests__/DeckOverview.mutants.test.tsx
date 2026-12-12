import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import DeckOverview from '../components/DeckOverview';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { deckGame } from './testData';
import type { Game } from '../data/types';

// The Card Deck's page: all of its games, with no count asked (each game asks its own).
const stateOf = (l: { state: unknown }) => l.state;

function Where() {
  const location = useLocation();
  const state = stateOf(location);
  return <output aria-label="where">{JSON.stringify({ pathname: location.pathname, state })}</output>;
}

function renderDeck(url = '/rules/deck', game: Game = deckGame, arrival: unknown = { from: 'home' }) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <CollectionFixture>
        <FilterProvider>
          <Routes>
            <Route path="/rules/deck" element={<DeckOverview game={game} arrival={arrival} />} />
            <Route path="*" element={<Where />} />
          </Routes>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}
const listed = () => screen.queryAllByRole('link').map((l) => l.textContent);

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('DeckOverview', () => {
  it('lists every game and asks nothing, whatever the players filter says', () => {
    renderDeck('/rules/deck?p=8');
    expect(listed()).toHaveLength(2);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Change:/ })).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it('lists nothing when the deck has no games', () => {
    renderDeck('/rules/deck', { ...deckGame, subgames: undefined });
    expect(listed()).toHaveLength(0);
  });

  it('opens a game’s own page, keeping where the reader came from and saying it came from the deck', () => {
    renderDeck();
    fireEvent.click(screen.getByRole('link', { name: /Speed/ }));
    const where = JSON.parse(screen.getByLabelText('where').textContent!) as unknown;
    expect(where).toEqual({ pathname: '/rules/deck/speed', state: { from: 'home', fromDeck: true } });
    expect(localStorage.length).toBe(0);
  });
});
