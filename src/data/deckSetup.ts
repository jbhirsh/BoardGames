/**
 * The setup cards of the games a Card Deck plays (#424's cards, one for each
 * game inside the deck): the deal and the table for the number of players,
 * drafted from each game's own rulebook sheet (`card-deck.<game>`, page 1).
 * They follow setup.ts's rules: a stable `id`, a `{ n }` segment where a
 * number changes with the count, and a `quote` found word for word on the
 * page (setup.test.ts holds every one to it). Every game here uses one standard
 * 52-card deck with the jokers out, as the deck's own sheet says.
 */
import { deckLeaderFixed } from './firstPlayerRules';
import { withPickFirst } from './setupLines';
import type { SetupCard, SetupLine } from './setupTypes';

const line = (id: string, text: SetupLine['text'] | string, quote: string): SetupLine => ({
  id,
  text: typeof text === 'string' ? [text] : text,
  page: 1,
  quote,
});

const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

const euchre: SetupCard = {
  counts: [4],
  tags: {},
  lines: () => [
    line(
      'deck',
      'Use 24 cards: the 9, 10, J, Q, K and A of each suit.',
      'Use 24 cards: the 9, 10, J, Q, K and A of each suit.',
    ),
    line('partners', 'Partners sit opposite each other.', 'Partners sit opposite each other.'),
    line(
      'deal',
      'Deal 5 cards each, turn the next card face up and set the rest aside.',
      'Deal 5 cards each, turn the next card face up and set the rest aside.',
    ),
  ],
};

const spades: SetupCard = {
  counts: [4],
  tags: {},
  lines: () => [
    line('deal', 'Deal all 52 cards, 13 each.', 'Deal all 52 cards, 13 each.'),
    line(
      'bids',
      'Each player bids the number of tricks they expect to take; a partnership’s bids add up to its contract.',
      'Each player bids the number of tricks they expect to take; a partnership’s bids add up to its contract.',
    ),
    line('lead', 'The player left of the dealer leads.', 'The player left of the dealer leads.'),
  ],
};

const hearts: SetupCard = {
  counts: range(3, 5),
  tags: {},
  lines: (n) => [
    ...(n === 4
      ? [line('deal', 'Deal all 52 cards, 13 each.', 'With 4 players, deal all 52 cards, 13 each.')]
      : n === 3
        ? [
            line(
              'deal-3',
              ['Take the 2 of diamonds out of the deck and deal ', { n: '17' }, ' cards each.'],
              'With 3 players, take the 2 of diamonds out of the deck and deal 17 cards each.',
            ),
          ]
        : [
            line(
              'deal-5',
              ['Take out the 2 of diamonds and the 2 of clubs and deal ', { n: '10' }, ' each.'],
              'With 5 players, take out the 2 of diamonds and the 2 of clubs and deal 10 each.',
            ),
          ]),
    line(
      'pass',
      [
        'Before each hand, pass three cards: left, then right, ',
        ...(n === 4 ? [{ n: 'then across, ' }] : []),
        'then no pass, and repeat.',
      ],
      n === 4
        ? 'Before each hand, pass three cards: to the left, then to the right, then across, then no pass, and repeat.'
        : 'there is no across: pass three cards left, then right, then no pass, and repeat.',
    ),
    line(
      'first-lead',
      n === 5
        ? [{ n: 'The 3 of clubs' }, ' leads the first trick.']
        : ['The player holding the ', { n: '2 of clubs' }, ' leads it.'],
      n === 5 ? 'the 3 of clubs leads the first trick.' : 'The player holding the 2 of clubs leads it.',
    ),
  ],
};

const crazyEights: SetupCard = {
  counts: range(2, 7),
  tags: {},
  lines: (n) => [
    line('deal', ['Deal ', { n: n === 2 ? '7' : '5' }, ' cards each.'], 'Deal 5 cards each (7 each with two players).'),
    line(
      'discard',
      'Turn the top card of the stock face up to start the discard pile.',
      'Turn the top card of the stock face up to start the discard pile.',
    ),
  ],
};

