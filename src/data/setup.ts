/**
 * The setup cards on a game's rules page: a short checklist for the number
 * of players at the table (#424), drafted from the rulebook PDFs by page.
 * Like the score pads (scoreCalculators.ts) they are code by game slug, not
 * database rows: they ship with the app, so they work offline, and a change
 * is a reviewed edit.
 *
 * A line has:
 *   - a stable `id`, which the ticks are kept by (so editing a line's words
 *     never loses a tick, and a line that goes away is dropped from them);
 *   - its `text`, where a number that changes with the player count is a
 *     `{ n }` segment, drawn in blue;
 *   - the rulebook it comes from (`part`: undefined for the game's own, else
 *     the tab's slug) and `page`, which its chip opens;
 *   - the `quote`: the rulebook's own words on that page, which the reader
 *     marks (the way it marks a chat citation's words), so a line is only
 *     ever a tap from its source. A quote is found word for word on the page
 *     (setup.test.ts checks every one against the page text).
 *
 * Editions follow the owner's collection: Love Letter is Z-Man's, with the
 * Chancellor and Spy (21 cards, 13 tokens), Exploding Kittens the original
 * base game, Catan the base game with the 5–6 extension for 5 or 6. Catan's
 * stored books are the 2025 edition while the box is older (the 2015 base
 * game): a line naming something it lacks or calls otherwise says ours.
 */
import { deckSetupCardFor } from './deckSetup';
import { boxGameCards } from './setupGames';
import { moreCards } from './setupMore';
import { monsterCards } from './setupMonsters';
import { partyCards } from './setupParty';
import { line, PICK, range, withPickFirst } from './setupLines';
import type { SetupCard } from './setupTypes';

export type { SetupCard, SetupLine } from './setupTypes';

const EXTENSION = '5-6-player-extension';

const exploding: SetupCard = {
  counts: range(2, 5),
  tags: {},
  lines: (n) => [
    line(
      'kittens-aside',
      'Take out the 4 Exploding Kittens and set them aside.',
      1,
      'To start, remove all the Exploding Kittens (4) from the deck and set them aside.',
    ),
    line(
      'defuse-deal',
      'Take out the 6 Defuse cards and deal 1 to each player.',
      1,
      'Remove all of the Defuse Cards (6) from the deck and deal 1 to each player.',
    ),
    line(
      'deal-hands',
      'Shuffle the deck and deal 7 cards each, so everyone holds 8.',
      1,
      'Shuffle the deck and deal 7 cards face down to each player. Everyone now has a hand of 8 cards total.',
    ),
    line(
      'defuse-back',
      [
        'Put ',
        { n: n === 5 ? '1' : '2' },
        n === 5 ? ' of the extra Defuse card back in the deck.' : ' of the extra Defuse cards back in the deck',
        ...(n <= 3 ? ['; the rest leave the game.'] : n === 4 ? ['.'] : []),
      ],
      1,
      n <= 3
        ? 'Put only 2 of the extra Defuse Cards back into the deck. Remove the remaining Defuse Cards from the game.'
        : 'Insert the extra Defuse Card(s) back into the deck.',
    ),
    line(
      'kittens-back',
      [
        'Put ',
        { n: String(n - 1) },
        ` Exploding ${n - 1 === 1 ? 'Kitten' : 'Kittens'} back in the deck`,
        n < 5 ? '; the rest leave the game.' : '.',
      ],
      1,
      'Insert enough Exploding Kittens back into the deck so that there is 1 fewer than the number of people playing.',
    ),
    line(
      'draw-pile',
      'Shuffle the deck facedown as the Draw Pile, with room for a discard pile.',
      1,
      'Shuffle the deck, and put it face down in the middle of the table.',
    ),
    line('first-player', [PICK, ' to go first.'], 1, 'Pick a player to go first.'),
  ],
};

