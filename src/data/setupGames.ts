/**
 * The setup cards of the box games drafted after the first five (setup.ts's
 * rules apply: a stable `id`, a `{ n }` segment where a number changes with
 * the count, and a `quote` found word for word on the cited page, which
 * setup.test.ts checks against the page text). setup.ts runs each card
 * through `perCount`, so a line with a `{ n }` segment gets an id for each count.
 *
 * Where the rulebook fixes who starts, it is the card's last line (Codenames:
 * the key card; Risk: whoever placed the first troop). Where it leaves it to
 * the table or a judgement (the most experienced traveler, the most recent
 * visitor to Portugal), the line says so in the rulebook's words.
 */
import { line, PICK, range } from './setupLines';
import type { SetupCard } from './setupTypes';

const EUROPE = 'europe';

const ticketToRide: SetupCard = {
  counts: range(2, 5),
  tags: {},
  lines: () => [
    line(
      'board',
      'Put the board in the middle. Each player takes the 45 train cars of one color and its scoring marker, set on Start.',
      2,
      'Place the board map in the center of the table. Each player takes a set of 45 Colored Train Cars',
    ),
    line(
      'hands',
      'Shuffle the Train Car cards and deal 4 to each player.',
      2,
      'Shuffle the Train Car cards and deal a starting hand of 4 cards to each player',
    ),
    line(
      'face-up',
      'Put the deck beside the board and turn the top 5 cards face up.',
      2,
      'Place the remaining deck of Train Car cards near the board and turn the top five cards from the deck face-up',
    ),
    line(
      'longest-path',
      'Put the Longest Path Bonus card face up next to the board.',
      2,
      'Place the Longest Path Bonus card face up next to the board',
    ),
    line(
      'tickets-deal',
      'Shuffle the Destination Tickets and deal 3 to each player.',
      2,
      'Shuffle the Destination Ticket cards and deal 3 cards to each player.',
    ),
    line(
      'tickets-keep',
      'Everyone keeps at least 2 and puts the rest under the deck, which sits by the board. Keep them secret.',
      2,
      'A player must keep at least two, but may keep all three if he chooses.',
    ),
    line(
      'first-player',
      'The most experienced traveler goes first.',
      2,
      'The player who is the most experienced traveler goes first.',
    ),
  ],
};

const ticketToRideEurope: SetupCard = {
  counts: range(2, 5),
  tags: {},
  lines: () => [
    line(
      'board',
      'Put the board in the middle of the table.',
      2,
      'Place the board in the center of the table.',
      EUROPE,
    ),
    line(
      'pieces',
      'Each player takes the 45 train cars and 3 train stations of one color, and its scoring marker, set on Start.',
      2,
      'a matching set of three Colored Train Stations',
      EUROPE,
    ),
    line(
      'hands',
      'Shuffle the Train cards and deal 4 to each player.',
      2,
      'Shuffle the Train cards and deal a starting hand of four cards to each player',
      EUROPE,
    ),
    line(
      'face-up',
      'Put the deck beside the board and turn the top 5 cards face up in a row.',
      2,
      'then turn the top five cards from the deck face up, and lay them one next to the other',
      EUROPE,
    ),
    line(
      'bonus',
      'Put the European Express Bonus card and the Summary card face up next to the board.',
      2,
      'Place the European Express Bonus and the Summary card, face up, next to the board',
      EUROPE,
    ),
    line(
      'long-routes',
      'Shuffle the 6 long routes (blue background) and deal 1 to each player. The rest go back in the box unseen.',
      2,
      'Shuffle the long routes, and randomly deal one to each player',
      EUROPE,
    ),
    line(
      'short-routes',
      'Shuffle the regular tickets and deal 3 to each player. The rest are a face-down draw pile by the board.',
      2,
      'and place the remainder in a draw pile face down, next to the board',
      EUROPE,
    ),
    line(
      'keep',
      'Everyone keeps at least 2 of their tickets, long or short, and puts the rest back in the box unseen.',
      2,
      'Each player must keep a minimum of two tickets although they may keep more.',
      EUROPE,
    ),
    line(
      'first-player',
      'The player who has visited the most European countries goes first.',
      2,
      'The player who has visited the most European countries in his lifetime begins the',
      EUROPE,
    ),
  ],
};

