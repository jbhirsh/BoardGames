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
 * base game, Catan the base game with the 5–6 extension for 5 or 6.
 */

/** A line's words: plain text, and a number that changes with the count. */
type SetupText = readonly (string | { n: string })[];

export interface SetupLine {
  id: string;
  text: SetupText;
  /** The rulebook tab's slug; undefined for the game's own. */
  part?: string;
  page: number;
  /** The rulebook's own words on `page`, for the reader to mark. */
  quote: string;
}

/** A game's card: the counts it covers and the lines for one of them. */
export interface SetupCard {
  /** Every player count the card has lines for, in order. */
  counts: readonly number[];
  /**
   * What a chip says for a rulebook tab: the tab's short name before the
   * page ("5–6 p.3"). A line of the game's own rulebook says only "p.3".
   */
  tags: Readonly<Record<string, string>>;
  /**
   * The card has a New players / Experienced choice (the rulebook sets the
   * game up two ways): `lines` takes it as its second argument.
   */
  levels?: boolean;
  /**
   * The card opens by itself with the count picker while no count is known:
   * a game that is set up differently by its player count (Catan with its 5–6
   * extension), so the page asks before it shows a setup.
   */
  asks?: boolean;
  lines: (players: number, experienced?: boolean) => SetupLine[];
}

const EXTENSION = '5-6-player-extension';

const line = (id: string, text: SetupText | string, page: number, quote: string, part?: string): SetupLine => ({
  id,
  text: typeof text === 'string' ? [text] : text,
  page,
  quote,
  ...(part === undefined ? {} : { part }),
});

const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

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
    line('first-player', 'Pick the first player.', 1, 'Pick a player to go first.'),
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
      'Someone calls "Split!" and everyone turns their tiles up.',
      1,
      'To start, any player calls out “SPLIT!” Everyone simultaneously turns their tiles faceup',
    ),
  ],
};

const catan: SetupCard = {
  counts: range(3, 6),
  tags: { [EXTENSION]: '5–6' },
  levels: true,
  asks: true,
  lines: (n, experienced = false) => [
    ...(n >= 5
      ? [
          line(
            'sea-frames',
            'Add the 4 small sea frames to the frame.',
            3,
            'Assemble the frame as specified in CATAN and add the 4 small sea frame pieces from CATAN 5-6',
            EXTENSION,
          ),
        ]
      : []),
    ...(experienced
      ? n >= 5
        ? [
            line(
              'hexes-tokens',
              "Shuffle all 30 terrain hexes face down in the frame, turn them up, and take the extension's number tokens (brown letters on the back).",
              4,
              'Shuffle all 30 terrain hexes face down and place them face down inside the frame.',
              EXTENSION,
            ),
            line(
              'number-spiral',
              'Put token A on any corner hex, then go counter-clockwise in a spiral to the centre in letter order, skipping the desert.',
              4,
              'Continue placing the tokens in alphabetical order along a spiral',
              EXTENSION,
            ),
          ]
        : [
            line(
              'variable-board',
              "Lay the board out at random: the variable set-up in the Almanac's Set-Up, Variable.",
              3,
              'It is more fun to play with a variable game board',
            ),
          ]
      : n >= 5
        ? [
            line(
              'new-map',
              "Lay out the Starting Set-up for 5-6 New Players (the picture on the extension's page 5).",
              4,
              'Use the Starting Set-up for 5-6 New Players',
              EXTENSION,
            ),
          ]
        : []),
    ...(n >= 5
      ? [
          line(
            'extension-cards',
            "Add the extension's 25 resource and 9 development cards to the supply.",
            4,
            'Add the 25 resource cards and 9 development cards to the cards for 3-4 players.',
            EXTENSION,
          ),
        ]
      : []),
    line(
      'pieces',
      'Each player takes a color: 5 settlements, 4 cities, 15 roads and a building costs card.',
      3,
      'Select a color and take your 5 settlements, 4 cities, and 15 roads (no more and no less!).',
    ),
    ...(n === 3 && !experienced
      ? [
          line(
            'three-players',
            "Three players on the beginners' map: nobody uses the red start position.",
            3,
            'Note: If you are playing a 3-player game, nobody plays the red position indicated on the starting map.',
          ),
        ]
      : []),
    ...(n === 5
      ? [
          line(
            'inactive-color',
            "First 5-player game: one color stays inactive. Hide 1 road of each color in a hand, each player draws one, and the leftover road's color is it. Leave its settlements, remove its roads.",
            5,
            'Leave that color’s settlements on the board as inactive settlements, but remove the roads.',
            EXTENSION,
          ),
        ]
      : []),
    line(
      'stacks',
      'Sort the resource cards into 5 stacks; shuffle the development cards facedown.',
      12,
      'Sort the resource cards into 5 stacks and place them face up beside the board.',
    ),
    line(
      'special-cards',
      `Put the Longest Road and Largest Army cards and the dice by the board; the robber goes on the desert${n >= 5 && experienced ? ' (either desert)' : ''}.`,
      12,
      'Place the 2 special cards and the dice beside the board. Place the robber in the desert.',
    ),
    line(
      'starting-player',
      'Each player rolls both dice: the highest roll is the starting player.',
      12,
      'Each player rolls both dice. The player who rolls highest is the starting player and begins.',
    ),
    experienced
      ? line(
          'starting-pieces-experienced',
          'Take turns placing your 2 settlements and 2 roads, then take resources from the hexes around your second settlement.',
          12,
          'Each player receives their starting resources immediately after building their second settlement.',
        )
      : n >= 5
        ? line(
            'starting-pieces-new-map',
            'Place the starting roads and settlements as drawn on that map, then take resources from the white-star settlements.',
            4,
            'give each player their starting resources',
            EXTENSION,
          )
        : line(
            'starting-pieces',
            "Place the starting roads and settlements as drawn on the beginners' map, then take resources from the white-star hexes.",
            3,
            'Place your 2 roads and your 2 settlements on the game board.',
          ),
    ...(n >= 5
      ? [
          line(
            'paired-players',
            'Starting player takes the player 1 marker; the third player to their left takes player 2.',
            6,
            'If you are the starting player, place the player 1 marker in front of yourself. Place the player 2 marker in front of the third player to the left of player 1.',
            EXTENSION,
          ),
        ]
      : []),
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
        .map((l) => (l.text.some((t) => typeof t !== 'string') ? { ...l, id: `${l.id}@${n}` } : l)),
  };
}

const CARDS: Readonly<Record<string, SetupCard>> = {
  'exploding-kittens': perCount(exploding),
  pandemic: perCount(pandemic),
  'love-letter': perCount(loveLetter),
  bananagrams: perCount(bananagrams),
  catan: perCount(catan),
};

/** The slugs of the games that have a setup card. */
export const SETUP_GAMES = Object.keys(CARDS);

/** A game's setup card, or undefined for a game without one. */
export function setupCardFor(slug: string): SetupCard | undefined {
  return CARDS[slug];
}

/** The count to show: the one asked for, where the card covers it, else none. */
export function supportedCount(card: SetupCard, players: number): number | null {
  return card.counts.includes(players) ? players : null;
}