const pandemic: SetupCard = {
  counts: range(2, 4),
  tags: {},
  levels: true,
  lines: (n, experienced = false) => [
    line(
      'board',
      'Place the board, the 6 research stations and the cubes in 4 color piles. Put 1 station in Atlanta.',
      2,
      'Place the board within easy reach of all players. Put the 6 research stations and disease cubes nearby. Separate the cubes by color into 4 supply piles. Place 1 research station in Atlanta.',
    ),
    line(
      'markers',
      'Outbreaks marker on 0; cure markers vial side up.',
      2,
      'Place the outbreaks marker on the “0” space of the Outbreaks Track. Place the 4 cure markers, “vial” side up',
    ),
    line(
      'infection',
      'Shuffle the Infection cards. Put the infection rate marker on the left-most 2, then flip 3 cards for 3 cubes each, 3 more for 2 cubes each, 3 more for 1 cube each.',
      3,
      'Place the infection rate marker on the left-most “2” space of the Infection Rate Track. Shuffle the Infection cards and flip over 3 of them.',
    ),
    line(
      'roles',
      'Deal each player a Role card and put the pawns in Atlanta.',
      2,
      'Shuffle the Role cards and deal 1 face up in front of each player. Place the matching colored pawns for these roles in Atlanta.',
    ),
    line(
      'hands',
      [
        'Set the Epidemic cards aside, shuffle the rest and deal ',
        { n: String({ 2: 4, 3: 3, 4: 2 }[n]) },
        ' cards to each player.',
      ],
      2,
      'Deal cards to the players to form their initial hands. Give cards according to the number of players',
    ),
    experienced
      ? line(
          'epidemics-experienced',
          'Add 5 Epidemic cards (Standard) or 6 (Heroic). Split the Player Deck into that many equal piles, one Epidemic card shuffled into each, smaller piles at the bottom.',
          3,
          'Set the game’s difficulty level, by using either 4, 5, or 6 Epidemic cards',
        )
      : line(
          'epidemics',
          'Add 4 Epidemic cards (Introductory). Split the Player Deck into 4 equal piles, one Epidemic card shuffled into each, smaller piles at the bottom.',
          3,
          'Use 4 Epidemic cards for your first game.',
        ),
    line(
      'first-player',
      'Look at the City cards in your hands: the player with the highest city population goes first.',
      3,
      'The player with the highest City population goes first.',
    ),
  ],
};

const loveLetter: SetupCard = {
  counts: range(2, 6),
  tags: {},
  lines: (n) => [
    line(
      'reference',
      'Give each player a reference card.',
      3,
      'Give each player a reference card and return any remaining reference cards to the bag.',
    ),
    line(
      'deck',
      'Shuffle the 21 character cards into the deck; put the 13 favor tokens within reach.',
      3,
      'Shuffle the 21 character cards to create the deck. Place the deck facedown on the table within easy reach of all players along with the 13 favor tokens.',
    ),
    line(
      'aside',
      'Set the top card aside facedown.',
      3,
      'Take the top card of the deck and set it aside facedown without looking at it.',
    ),
    ...(n === 2
      ? [
          line(
            'aside-two-players',
            'Two players: set 3 more cards aside faceup.',
            3,
            'If you are playing a two-player game, take three more cards and set those aside faceup.',
          ),
        ]
      : []),
    line('deal', 'Deal 1 card to each player.', 3, 'Deal each player one card from the deck as their starting hand.'),
    line(
      'first-player',
      'The player who most recently hand-wrote a letter goes first.',
      3,
      'The player who most recently hand-wrote a letter takes the first turn.',
    ),
    line(
      'tokens-to-win',
      ['Play until someone has ', { n: String({ 2: 6, 3: 5, 4: 4, 5: 3, 6: 3 }[n]) }, ' favor tokens.'],
      7,
      'The game ends when one player has enough favor tokens to win (based on the number of players—see table below).',
    ),
  ],
};

const bananagrams: SetupCard = {
  counts: range(2, 8),
  tags: {},
  lines: (n) => [
    line(
      'bunch',
      'Put all 144 tiles facedown in the middle: the Bunch.',
      1,
      'Place all 144 tiles facedown in the center of the table. These form the BUNCH.',
    ),
    line(
      'tiles',
      ['Each player takes ', { n: String(n <= 4 ? 21 : n <= 6 ? 15 : 11) }, ' tiles from the Bunch.'],
      1,
      'Each player now takes their ‘STARTING TILES’ from the BUNCH',
    ),
    line(
      'split',
      [PICK, ' to call “Split!”, and everyone turns their tiles up.'],
      1,
      'To start, any player calls out “SPLIT!” Everyone simultaneously turns their tiles faceup',
    ),
  ],
};

