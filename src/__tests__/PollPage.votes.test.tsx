import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import PollPage from '../components/PollPage';
import type { PollData } from '../client/pollApi';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { stubGraphql } from './helpers/graphqlFetch';
import { buttonIn } from './helpers/buttons';

// A poll's games in order of their votes (#291): as they come in. Also from the sort menu and the table's heading.

const ID = '0123456789abcdef';
const [first, second, third] = SHELF;

/** Renders the poll of the shelf's first three games, whose votes the ballot writes never answer. */
async function open(over: Partial<PollData> = {}) {
  const poll: PollData = {
    id: ID,
    title: 'Friday night',
    games: [first.slug, second.slug, third.slug],
    addedGames: [],
    closesAt: new Date(2030, 0, 8).getTime(),
    ballots: [{ name: 'Sam', picks: [second.slug], alias: null }],
    mine: { name: 'Jo', picks: [], alias: null },
    filters: null,
    masked: false,
    ...over,
  };
  stubGraphql({ Poll: () => ({ poll }), SetBallot: () => new Promise(() => {}) });
  render(
    <CollectionFixture>
      <MemoryRouter initialEntries={[`/poll/${ID}`]}>
        <FilterProvider>
          <Routes>
            <Route path="/poll/:id" element={<PollPage />} />
          </Routes>
        </FilterProvider>
      </MemoryRouter>
    </CollectionFixture>,
  );
  await screen.findByRole('heading', { level: 2, name: 'Friday night' });
}

const cards = () => [...document.querySelectorAll('h3')].map((h) => h.textContent);
const rows = () => [...document.querySelectorAll('tbody .col-name-wrap button')].map((b) => b.textContent);
const tickOf = (name: string) => buttonIn(document, (label) => label.startsWith(`Vote for ${name}`));

beforeEach(() => {
  localStorage.clear();
  stubMatchMedia(true);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a poll in order of its votes', () => {
  it.each([
    ['a phone’s rows', true, null],
    ['a phone’s cards', true, 'Show as cards'],
    ['wider cards', false, null],
    ['the table', false, 'List view'],
  ])('casts a vote on %s without opening the game', async (_, phone, view) => {
    stubMatchMedia(phone);
    await open();
    if (view !== null) fireEvent.click(screen.getByRole('button', { name: view }));
    fireEvent.click(tickOf(third.name));
    expect(tickOf(third.name)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves a game up as its votes come in, and down as they go', async () => {
    await open();
    expect(cards()).toEqual([second.name, first.name, third.name]);
    fireEvent.click(tickOf(third.name));
    expect(cards()).toEqual([second.name, third.name, first.name]);
    fireEvent.click(tickOf(third.name));
    expect(cards()).toEqual([second.name, first.name, third.name]);
  });

  it('sorts by the votes as they stand when picked again after another sort', async () => {
    stubMatchMedia(false);
    await open({ ballots: [] });
    const pick = (option: string) => {
      fireEvent.click(screen.getByRole('button', { name: /^Sort/ }));
      fireEvent.click(screen.getByRole('radio', { name: option }));
    };
    pick('A→Z');
    fireEvent.click(tickOf(third.name));
    pick('Most votes');
    expect(cards()[0]).toBe(third.name);
  });

  it('sorts the table by its Votes heading, most first and then fewest', async () => {
    stubMatchMedia(false);
    await open({
      ballots: [
        { name: 'Sam', picks: [second.slug, third.slug], alias: null },
        { name: 'Dana', picks: [second.slug], alias: null },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: 'List view' }));
    const head = () => screen.getByRole('columnheader', { name: /^Votes/ });
    const most = [second.name, third.name, first.name];
    expect(rows()).toEqual(most);
    expect(head()).toHaveClass('sort-desc');
    expect(head()).toHaveTextContent('▼');
    fireEvent.click(head());
    expect(rows()).toEqual([...most].reverse());
    expect(head()).toHaveClass('sort-asc');
    expect(head()).toHaveTextContent('▲');
    fireEvent.click(head());
    expect(rows()).toEqual(most);
    fireEvent.click(screen.getByRole('columnheader', { name: /^Name/ }));
    expect(head()).not.toHaveClass('sort-asc', 'sort-desc');
    expect(head().textContent).toBe('Votes');
    fireEvent.click(head());
    expect(rows()).toEqual(most);
    expect(head()).toHaveClass('sort-desc');
  });
});
