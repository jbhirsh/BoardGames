import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import DeckOverview from '../components/DeckOverview';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { deckGame } from './testData';
import type { Game } from '../data/types';

// The Card Deck's page: Speed seats 2, President 4 to 8, so the most any game seats is 8.
const at = (name: string) => `gameroom:players:${name}`;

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
const count = () => document.querySelector('p[aria-live="polite"]')!.textContent;
const listed = () => screen.queryAllByRole('link').map((l) => l.textContent);
const popup = () => screen.queryByRole('dialog', { name: 'How many are playing?' });

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('DeckOverview, which games it lists', () => {
  it('lists every game and asks how many are playing, until a count is chosen', () => {
    renderDeck();
    expect(count()).toBe('2 games');
    expect(listed()).toHaveLength(2);
    expect(popup()).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Change: Choose players' })).toBeInTheDocument();
  });

  it('says no games when the deck has none', () => {
    renderDeck('/rules/deck', { ...deckGame, subgames: undefined });
    expect(count()).toBe('0 games');
  });

  it('takes the players filter as the count when it names one the games seat, ends included', () => {
    renderDeck('/rules/deck?p=8');
    expect(count()).toBe('1 game for 8 players');
    expect(popup()).toBeNull();
    cleanup();
    localStorage.clear();
    renderDeck('/rules/deck?p=1');
    expect(count()).toBe('No games for 1 players');
    expect(screen.getByRole('button', { name: 'Change: 1 player' })).toBeInTheDocument();
    cleanup();
    localStorage.clear();
    renderDeck('/rules/deck?p=2');
    expect(count()).toBe('1 game for 2 players');
  });

  it('ignores a filter no game seats the table of, and says when no game seats the count', () => {
    renderDeck('/rules/deck?p=9');
    expect(count()).toBe('2 games');
    expect(popup()).not.toBeNull();
    cleanup();
    renderDeck('/rules/deck?p=3');
    expect(count()).toBe('No games for 3 players');
    expect(listed()).toHaveLength(0);
  });

  it('counts the games for two players in the plural', () => {
    renderDeck('/rules/deck?p=5');
    expect(count()).toBe('1 game for 5 players');
    expect(listed()).toHaveLength(1);
  });
});

describe('DeckOverview, what a tap on a game does', () => {
  it('opens the game’s own page, keeping where the reader came from and saying it came from the deck', () => {
    renderDeck('/rules/deck?p=2');
    fireEvent.click(screen.getByRole('link', { name: /Speed/ }));
    const where = JSON.parse(screen.getByLabelText('where').textContent!) as unknown;
    expect(where).toEqual({ pathname: '/rules/deck/speed', state: { from: 'home', fromDeck: true } });
  });

  it('saves the count the game was chosen for, and nothing when none was chosen', () => {
    renderDeck('/rules/deck?p=2');
    fireEvent.click(screen.getByRole('link', { name: /Speed/ }));
    expect(localStorage.getItem(at('card-deck.speed'))).toBe(JSON.stringify({ players: 2, part: null }));
    cleanup();
    localStorage.clear();
    renderDeck();
    fireEvent.click(within(popup()!).getByRole('button', { name: 'Close How many are playing?' }));
    fireEvent.click(screen.getByRole('link', { name: /President/ }));
    expect(localStorage.getItem(at('card-deck.president'))).toBeNull();
  });
});

describe('DeckOverview, the players pop-up', () => {
  it('closes once a count is saved, however it was opened', () => {
    renderDeck('/rules/deck?p=2');
    fireEvent.click(screen.getByRole('button', { name: 'Change: 2 players' }));
    expect(popup()).not.toBeNull();
    fireEvent.click(within(popup()!).getByRole('button', { name: '4' }));
    fireEvent.click(within(popup()!).getByRole('button', { name: 'Save' }));
    expect(popup()).toBeNull();
    expect(count()).toBe('1 game for 4 players');
    expect(listed()).toHaveLength(1);
  });

  it('offers a count up to the most any game seats, and stays shut once dismissed', () => {
    renderDeck();
    const group = within(popup()!).getByRole('group', { name: 'Players' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    fireEvent.click(within(popup()!).getByRole('button', { name: 'Close How many are playing?' }));
    expect(popup()).toBeNull();
    expect(count()).toBe('2 games');
  });
});
