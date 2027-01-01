import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import PollPage from '../components/PollPage';
import type { PollData } from '../client/pollApi';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { stubGraphql } from './helpers/graphqlFetch';

// A poll with an anonymous voter: what the page says, and whose character is whose (#291).

const ID = '0123456789abcdef';
const [first] = SHELF;
const LINE = 'Names are swapped for Clue characters because someone voted anonymously.';

async function open(over: Partial<PollData>) {
  const poll: PollData = {
    id: ID,
    title: 'Friday night',
    games: [first.slug],
    addedGames: [],
    closesAt: new Date(2030, 0, 8).getTime(),
    ballots: [{ name: 'Mrs. Peacock', picks: [first.slug], alias: 'Mrs. Peacock' }],
    mine: { name: '', picks: [first.slug], alias: 'Mr. Green' },
    filters: null,
    masked: true,
    ...over,
  };
  stubGraphql({ Poll: () => ({ poll }) });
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

beforeEach(() => {
  localStorage.clear();
  stubMatchMedia(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a poll with an anonymous voter', () => {
  it('says why the names are characters, and which one an anonymous voter is', async () => {
    await open({});
    expect(screen.getByText(LINE)).toBeInTheDocument();
    const rename = screen.getByRole('button', { name: 'Voting as Anonymous. Change name' });
    expect(rename).toHaveTextContent('Anonymous');
    expect(rename.parentElement).toHaveTextContent('Anonymous, shown as Mr. Green');
    expect(screen.getByRole('button', { name: 'Voted by Mrs. Peacock, Mr. Green' })).toHaveTextContent('PeacockGreen');
  });

  it('keeps a named voter’s own name, with the character beside it', async () => {
    await open({ mine: { name: 'Jo', picks: [first.slug], alias: 'Mr. Green' } });
    const rename = screen.getByRole('button', { name: 'Voting as Jo. Change name' });
    expect(rename.parentElement).toHaveTextContent('Jo, shown as Mr. Green');
  });

  it('names no character before a vote is in, and says nothing of Clue where every name shows', async () => {
    await open({ mine: { name: 'Jo', picks: [], alias: 'Mr. Green' } });
    expect(screen.queryByText(/shown as/)).toBeNull();
    cleanup();
    await open({ masked: false, ballots: [], mine: null });
    expect(screen.queryByText(LINE)).toBeNull();
  });
});