/** New players lay out the book's Fixed Setup; experienced ones its Variable Setup. */
const catan: SetupCard = {
  counts: range(3, 6),
  tags: { [EXTENSION]: '5–6' },
  levels: true,
  asks: true,
  lines: (n, experienced = false) => {
    const big = n >= 5;
    const discs = line(
      'extension-discs',
      "Put the base game's number discs back in the box; use the 5–6 extension's instead.",
      1,
      'Return the number discs from CATAN to the box, as you will use the ones from CATAN 5–6 instead.',
      EXTENSION,
    );
    const board = experienced
      ? big
        ? [
            line(
              'sea-frames-experienced',
              'Shuffle the sea frame pieces and put the 4 small ones between the larger ones.',
              4,
              'Insert the smaller pieces between the larger CATAN frame pieces.',
              EXTENSION,
            ),
            discs,
            line(
              'hexes-tokens',
              'Place all 30 terrain hexes face up at random inside the frame.',
              4,
              'Randomly place the terrain hexes face up inside the frame.',
              EXTENSION,
            ),
            line(
              'number-spiral',
              'Stack the number discs face down from A to Zc, place them counterclockwise from any corner, skipping both deserts, then turn them face up.',
              4,
              'place the number discs on the hexes counterclockwise, skipping both deserts.',
              EXTENSION,
            ),
          ]
        : [
            line(
              'variable-board',
              'Shuffle the sea frame pieces and connect them.',
              11,
              'Shuffle and connect the puzzle piece ends of the sea frame pieces to assemble the coast of Catan.',
            ),
            line(
              'variable-hexes',
              'Place the hexes face up at random inside the frame.',
              11,
              'Randomly place the hexes face up inside the frame.',
            ),
            line(
              'variable-spiral',
              'Stack the number discs face down in A-B-C order, place them counterclockwise from any corner, skipping the desert, then turn them face up.',
              11,
              'place the number discs on the hexes counterclockwise, skipping the desert.',
            ),
          ]
      : big
        ? [
            line(
              'sea-frames',
              'Put the 4 small frame pieces between the larger ones, matching the numbers.',
              2,
              'Take the four small frame pieces from CATAN 5–6 and insert them between the larger CATAN frame pieces',
              EXTENSION,
            ),
            discs,
            line(
              'new-map',
              "Lay the hexes and number discs as pictured in the extension's Fixed Setup.",
              2,
              'Place the terrain hexes and number discs inside the frame as shown.',
              EXTENSION,
            ),
          ]
        : [
            line(
              'board',
              'Assemble the sea frame, matching the numbers.',
              4,
              'Match the numbers at the puzzle piece ends of the sea frame pieces to assemble the coast of Catan.',
            ),
            line(
              'beginner-map',
              'Lay the hexes and number discs as pictured in the Fixed Setup.',
              4,
              'Place the terrain hexes and number discs inside the frame as shown.',
            ),
          ];
    const supply = [
      ...(big
        ? [
            line(
              experienced ? 'extension-cards-experienced' : 'extension-cards',
              "Shuffle the extension's 25 resource and 9 development cards into the base game's decks.",
              experienced ? 4 : 2,
              'Shuffle the 25 resource cards and 9 development cards into their respective decks from CATAN.',
              EXTENSION,
            ),
          ]
        : []),
      line(
        experienced ? 'stacks-experienced' : 'stacks',
        'Sort the resource cards into 5 faceup stacks; shuffle the development cards into a facedown stack.',
        experienced ? 11 : 4,
        'Sort the resource cards by type and place them in five faceup stacks in the card trays.',
      ),
      line(
        experienced ? 'special-cards-experienced' : 'special-cards',
        'Put the Longest Route (our Longest Road card) and Largest Army by the board.',
        experienced ? 11 : 4,
        'Place the Longest Route and Largest Army tiles near the game board.',
      ),
    ];
    const robber = line(
      experienced ? 'robber-experienced' : 'robber',
      ['Put the robber on the desert', ...(big && experienced ? [{ n: ' (either desert)' }] : []), '.'],
      experienced ? 11 : 5,
      'Place the robber on the desert hex.',
    );
    const pieces = line(
      experienced ? 'pieces-experienced' : 'pieces',
      'Each player takes a color: 5 settlements, 4 cities, 15 roads and a player aid (our building costs card).',
      experienced ? 12 : 5,
      'takes the roads and buildings (settlements and cities) in that color along with a player aid.',
    );
    const paired = big
      ? [
          line(
            experienced ? 'paired-players-experienced' : 'paired-players',
            'The first player is player 1, the third player to their left player 2 (use the paired player markers, or two coins if the box has none, and move both one seat left after each paired turn).',
            experienced ? 4 : 2,
            experienced
              ? 'The third person to the left of the first player receives the player 2 marker.'
              : 'The third person to the left of the starting player receives the player 2 marker.',
            EXTENSION,
          ),
        ]
      : [];
    if (experienced) {
      return [
        ...board,
        robber,
        ...supply,
        line(
          'starting-player-experienced',
          'Each player rolls the dice: the highest roll is the first player.',
          12,
          'Each player rolls the dice. The player with the highest roll is the first player.',
        ),
        ...paired,
        pieces,
        line(
          'starting-pieces-experienced',
          'Place 1 settlement and 1 road each, clockwise; then a second of each in reverse order.',
          12,
          'Starting with the last player and going in reverse order, each player places 1 settlement',
        ),
        line(
          'starting-resources-experienced',
          'Take 1 resource card for each hex next to your second settlement.',
          12,
          'Each player takes 1 matching resource card from the supply for each hex adjacent to their second settlement.',
        ),
      ];
    }
    return [
      ...board,
      ...supply,
      robber,
      pieces,
      ...(n === 3
        ? [
            line(
              'three-players',
              'Three players: nobody uses the white pieces.',
              5,
              'In a 3-player game, do not use the white pieces.',
            ),
          ]
        : []),
      ...(n === 5
        ? [
            line(
              'inactive-color',
              "Take 1 road of each color and draw in turn: the one left over isn't used. Put its settlements on the board without roads.",
              2,
              'The final road piece is the color that is not used. Place the settlements of that color on the board without roads.',
              EXTENSION,
            ),
          ]
        : []),
      big
        ? line(
            'starting-pieces-new-map',
            "Place each color's starting settlements and roads as pictured, then take the starting resources shown beside the map.",
            2,
            'The starting resources for each color are shown to the right',
            EXTENSION,
          )
        : line(
            'starting-pieces',
            "Place each player's 2 starting settlements and 2 roads as pictured.",
            5,
            'Place 2 starting settlements and roads for each player as shown.',
          ),
      ...(big
        ? []
        : [
            line(
              'starting-resources',
              'Take the resource cards for the hexes next to your second settlement (highlighted in black).',
              5,
              'match the hexes adjacent to their second settlement, highlighted in black.',
            ),
          ]),
      line(
        'starting-player',
        'Each player rolls the dice: the highest roll is the first player.',
        5,
        'Each player rolls the dice. The player with the highest roll is the first player.',
      ),
      ...paired,
    ];
  },
};

