import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PollAddedCard from '../components/PollAddedCard';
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

describe('PollGameCard vote button', () => {
  it("is the card's footer, filling its width", () => {
    card();
    const vote = screen.getByRole('button', { name: /^Vote for / });
    expect(vote).toHaveClass('w-full');
    expect(vote.parentElement).toHaveClass('w-full');
    expect(vote.parentElement?.parentElement).toHaveClass('mt-auto');
  });

  it("is an added game's card footer too", () => {
    render(
      <MemoryRouter>
        <FilterProvider>
          <PollAddedCard entry={entry} voters={[]} ticked={false} onTick={() => {}} />
        </FilterProvider>
      </MemoryRouter>,
    );
    const vote = screen.getByRole('button', { name: /^Vote for / });
    expect(vote).toHaveClass('w-full');
    expect(vote.parentElement?.parentElement).toHaveClass('mt-auto');
  });
});

describe("an added game's awards sticker", () => {
  const added = (awards: PollEntry['awards']) =>
    render(
      <MemoryRouter>
        <FilterProvider>
          <PollAddedCard entry={{ ...entry, awards }} voters={[]} ticked={false} onTick={() => {}} />
        </FilterProvider>
      </MemoryRouter>,
    ).container.querySelector('.game-card');

  it("carries the layout lint's approved exception only where there is a sticker", () => {
    expect(added([{ name: 'Kennerspiel', result: 'Winner' }])).toHaveAttribute(
      'data-lint-ok',
      expect.stringMatching(/^padded: /),
    );
    expect(added([])).not.toHaveAttribute('data-lint-ok');
  });
});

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
