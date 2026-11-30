import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import Hero from '../components/Hero';
import GameCard from '../components/GameCard';
import RulesLink from '../components/RulesLink';
import { FilterProvider } from '../context/FilterContext';
import { SCORE_CALCULATORS } from '../data/scoreCalculators';
import type { Game } from '../data/types';
import { readCollection, type UncheckedGame } from '../utils/collectionAnswer';
import { collectionSpan } from '../utils/collectionStats';
import { ownCovers } from '../utils/heroCovers';
import { rulesURL } from '../utils/urls';
import { ANSWERED, SHELF } from './helpers/collection';
import { CollectionFixture } from './helpers/GamesFixture';
import { WISHLIST } from './helpers/wishlist';

// A game the owner moved from the wishlist on the site (#375): it has no
// rulebook, write-up or art this build bundles, and a game of unknown length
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
  detail: [],
  houseRules: [],
  rulebooks: [],
  subgames: [],
  ...over,
});
const FILES = { rulebooks: {}, art: new Set<string>() };
const read = (g: UncheckedGame) => readCollection([g], FILES);
const movedOwned = () => read(answered()).shelf[0];
const movedArriving = (over: Partial<UncheckedGame> = {}) =>
  read(answered({ status: 'ARRIVING', ...over })).comingSoon[0];

describe('the adapter', () => {
  it('gives a game on its way an empty due label when it has none, and the label when it has one', () => {
    expect(movedArriving({ arriving: null }).arriving).toBe('');
    expect(movedArriving({ arriving: 'December 2' }).arriving).toBe('December 2');
    expect(movedOwned().arriving).toBeUndefined();
  });

  it("drops the art this build doesn't bundle, so its place stays empty", () => {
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
  it('says only "Arriving" on its card when it has no due label, and the date when it has one', () => {
    const { unmount } = renderInRouter(<GameCard game={movedArriving({ arriving: null })} />);
    expect(screen.getByText('Arriving')).toBeInTheDocument();
    unmount();
    renderInRouter(<GameCard game={movedArriving({ arriving: 'December 2' })} />);
    expect(screen.getByText('Arriving December 2')).toBeInTheDocument();
  });

  it('shows no Arriving pill on a card in the collection', () => {
    renderInRouter(<GameCard game={movedOwned()} />);
    expect(screen.queryByText(/Arriving/)).not.toBeInTheDocument();
  });

  it('has a Rules button that searches the web, and no Score button', () => {
    const game = movedOwned();
    renderInRouter(<RulesLink game={game} className="r" />);
    expect(screen.getByRole('link', { name: 'Rules for Sprawl' })).toHaveAttribute('href', rulesURL('Sprawl'));
    expect(SCORE_CALCULATORS.has(game.slug)).toBe(false);
  });

  it('never takes a wishlist id that a score pad is named by', () => {
    for (const item of WISHLIST) expect(SCORE_CALCULATORS.has(item.id)).toBe(false);
  });
});

describe("the hero's span and covers, with a game of unknown length and none of its art", () => {
  const unknownLength: Game = { ...movedOwned(), mins: 0, dur: '' };

  it('leave a game of unknown length out of the span', () => {
    expect(collectionSpan([...SHELF, unknownLength])).toEqual(collectionSpan(SHELF));
    expect(collectionSpan([unknownLength])).toBeNull();
  });

  it('count the game in the hero all the same', () => {
    renderInRouter(<Hero want={false} />, { collection: [...SHELF, unknownLength] });
    const { shortest, longest } = collectionSpan(SHELF)!;
    expect(
      screen.getByText(`${SHELF.length + 1} games, ${shortest} to ${longest}. What fits tonight?`),
    ).toBeInTheDocument();
  });

  it('keep a game with no bundled art off the covers, art from another server included', () => {
    const elsewhere: Game = { ...movedOwned(), img: 'https://cf.geekdo-images.com/sprawl.jpg' };
    expect(ownCovers([unknownLength, elsewhere]).map((c) => c.id)).toEqual([]);
    expect(ownCovers([...SHELF, unknownLength, elsewhere])).toHaveLength(SHELF.length);
  });
});