/**
 * Cities & Knights, a version of Catan with its own rulebook: the card is
 * kept under `catan.cities-and-knights` and the rules page shows it on that
 * tab, in place of Catan's. 3 or 4 players, the beginners' map. The rulebook
 * is the 2025 one; our box is the 2015 expansion, so a line names our piece
 * where the book shows another (the barbarian tile, Defender cards, flip-charts).
 */
const CK = 'cities-and-knights';
const citiesKnights: SetupCard = {
  counts: range(3, 4),
  tags: {},
  lines: () => [
    line(
      'ck-aside',
      "Put CATAN's development cards, building costs cards and Largest Army card back in the box.",
      3,
      'Return the development cards, sea frame 1-2, and the Largest Army tile to the CATAN box.',
      CK,
    ),
    line(
      'ck-map',
      'Lay out the recommended first-game board, with our barbarian tile (the barbarian track) beside it.',
      4,
      'If this is your first time playing Cities & Knights, we recommend placing the hexes and number discs in the frame as shown.',
      CK,
    ),
    line(
      'ck-stacks',
      'Sort the resource cards into 5 stacks and the commodity cards into 3, face up.',
      4,
      'Sort the resource cards and commodity cards by type and place them in eight faceup stacks',
      CK,
    ),
    line(
      'ck-progress',
      'Shuffle each type of progress card and place the 3 stacks facedown.',
      4,
      'Sort the progress cards by type, then shuffle each stack.',
      CK,
    ),
    line(
      'ck-vp',
      'Put the Defender of Catan cards (our VP tokens) within easy reach.',
      4,
      'Finally, place the VP tokens in a pile within easy reach.',
      CK,
    ),
    line(
      'ck-board-pieces',
      'Put the 3 metropolises, the merchant, the 3 dice and the Longest Road card (Longest Route) by the island.',
      4,
      'Place the 3 metropolises, the merchant piece, the 3 dice',
      CK,
    ),
    line(
      'ck-ship',
      'Put the barbarian ship on the starting space of our barbarian tile, and the robber next to its last space.',
      4,
      'Place the barbarian ship on the starting space of the barbarian track.',
      CK,
    ),
    line(
      'ck-pieces',
      'Each player takes a color: 5 settlements, 4 cities, 15 roads, 6 knights (2 basic, 2 strong, 2 mighty), 3 city walls and a flip-chart.',
      5,
      'Then each player selects a color and takes the roads, buildings, city walls, and knights in that color',
      CK,
    ),
    line(
      'ck-first',
      'Each player rolls the dice: the highest roll starts.',
      5,
      'The player with the highest roll is the first player.',
      CK,
    ),
    line(
      'ck-placement',
      'Place 1 settlement and 1 road each, clockwise; then 1 city and 1 road each, starting with the last player and going counterclockwise.',
      5,
      'Starting with the last player and going in reverse order, each player places 1 city',
      CK,
    ),
    line(
      'ck-resources',
      'Take 1 resource for each terrain your city touches, and put your flip-chart in front of you on its first page.',
      5,
      'Each player takes 1 matching resource card from the supply for each hex adjacent to their city.',
      CK,
    ),
  ],
};

