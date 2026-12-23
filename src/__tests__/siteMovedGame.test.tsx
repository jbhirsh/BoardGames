import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import GameCard from '../components/GameCard';
import RulesLink from '../components/RulesLink';
import { FilterProvider } from '../context/FilterContext';
import { SCORE_PAD_KEYS } from '../data/scoreCalculators';
import type { Game } from '../data/types';
import { readCollection, type UncheckedGame } from '../utils/collectionAnswer';
import { ownCovers } from '../utils/heroCovers';
import { ANSWERED, SHELF } from './helpers/collection';
import { CollectionFixture } from './helpers/GamesFixture';
import { WISHLIST } from './helpers/wishlist';

// A game the owner moved from the wishlist on the site (#375): it has no
// rulebook, write-up or box art in storage, and a game of unknown length
// comes with it. What the page does with such a game, which the compiled-in
// and imported games never needed.

/** The game as the games query answers it after a move: no write-up, rulebook or game inside it. */
const answered = (over: Partial<UncheckedGame> = {}): UncheckedGame => ({
  ...ANSWERED[0],
  id: 'sprawl',
  name: 'Sprawl',
  status: 'OWNED',
  arriving: null,
  group: 'coop',
  players: '2–4',
  minPlayers: 2,
  maxPlayers: 4,
  dur: '30–60 min',
  minutes: 60,
  short: 'Build a city.',
  image: 'https://cf.geekdo-images.com/sprawl.jpg',
  art: null,
  detail: [],
  houseRules: [],
  rulebooks: [],
  subgames: [],
  ...over,
});
const read = (g: UncheckedGame) => readCollection([g]);
const movedOwned = () => read(answered()).shelf[0];
const movedArriving = (over: Partial<UncheckedGame> = {}) =>
  read(answered({ status: 'ARRIVING', ...over })).comingSoon[0];

describe('the adapter', () => {
  it('gives a game on its way an empty due label when it has none, and the label when it has one', () => {
    expect(movedArriving({ arriving: null }).arriving).toBe('');
    expect(movedArriving({ arriving: 'December 2' }).arriving).toBe('December 2');
    expect(movedOwned().arriving).toBeUndefined();
  });

  it('gives it no art when storage has none, so its place stays empty', () => {
    expect(movedOwned().img).toBeUndefined();
  });
});

function renderInRouter(ui: React.ReactElement, over: Partial<React.ComponentProps<typeof CollectionFixture>> = {}) {
  return render(
    <MemoryRouter>
      <CollectionFixture {...over}>
        <FilterProvider>{ui}</FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

describe('a moved game on the page', () => {
  it('says arriving soon on its card when it has no due label, and the date when it has one', () => {
    const { unmount } = renderInRouter(<GameCard game={movedArriving({ arriving: null })} />);
    fireEvent.click(screen.getByRole('button', { name: /arriving soon/ }));
    expect(screen.getByText('Arriving soon')).toBeInTheDocument();
    unmount();
    renderInRouter(<GameCard game={movedArriving({ arriving: 'December 2' })} />);
    fireEvent.click(screen.getByRole('button', { name: /arriving December 2/ }));
    expect(screen.getByText('Arriving December 2')).toBeInTheDocument();
  });

  it('shows no Arriving pill on a card in the collection', () => {
    renderInRouter(<GameCard game={movedOwned()} />);
    expect(screen.queryByText(/Arriving/)).not.toBeInTheDocument();
  });

  it('has a Play link like any collection game, and no Score button', () => {
    const game = movedOwned();
    renderInRouter(<RulesLink game={game} className="r" />);
    expect(screen.getByRole('link', { name: 'Play Sprawl' })).toHaveAttribute('href', '/rules/sprawl');
    expect(SCORE_PAD_KEYS.includes(game.slug)).toBe(false);
  });

  it('never takes a wishlist id that a score pad is named by', () => {
    for (const item of WISHLIST) expect(SCORE_PAD_KEYS.includes(item.id)).toBe(false);
  });
});

describe("the hero's covers, with a game of unknown length and none of its art", () => {
  const unknownLength: Game = { ...movedOwned(), mins: 0, dur: '' };

  it('keep a game with no bundled art off the covers, art from another server included', () => {
    const elsewhere: Game = { ...movedOwned(), img: 'https://cf.geekdo-images.com/sprawl.jpg' };
    expect(ownCovers([unknownLength, elsewhere]).map((c) => c.id)).toEqual([]);
    expect(ownCovers([...SHELF, unknownLength, elsewhere])).toHaveLength(SHELF.length);
  });
});