const azul: SetupCard = {
  counts: range(2, 4),
  tags: {},
  lines: (n) => [
    line(
      'boards',
      'Give each player a board, colored wall side up (every board the same side).',
      2,
      'Give each player a player board (A). Flip your board to the side with the colored wall.',
    ),
    line(
      'markers',
      'Each player puts a scoring marker on 0 of the score track.',
      2,
      'Take 1 scoring marker (B) and place it on space',
    ),
    line(
      'factories',
      ['Put ', { n: String({ 2: 5, 3: 7, 4: 9 }[n]) }, ' Factory displays in a circle in the middle of the table.'],
      2,
      `In a ${n}-player game, place ${{ 2: 5, 3: 7, 4: 9 }[n]} Factory displays.`,
    ),
    line(
      'bag',
      'Put all 100 tiles (20 of each color) in the bag.',
      2,
      'Fill the bag (D) with the 100 tiles (20 of each color)',
    ),
    line(
      'fill',
      'Fill each Factory display with exactly 4 tiles drawn at random from the bag.',
      2,
      'fills each Factory display with exactly 4 tiles randomly drawn from the bag',
    ),
    line(
      'first-player',
      'The player who most recently visited Portugal takes the starting player marker.',
      2,
      'The player who most recently visited Portugal takes the starting player marker',
    ),
    line(
      'spares',
      'Put the unused boards, markers and Factory displays back in the box.',
      2,
      'Return any unused player boards, scoring markers and Factory displays to the box.',
    ),
  ],
};

const codenames: SetupCard = {
  counts: range(4, 8),
  tags: {},
  lines: () => [
    line(
      'teams',
      'Split into two teams of similar size and skill.',
      2,
      'Players split up into two teams of similar size and skill.',
    ),
    line(
      'spymasters',
      [
        PICK,
        ' on each team to be spymaster. Both sit on the same side of the table, with their teammates across from them.',
      ],
      2,
      'Each team chooses one player to be their spymaster. Both spymasters sit on the same side of the table.',
    ),
    line(
      'grid',
      'Choose 25 codename cards at random and lay them in a 5-by-5 grid.',
      2,
      'Randomly choose 25 codenames and place them on the table in a 5-by-5 grid.',
    ),
    line(
      'key',
      'Pick a key card at random and slide it into the stand between the spymasters, where the field operatives cannot see it.',
      2,
      'The spymasters should choose the key card randomly and slide it into the stand between them.',
    ),
    line(
      'agents',
      'Put the red agent cards in front of the red spymaster and the blue ones in front of the blue. Keep the bystanders and the assassin between them.',
      3,
      'The red agent cards go in a stack in front of the red spymaster.',
    ),
    line(
      'double-agent',
      "Flip the double agent to the starting team's color.",
      3,
      "The double agent belongs to whichever team starts. Flip it to that team's color.",
    ),
    line(
      'first-player',
      "The team the key card's lights show starts: it has 9 words to guess, the other 8.",
      3,
      'The four lights around the edge of the key card indicate which team starts.',
    ),
  ],
};

const sevenWonders: SetupCard = {
  counts: range(3, 7),
  tags: {},
  lines: (n) => [
    line(
      'age-decks',
      n === 3
        ? ['Make a deck for each Age, with only the cards marked ', { n: '3+' }, '; the rest go back in the box.']
        : [
            'Make a deck for each Age, with only the cards marked 3+ up to ',
            { n: `${n}+` },
            '; the rest go back in the box.',
          ],
      3,
      'return to the box all cards which are not used based on the number of players.',
    ),
    line(
      'guilds',
      [
        'Age III: take out the 10 Guilds (purple), secretly keep ',
        { n: String(n + 2) },
        ' at random and shuffle them into its deck.',
      ],
      3,
      'Remove the 10 Guilds (purple cards) and randomly (and secretly) keep only the number required based on the number of players.',
    ),
    line(
      'wonders',
      'Shuffle the 7 Wonder cards face down and deal 1 to each player: it gives the board and the side to play.',
      3,
      'Shuffle the 7 Wonder cards, face down, and hand one to each player.',
    ),
    line(
      'side-a',
      'For your first few games use side A of the boards, which is simpler.',
      3,
      'For your first few games, you should use side A of the boards, as they are simpler to use.',
    ),
    line(
      'coins',
      'Each player starts with 3 coins of value 1, put on their board.',
      3,
      'Each player begins the game with 3 value',
    ),
    line(
      'tokens',
      'Put the Conflict tokens in a reserve next to the coins.',
      3,
      'The Conflict tokens form a reserve, next to the coins.',
    ),
  ],
};