const rummy: SetupCard = {
  counts: range(2, 6),
  tags: {},
  lines: (n) => [
    line(
      'deal',
      ['Deal ', { n: n === 2 ? '10' : n <= 4 ? '7' : '6' }, ' cards each.'],
      'Deal 10 cards each with 2 players, 7 each with 3 or 4, and 6 each with 5 or 6.',
    ),
    line(
      'discard',
      'Turn the next card face up to start the discard pile; the rest is the stock.',
      'Turn the next card face up to start the discard pile; the rest is the stock.',
    ),
  ],
};

const president: SetupCard = {
  counts: range(4, 8),
  tags: {},
  lines: () => [
    line('deal', 'Deal out the whole deck.', 'Deal out the whole deck.'),
    line('rank', 'Cards rank 3 (low) up to A, with 2 the highest.', 'Cards rank 3 (low) up to A, with 2 the highest.'),
  ],
};

const spoons: SetupCard = {
  counts: range(3, 8),
  tags: {},
  lines: (n) => [
    line(
      'spoons',
      ['Put ', { n: String(n - 1) }, ' spoons in the middle of the table, one fewer than the number of players.'],
      'Put spoons in the middle of the table, one fewer than the number of players.',
    ),
    line('deal', 'Deal 4 cards each.', 'Deal 4 cards each.'),
  ],
};

const ratscrew: SetupCard = {
  counts: range(2, 6),
  tags: {},
  lines: () => [
    line(
      'deal',
      'Deal out the whole deck face down; nobody looks at their cards.',
      'Deal out the whole deck face down; nobody looks at their cards.',
    ),
  ],
};

const speed: SetupCard = {
  counts: [2],
  tags: {},
  lines: () => [
    line(
      'piles',
      'Each player takes a 20-card draw pile and picks up 5 cards from it as a hand.',
      'Each player takes a 20-card draw pile and picks up 5 cards from it as a hand.',
    ),
    line(
      'spares',
      'Place two face-down piles of 5 cards in the middle as spares, and put the last two cards face down between them.',
      'Place two face-down piles of 5 cards in the middle as spares, and put the last two cards face down between them.',
    ),
  ],
};

const golf: SetupCard = {
  counts: range(2, 6),
  tags: {},
  lines: () => [
    line(
      'deal',
      'Deal 6 cards face down to each player, laid out in two rows of three.',
      'Deal 6 cards face down to each player, laid out in two rows of three.',
    ),
    line('flip', 'Each player turns any two face up.', 'Each player turns any two face up.'),
    line(
      'discard',
      'Turn the next card face up to start the discard pile.',
      'Turn the next card face up to start the discard pile.',
    ),
  ],
};

const goFish: SetupCard = {
  counts: range(2, 6),
  tags: {},
  lines: (n) => [
    line(
      'deal',
      ['Deal ', { n: n >= 4 ? '5' : '7' }, ' cards each.'],
      'Deal 7 cards each (5 each with four or more players).',
    ),
    line('pond', 'The rest is the pond.', 'The rest is the pond.'),
  ],
};

const klondike: SetupCard = {
  counts: [1],
  tags: {},
  lines: () => [
    line(
      'piles',
      'Deal seven piles left to right of 1 to 7 cards, with only the top card of each face up.',
      'Deal seven piles left to right of 1 to 7 cards, with only the top card of each face up.',
    ),
    line('stock', 'The rest is the stock.', 'The rest is the stock.'),
  ],
};

/** A game inside the deck's setup card, by its slug. */
const SHEET_CARDS: Readonly<Record<string, SetupCard>> = {
  euchre,
  spades,
  hearts,
  'crazy-eights': crazyEights,
  rummy,
  president,
  spoons,
  'egyptian-ratscrew': ratscrew,
  speed,
  golf,
  'go-fish': goFish,
  klondike,
};

/** Each game's card, ending with Pick a player to go first where the rulebook sheet names no leader. */
const DECK_CARDS: Readonly<Record<string, SetupCard>> = Object.fromEntries(
  Object.entries(SHEET_CARDS).map(([sub, card]) => [sub, deckLeaderFixed(sub) ? card : withPickFirst(card)]),
);

/** The setup card of a game inside the Card Deck, or undefined. */
export function deckSetupCardFor(sub: string): SetupCard | undefined {
  return Object.hasOwn(DECK_CARDS, sub) ? DECK_CARDS[sub] : undefined;
}

/** The slugs of the Card Deck's games that have a setup card. */
export const DECK_SETUP_GAMES = Object.keys(DECK_CARDS);
