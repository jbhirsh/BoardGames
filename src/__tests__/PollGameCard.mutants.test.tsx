import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PollGameCard from '../components/PollGameCard';
import { FilterProvider } from '../context/FilterContext';
import { deckGame } from './testData';
import type { PollEntry } from '../utils/poll';
import type { Game } from '../data/types';

const game: Game = { ...deckGame, weight: 2.3 };
const entry: PollEntry = {
  key: game.slug,
  name: game.name,
  players: game.players,
  dur: game.dur,
  short: game.short || null,
  game,
  img: game.img,
  awards: [],
} as unknown as PollEntry;

const card = () =>
  render(
    <MemoryRouter>
      <FilterProvider>
        <PollGameCard game={game} entry={entry} voters={[]} ticked={false} onTick={() => {}} />
      </FilterProvider>
    </MemoryRouter>,
  );

describe('PollGameCard difficulty', () => {
  it("shows the game's own on its first page and none on a version's page", () => {
    card();
    expect(screen.getByText('Difficulty: Medium')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Next: / }));
    expect(screen.queryByText(/^Difficulty:/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Previous: / }));
    expect(screen.getByText('Difficulty: Medium')).toBeInTheDocument();
  });
});