const DOMINION_COUNT = { 2: 8, 3: 12, 4: 12 } as const;
const DOMINION_CURSES = { 2: 10, 3: 20, 4: 30 } as const;

const dominion: SetupCard = {
  counts: range(2, 4),
  tags: {},
  levels: true,
  lines: (n, experienced) => {
    const count = n as 2 | 3 | 4;
    return [
      line(
        'starting-decks',
        'Each player takes 3 Estates and 7 Coppers and shuffles them face down as their deck.',
        3,
        'Each player takes 3 Estates and 7 Coppers and shuffles them face down as a starting deck.',
      ),
      line(
        'treasure',
        'Put out all the Silver and Gold, and the Coppers the players are not holding.',
        3,
        'Copper, Silver, Gold: Use every copy you have of these (except Coppers players already have).',
      ),
      line(
        'victory',
        ['Put out ', { n: String(DOMINION_COUNT[count]) }, ' each of Estate, Duchy and Province.'],
        3,
        'Estate, Duchy, Province: Use 8 copies of each for a 2-player game, 12 copies for 3-4 players.',
      ),
      line(
        'curses',
        ['Put out ', { n: String(DOMINION_CURSES[count]) }, ' Curses.'],
        3,
        'Curse: Use 10 with 2 players, 20 with 3 players, all 30 with 4 players.',
      ),
      ...(experienced
        ? [
            line(
              'kingdom',
              'Choose 10 Kingdom cards, or shuffle the Randomizer cards and turn over 10.',
              3,
              'Choose 10 Kingdom cards to use, however you like',
            ),
          ]
        : [
            line(
              'first-game',
              'For a first game use Cellar, Market, Merchant, Militia, Mine, Moat, Remodel, Smithy, Village and Workshop.',
              3,
              'For your very first game of Dominion, use these cards: Cellar, Market, Merchant, Militia, Mine, Moat, Remodel, Smithy, Village, Workshop.',
            ),
          ]),
      line(
        'kingdom-piles',
        'Make a pile of 10 of each chosen Kingdom card, without its Randomizer card.',
        3,
        'get out those piles - 10 copies of each card (do not put the randomizer card in the pile)',
      ),
      line(
        'kingdom-victory',
        ['A Victory Kingdom card such as Gardens gets ', { n: String(DOMINION_COUNT[count]) }, ' copies.'],
        3,
        'When a Victory Kingdom card is used (e.g. Gardens), it gets 8 copies for 2 players, 12 copies for 3-4 players',
      ),
      line('trash', 'Put the Trash mat near the piles.', 3, 'Put the Trash mat near the piles.'),
      line(
        'first-player',
        [PICK, ' to start, at random. After a game that was not a tie, the winner goes last.'],
        4,
        'Randomly choose a starting player.',
      ),
      line('hands', 'Each player draws 5 cards.', 4, 'Each player draws an initial hand of 5 cards.'),
    ];
  },
};

const RISK_ARMIES = { 3: 35, 4: 30, 5: 25 } as const;