/**
 * A line whose words hold a number that changes with the count is a different
 * line at each count, so its id says which: a tick made at 4 players is not
 * one at 5.
 */
function perCount(card: SetupCard): SetupCard {
  return {
    ...card,
    lines: (n, experienced) =>
      card
        .lines(n, experienced)
        .map((l) => (l.text.some((t) => typeof t !== 'string' && 'n' in t) ? { ...l, id: `${l.id}@${n}` } : l)),
  };
}

/**
 * The games whose rulebook says nothing about who starts but that are played
 * in turns: their card ends with Pick a player to go first.
 */
const NO_STARTER: ReadonlySet<string> = new Set([
  'truth-or-dare-tower',
  'far-out-questions',
  'these-cards-will-get-you-drunk',
  'caroling-charades',
  'suspicion',
  'taco-vs-burrito',
  'dungeon-crawler-carl-unstoppable',
]);

const CARDS: Readonly<Record<string, SetupCard>> = {
  'exploding-kittens': perCount(exploding),
  pandemic: perCount(pandemic),
  'love-letter': perCount(loveLetter),
  bananagrams: perCount(bananagrams),
  catan: perCount(catan),
  'catan.cities-and-knights': citiesKnights,
  ...Object.fromEntries(
    Object.entries({ ...boxGameCards, ...moreCards, ...monsterCards, ...partyCards }).map(([slug, card]) => [
      slug,
      perCount(NO_STARTER.has(slug) ? withPickFirst(card) : card),
    ]),
  ),
};

/** The slugs of the games that have a setup card. */
export const SETUP_GAMES = Object.keys(CARDS);

/** A game inside the Card Deck is `card-deck.<game>`, like Catan's `catan.<version>`; its cards are deckSetup.ts's. */
const DECK_PREFIX = 'card-deck.';

/** A game's setup card, or undefined for a game without one. */
export function setupCardFor(slug: string): SetupCard | undefined {
  const deckGame = slug.startsWith(DECK_PREFIX) ? slug.slice(DECK_PREFIX.length) : undefined;
  return deckGame === undefined ? CARDS[slug] : deckSetupCardFor(deckGame);
}

/**
 * Whether the player count changes the card's steps: a card whose lines are
 * the same at every count (and have no New players / Experienced choice to
 * show) has no count to ask for, so its page shows the steps and no picker.
 */
export function countMatters(card: SetupCard): boolean {
  const at = (n: number) => JSON.stringify(card.lines(n, false));
  const first = at(card.counts[0]!);
  return card.counts.some((n) => at(n) !== first);
}

/** The count to show: the one asked for, where the card covers it, else none. */
export function supportedCount(card: SetupCard, players: number): number | null {
  return card.counts.includes(players) ? players : null;
}