/** Two players: the book's "RISK for 2 Players". Three to five: its "Classic RISK" (not Secret Mission). */
const risk: SetupCard = {
  counts: range(2, 5),
  tags: {},
  lines: (n) =>
    n === 2
      ? [
          line(
            'two-sets',
            'You and your opponent each pick an army, and a third color is neutral. Set aside 40 Infantry from each.',
            7,
            'Then either of you selects a third army color to be “neutral.” Once three armies have been selected, set aside 40 Infantry pieces from each.',
          ),
          line(
            'two-piles',
            'Take out the Secret Mission cards and the 2 wild cards, shuffle the rest and deal 3 equal piles of 14 face down: one for you, one for your opponent and one for the neutral army.',
            7,
            'Remove the Secret Mission cards and the two “wild” cards. Then shuffle and deal the remaining cards, facedown, into three equal piles',
          ),
          line(
            'two-claim',
            'Put 1 Infantry on each territory on the cards in your pile; your opponent does the same. Then 1 neutral Infantry goes on each of the 14 neutral territories.',
            7,
            'place one of your Infantry onto each of the 14 territories shown on the cards you received. Your opponent does the same.',
          ),
          line(
            'two-rest',
            'Take turns putting 2 Infantry on 1 or 2 of your territories until your 40 are used. Then take turns putting 1 neutral Infantry on any neutral territory until those are used.',
            7,
            'place two troops onto any one or two of the territories you occupy, until you have run out of your initial 40 Infantry pieces. Then, take turns placing one neutral troop',
          ),
          line(
            'two-wilds',
            'Put the 2 wild cards back in the deck, shuffle and begin to play.',
            7,
            'return the two “wild” cards to the deck, shuffle, and begin to play.',
          ),
        ]
      : [
          line(
            'armies',
            ['Each player picks a color and counts out ', { n: String(RISK_ARMIES[n as 3 | 4 | 5]) }, ' Infantry.'],
            7,
            `${n} Players Each player starts with ${RISK_ARMIES[n as 3 | 4 | 5]} Infantry`,
          ),
          line(
            'roll',
            'Each player rolls one die. The highest roller places 1 Infantry on any territory.',
            7,
            'Each player rolls one die, and the highest roller places one Infantry onto any territory on the gameboard they choose.',
          ),
          line(
            'claim',
            'Going to the left, everyone places 1 Infantry on an unoccupied territory until all 42 are claimed.',
            7,
            'Then, starting to the left, all players take turns placing one Infantry onto any unoccupied territory.',
          ),
          line(
            'reinforce',
            'Then take turns placing 1 more Infantry on a territory you claimed, until everyone is out of Infantry.',
            7,
            'each player takes turns placing one additional Infantry onto any territory he or she already claimed.',
          ),
          line(
            'cards',
            'Shuffle the territory cards without the Secret Mission cards and put them face down beside the board.',
            7,
            'shuffle the deck of territory cards (don’t forget to remove the Secret Mission cards) and place them, facedown, by the side of the board.',
          ),
          line(
            'first-player',
            'Whoever placed the first troop takes the first turn.',
            7,
            'Whoever placed the first troop takes the first turn.',
          ),
        ],
};

const uno: SetupCard = {
  counts: range(2, 10),
  tags: {},
  lines: () => [
    line(
      'dealer',
      'Each player draws a card. The highest number deals; a card with a symbol counts as zero.',
      1,
      'Each player draws a card; the player that draws the highest number deals (count any card with a symbol as zero).',
    ),
    line('deal', 'Shuffle and deal 7 cards to each player.', 1, 'The dealer shuffles and deals each player 7 cards.'),
    line(
      'draw-pile',
      'Put the rest of the deck face down as the draw pile.',
      1,
      'Place the remainder of the deck facedown to form a DRAW pile.',
    ),
    line(
      'discard',
      'Turn the top card over to start the discard pile.',
      1,
      'The top card of the DRAW pile is turned over to begin a DISCARD pile.',
    ),
    line(
      'first-player',
      'The player to the left of the dealer starts.',
      1,
      'The person to the left of the dealer starts play.',
    ),
  ],
};

/** The cards by slug; a game's version tab is `<slug>.<tab>`, as Catan's Cities & Knights is. */
export const boxGameCards: Readonly<Record<string, SetupCard>> = {
  'ticket-to-ride': ticketToRide,
  'ticket-to-ride.europe': ticketToRideEurope,
  azul,
  codenames,
  '7-wonders': sevenWonders,
  dominion,
  risk,
  uno,
};
