/**
 * More setup cards, written the way setupGames.ts's are (a stable `id`, a
 * `{ n }` segment where a number changes with the count, a `quote` found word
 * for word on the cited page): the quick card games, Mysterium and Suspicion,
 * Dominion: Intrigue, Hogwarts Battle's games, Arkham Horror and Dungeon
 * Crawler Carl: Unstoppable. A version of a game is `<slug>.<tab>`, as Catan's
 * Cities & Knights is.
 */
import { line, PICK, range } from './setupLines';
import type { SetupCard } from './setupTypes';

const tacoVsBurrito: SetupCard = {
  counts: range(2, 4),
  tags: {},
  lines: () => [
    line(
      'deal',
      'Choose a Taco or Burrito card holder and deal 5 cards to each player.',
      2,
      'Choose a Taco or Burrito card holder & deal five cards to each player.',
    ),
    line(
      'middle',
      'Put the rest of the cards in the middle of the table.',
      2,
      'Put the remaining cards in the middle of the table.',
    ),
  ],
};

const tacoCatGoatCheesePizza: SetupCard = {
  counts: range(2, 8),
  tags: {},
  lines: () => [
    line(
      'deal',
      'Shuffle the cards and deal them all out evenly, face down.',
      2,
      'Shuffle and then distribute all the cards evenly amongst players, face down.',
    ),
    line(
      'draw-piles',
      'Each player keeps their cards in a face-down draw pile in front of them, without looking at them.',
      2,
      'Players must not look at their cards while placing them in a draw pile in front of them, face down.',
    ),
    line(
      'first-player',
      'The player to the dealer’s left puts the first card face up in the middle, saying “Taco”.',
      2,
      'The person to the dealer’s left puts a card into the center, face-up, saying “Taco”.',
    ),
  ],
};

const throwThrowBurrito: SetupCard = {
  counts: range(2, 6),
  tags: {},
  lines: () => [
    line(
      'deal',
      'Shuffle the deck and deal about 15 cards face down to each player, as a Personal Draw Pile on your right.',
      1,
      'Shuffle the deck of cards and deal out approximately 15 cards face down to each player',
    ),
    line(
      'community',
      'Split the rest into two even-ish piles, face down in the middle: the Community Piles.',
      1,
      'Split the remaining cards into two even(ish) piles and place them face down in the middle of the table',
    ),
    line(
      'burritos',
      'Put the Burritos and the Burrito Bruises in the middle of the table.',
      1,
      'Place the Burritos and the Burrito Bruises in the middle of the table.',
    ),
    line(
      'reach',
      'Everyone should be able to reach at least 1 Burrito and 1 Community Pile.',
      1,
      'Each player should be able to reach at least',
    ),
    line(
      'hands',
      'Each player takes the top 5 cards of their Personal Draw Pile and looks at them.',
      1,
      'Each player should take the top 5 cards from their Personal Draw Piles and look at them.',
    ),
    line('start', [PICK, ' to say “3, 2, 1, Burrito!” to start. There are no turns.'], 1, 'Just pick a player to say'),
  ],
};

const MYSTERIUM_CARDS = {
  easy: [4, 5, 5, 6, 6, 7],
  medium: [5, 6, 6, 7, 8, 8],
  hard: [6, 7, 7, 8, 9, 9],
} as const;

const mysterium: SetupCard = {
  counts: range(2, 7),
  tags: {},
  lines: (n) => {
    const at = n - 2;
    const cards = `${MYSTERIUM_CARDS.easy[at]}, ${MYSTERIUM_CARDS.medium[at]} or ${MYSTERIUM_CARDS.hard[at]}`;
    const tokens = n <= 3 ? '0' : n <= 5 ? '4' : '6';
    return [
      line('clock', 'Set the clock’s hour hand to I (1h).', 6, 'Set the hour hand to I (1h)'),
      line(
        'psychic-kit',
        'Each psychic takes an intuition token, a sleeve and a clairvoyancy level marker set on 0.',
        6,
        '1 clairvoyancy level marker. Place the marker so that it indicates the',
      ),
      line(
        'tokens',
        ['Each psychic takes ', { n: tokens }, ' clairvoyancy tokens of their color.'],
        6,
        'players: 2-3 players 0 4-5 players 4 (numbered from 1 to 4) 6-7 players 6 (numbered from 1 to 6)',
      ),
      line(
        'difficulty',
        ['Choose Easy, Medium or Hard, shuffle the character psychic cards and draw ', { n: cards }, ' face down.'],
        8,
        'Choose the difficulty level for the game.',
      ),
      line(
        'ghost-cards',
        'Take the character ghost cards with the same numbers as the cards drawn and give them to the ghost. Lay the character psychic cards out in the play area.',
        8,
        'Look through the character ghost cards and select those whose numbers match the drawn character psychic cards.',
      ),
      line(
        'ghost-screen',
        'The ghost shuffles them and puts one in each psychic’s column of the game screen. The rest go back in the box unseen.',
        8,
        'The ghost shuffles the received cards and draws as many cards as there are psychics in the game.',
      ),
      line(
        'repeat',
        'Do the same for the location cards, then the object cards.',
        8,
        'Repeat steps 1 , 2 and 3 for the location cards and then the object cards.',
      ),
    ];
  },
};

const SUSPICION_GEMS = { 2: 4, 3: 5, 4: 6, 5: 7, 6: 8 } as const;

const suspicion: SetupCard = {
  counts: range(2, 6),
  tags: {},
  lines: (n) => [
    line(
      'guests',
      'Put one guest mover at random in each of the ten outer rooms of the board.',
      2,
      'Randomly place one guest mover in each of',
    ),
    line(
      'gems',
      [
        'Make three stacks of gem tiles, one for each type, of ',
        { n: String(SUSPICION_GEMS[n as 2 | 3 | 4 | 5 | 6]) },
        ' tiles each. The rest go back in the box.',
      ],
      2,
      `${n} players: ${SUSPICION_GEMS[n as 2 | 3 | 4 | 5 | 6]} gem tiles in each stack`,
    ),
    line(
      'invitations',
      'Shuffle the Invitation cards and deal 1 face down to each player: it is your guest identity, so keep it secret. The rest make a face-down deck.',
      2,
      'Shuffle the Invitation cards and deal',
    ),
    line(
      'actions',
      'Shuffle the Action cards and deal 2 face down to each player, who may look at them. The rest make a face-down deck.',
      2,
      'Shuffle the Action cards and deal',
    ),
    line(
      'pads',
      'Give each player a sheet from the Deduction Pad and a pencil.',
      2,
      'each player a sheet from the Deduction Pad and a pencil',
    ),
  ],
};

const INTRIGUE = 'intrigue';

const dominionIntrigue: SetupCard = {
  counts: range(2, 6),
  tags: {},
  lines: (n) => [
    line(
      'base-cards',
      'Take the Treasure, Victory and Curse cards and the Trash mat from Dominion (or Base Cards): Intrigue has none.',
      2,
      'Players will need the Treasure cards, Victory cards, Curse cards, and Trash mat/card from either Dominion or Base Cards',
      INTRIGUE,
    ),
    line(
      'randomizers',
      'To choose the Kingdom at random, shuffle Intrigue’s Randomizer cards with Dominion’s and any other expansion’s.',
      2,
      'they can shuffle the randomizer cards from this expansion with the ones from Dominion',
      INTRIGUE,
    ),
    line(
      'victory-piles',
      ['Victory piles start with ', { n: n === 2 ? '8' : '12' }, ' cards each, Duke, Harem, Mill and Nobles included.'],
      2,
      'Victory piles start with 8 cards for 2 players, 12 cards for 3-6 players.',
      INTRIGUE,
    ),
  ],
};

const HOGWARTS_COUNTS = range(2, 4);

const hogwartsBattle: SetupCard = {
  counts: HOGWARTS_COUNTS,
  tags: {},
  lines: () => [
    line(
      'health',
      'Each player puts a Health Tracker on the 10 space of their Player Board.',
      2,
      'Place Health Tracker on the 10 space on your Player Board.',
    ),
    line(
      'locations',
      'Stack the 2 oversized Location cards face up, in the order on their upper-right corners.',
      4,
      'Stack the oversized Location cards face up in the order indicated on upper-right corner.',
    ),
    line(
      'dark-arts',
      'Shuffle the Dark Arts cards and stack them face down.',
      4,
      'Shuffle and stack the square Dark Arts cards face down.',
    ),
    line(
      'villains',
      'Shuffle the oversized Villain cards and stack them face down.',
      4,
      'Shuffle and stack the oversized Villain cards face down.',
    ),
    line(
      'active-villain',
      'Game 1 has one active Villain: reveal the top card face up in the space below.',
      4,
      'For Game 1 there will only be one active Villain at a time. Reveal the top card face up in space below.',
    ),
    line(
      'hero',
      'Each player chooses a Hero and puts its Turn Order and Hero cards face up above their Player Board.',
      4,
      'Place an oversized Turn Order and Hero card face up above your Player Board.',
    ),
    line(
      'hero-deck',
      'Shuffle your Hero’s 10-card starting deck, stack it face down and draw 5 cards.',
      4,
      'Shuffle and stack your Hero deck of 10 cards face down, then draw 5 cards.',
    ),
    line(
      'hogwarts',
      'Take out the 4 starting Hero decks, shuffle the HOGWARTS cards face down and reveal the top 6 in the spaces below.',
      5,
      'Shuffle and stack the HOGWARTS cards face down.',
    ),
    line('first-hero', [PICK, ' to go first, with their Hero.'], 5, 'Choose a Hero to go first.'),
  ],
};

/** A game's own tab of the Hogwarts Battle rulebook: `hogwarts-battle.game-<n>`. */
const hogwartsGame = (tab: string, lines: ReturnType<typeof line>[]): SetupCard => ({
  counts: HOGWARTS_COUNTS,
  tags: {},
  lines: () => lines.map((l) => ({ ...l, part: tab })),
});

const hogwartsGame2 = hogwartsGame('game-2', [
  line(
    'locations',
    'The 3 Game 2 Location cards replace the Game 1 Locations, stacked in order.',
    1,
    'These replace the Game 1 Locations. Stack in order.',
  ),
  line(
    'dark-arts',
    'Shuffle the 5 Game 2 Dark Arts cards with the Game 1 ones.',
    1,
    'Shuffle together with the Game 1 Dark Arts cards.',
  ),
  line(
    'villains',
    'Shuffle the 3 Game 2 Villain cards with the Game 1 ones.',
    1,
    'Shuffle together with the Game 1 Villain cards.',
  ),
  line(
    'hogwarts',
    'Shuffle the 14 Game 2 HOGWARTS cards with the Game 1 ones.',
    1,
    'Shuffle together with the Game 1 HOGWARTS cards.',
  ),
]);

const hogwartsGame3 = hogwartsGame('game-3', [
  line(
    'locations',
    'Use only the 3 Game 3 Location cards, stacked in order.',
    1,
    'Use only the Game 3 Locations. Stack in order.',
  ),
  line(
    'dark-arts',
    'Shuffle all the Dark Arts cards together (4 are new).',
    1,
    'Shuffle all Dark Arts cards together.',
  ),
  line(
    'villains',
    'Shuffle all the Villain cards together and reveal 2 in the spaces below.',
    1,
    'Shuffle all Villain cards together. Reveal 2 cards in the spaces below.',
  ),
  line(
    'hogwarts',
    'Shuffle all the HOGWARTS cards together (16 are new) and reveal the top 6.',
    1,
    'Shuffle all HOGWARTS cards together. Reveal the top 6 cards.',
  ),
  line(
    'heroes',
    'Each player’s Upgraded Hero card replaces their Game 1 Hero card, above the player board.',
    1,
    'This replaces your Game 1 Hero card. Place above your player board',
  ),
  line(
    'shields',
    'Put the 2 chipboard shield tokens near the Game Board, for Petrificus Totalus!',
    1,
    'Place near Game Board. Use for Petrificus Totalus!',
  ),
]);

const hogwartsGame4 = hogwartsGame('game-4', [
  line(
    'locations',
    'Use only the 3 Game 4 Location cards, stacked in order.',
    1,
    'Use only the Game 4 Locations. Stack in order.',
  ),
  line(
    'dark-arts',
    'Shuffle all the Dark Arts cards together (8 are new).',
    1,
    'Shuffle all Dark Arts cards together.',
  ),
  line(
    'villains',
    'Shuffle all the Villain cards together and reveal the top 2 in the spaces below the Villain stack.',
    1,
    'Shuffle all Villain cards together. Reveal the top 2 cards in the spaces below',
  ),
  line('hogwarts', 'Shuffle all the HOGWARTS cards together (21 are new).', 1, 'Shuffle all HOGWARTS cards together.'),
  line(
    'hero',
    'Take your Game 3 Hero card and your Hero’s starting deck: nothing you acquired before carries over.',
    1,
    'Take your Game 3 Hero card, along with your Hero’s deck of starting',
  ),
]);

const hogwartsGame5 = hogwartsGame('game-5', [
  line(
    'locations',
    'Use only the 3 Game 5 Location cards, stacked in order.',
    1,
    'Use only the Game 5 Locations. Stack in order.',
  ),
  line('dark-arts', 'Shuffle all the Dark Arts cards together (7 are new).', 1, 'Shuffle all cards together.'),
  line(
    'voldemort',
    'Put the LORD VOLDEMORT card face up on the bottom of the Villain stack.',
    1,
    'Place FACE UP on the bottom of the Villain stack.',
  ),
  line(
    'villains',
    'Shuffle the other Villain cards face down on top of him and reveal the top 3 in the spaces below.',
    1,
    'Shuffle the rest of the Villain cards together. Stack face down on top of LORD VOLDEMORT.',
  ),
  line('hogwarts', 'Shuffle all the HOGWARTS cards together (10 are new).', 1, 'Shuffle all HOGWARTS cards together.'),
]);

const hogwartsGame6 = hogwartsGame('game-6', [
  line(
    'locations',
    'Use only the 3 Game 6 Location cards, stacked in order.',
    1,
    'Use only the Game 6 Locations. Stack in order.',
  ),
  line(
    'dark-arts',
    'Shuffle all the Dark Arts cards together (3 are new).',
    1,
    'Shuffle all Dark Arts cards together.',
  ),
  line(
    'voldemort',
    'The new LORD VOLDEMORT card replaces Game 5’s, face up on the bottom of the Villain stack.',
    1,
    'This replaces the Game 5 LORD VOLDEMORT card.',
  ),
  line(
    'villains',
    'Shuffle the other Villain cards face down on top and reveal the top 3 in the spaces below.',
    1,
    'Shuffle the rest of the Villain cards together. Stack face down.',
  ),
  line(
    'hogwarts',
    'Shuffle all the HOGWARTS cards together and reveal the top 6.',
    1,
    'Shuffle all HOGWARTS cards together. Reveal the top 6 cards.',
  ),
  line(
    'proficiency',
    'The 9 Proficiency cards replace the Turn Order card above your player board.',
    1,
    'This will replace the Turn Order card above your player board.',
  ),
]);

const hogwartsGame7 = hogwartsGame('game-7', [
  line(
    'locations',
    'Use only the 4 Game 7 Location cards, stacked in order.',
    1,
    'Use only the Game 7 Locations. Stack in order.',
  ),
  line(
    'dark-arts',
    'Shuffle all the Dark Arts cards together (4 are new).',
    1,
    'Shuffle all Dark Arts cards together.',
  ),
  line(
    'voldemort',
    'The new LORD VOLDEMORT card replaces the Game 5 and 6 ones, face up on the bottom of the Villain stack.',
    1,
    'Games 5 and 6 LORD VOLDEMORT cards. Place',
  ),
  line(
    'hogwarts',
    'Shuffle all the HOGWARTS cards together and reveal the top 6.',
    1,
    'Shuffle all HOGWARTS cards together. Reveal the top 6 cards.',
  ),
  line(
    'heroes',
    'Each player’s Expert Hero card replaces their Game 3 Hero card, above the player board.',
    1,
    'Place above your player board.',
  ),
  line(
    'horcruxes',
    'Stack the 6 Horcrux cards in order, face up, in the center of the game board.',
    1,
    'Stack in order FACE UP in',
  ),
  line(
    'tokens',
    'Put the 4 Horcrux tokens near the game board.',
    1,
    'Carefully punch out, then recycle the waste. Place near game board.',
  ),
]);

const arkhamHorror: SetupCard = {
  counts: range(1, 8),
  tags: {},
  lines: () => [
    line(
      'board',
      'Put the game board in the middle of the play area, with the terror token on 0 of the terror track.',
      4,
      'Place the game board in the center of the play area.',
    ),
    line(
      'clues',
      'Put 1 clue on each unstable location (marked with a red diamond).',
      4,
      'Place 1 clue on each unstable location; unstable locations are indicated by a red diamond.',
    ),
    line(
      'supplies',
      'Make general supplies from the tokens and dice, near the board.',
      4,
      'Create general supplies out of the game’s tokens and dice and place them near the game board.',
    ),
    line(
      'decks',
      'Gather each type of card into decks near the board.',
      4,
      'Gather each type of card and place them in decks near the game board.',
    ),
    line(
      'monsters',
      'Set the Mask monsters aside and put the other monster tokens in a bowl, bag or cup: the monster supply.',
      4,
      'Gather all of the monster tokens and separate out all of the Mask monsters.',
    ),
    line(
      'gates',
      'Shuffle the gate tokens face down: the gate stack.',
      4,
      'Shuffle the gate tokens facedown to create the gate stack.',
    ),
    line(
      'ancient-one',
      'Pick an Ancient One sheet at random, or agree on one. New players: Azathoth.',
      4,
      'Randomly select an Ancient One sheet and place it next to the game board.',
    ),
    line(
      'ancient-dashboard',
      'Slide it into the Ancient One dashboard, gameplay side up, with the doom cube on 0, and follow its own setup.',
      4,
      'Place the green doom cube on the',
    ),
    line(
      'lead',
      [PICK, ' to take the lead investigator token, at random or the most experienced.'],
      4,
      'Choose one player to take the lead investigator token.',
    ),
    line(
      'investigators',
      'The lead investigator deals each player a random investigator sheet, or players choose.',
      4,
      'The lead investigator deals each player a random investigator sheet.',
    ),
    line(
      'fixed',
      'Each player gains the Fixed Possessions on the back of their sheet, then shuffle every deck with random cards.',
      5,
      'Each player gains the possessions listed under the',
    ),
    line(
      'random',
      'Each player draws their Random Possessions from the decks named on the back of their sheet.',
      5,
      'Each player draws cards from the decks indicated under the Random Possessions header on the back of their investigator sheet',
    ),
    line(
      'stands',
      'Each player puts their investigator stand on the location named under Home.',
      5,
      'Each player finds the investigator stand that matches',
    ),
    line(
      'dashboards',
      'Slide each sheet into its dashboard, set the sanity and stamina cubes, and place one attribute cube in each of the three columns.',
      5,
      'Each player determines their starting attributes by placing one attribute cube',
    ),
    line(
      'mythos',
      'The lead investigator draws a Mythos card and resolves it, redrawing a Rumor or one with no gate in its corner.',
      5,
      'The lead investigator draws the top',
    ),
  ],
};

const dungeonCrawlerCarl: SetupCard = {
  counts: range(1, 2),
  tags: {},
  lines: (n) => [
    line(
      'deck-list',
      'Gather your 11-card starting deck: 6 Strike, 1 New Achievement!, 1 Rest and your crawler’s 3 Starting Character cards.',
      4,
      'Gather the 11 cards that make up your starting deck',
    ),
    line(
      'floor-mat',
      'Find the current floor’s mat marked Arcade/Campaign Mode in the top right and put it on the table.',
      5,
      'Find the floor mat that matches the current floor',
    ),
    line(
      'dungeon-deck',
      'Set the floor’s boss cards (Floors 1 and 2) or quest cards (Floor 3) beside the mat.',
      5,
      'Find either the boss cards (Floors 1–2) or quest cards (Floor 3) for the current',
    ),
    line(
      'threat-deck',
      'Shuffle the floor’s threat cards and the additional threat cards separately, and stack them with the additional ones at the bottom.',
      5,
      'Find the threat cards for the current floor and the additional threat cards.',
    ),
    line(
      'floor-mat-setup',
      'Follow the setup directions on the floor mat, then flip it to the Campaign Mode side.',
      5,
      'Read and follow the floor specific Setup directions on the floor mat from step 1.',
    ),
    line(
      'danger',
      'Put the danger marker on the top space of the danger track.',
      5,
      'Find the danger marker. Place it on the topmost space of the danger track on the',
    ),
    line(
      'difficulty',
      'Choose Normal, Hard or Expert (or Unbeatable): it sets how fast the danger marker moves.',
      5,
      'Choose a difficulty level: NORMAL, HARD, or EXPERT.',
    ),
    line(
      'stairs',
      ['Put ', { n: String(n) }, n === 1 ? ' stairs card' : ' stairs cards', ' next to the floor mat.'],
      5,
      'Place 1 stairs card per player next to the floor mat.',
    ),
    line(
      'achievements',
      'Put the floor’s other mat on the table, Campaign Mode side up, with its Achievements.',
      5,
      'Find the other Floor Mat for the current floor.',
    ),
    line(
      'core-decks',
      'Divide the 100 core cards into 6 decks by level, shuffle each and set them face up in a row, lowest level on the left.',
      5,
      'Divide the 100 unsleeved core cards into 6 decks by level number',
    ),
    line(
      'upgrade-deck',
      'Shuffle the 36 upgrade cards into one face-down deck and reveal the top 6 in a row beside it.',
      5,
      'Shuffle the 36 unsleeved upgrade cards into a single deck.',
    ),
    line(
      'supply',
      'Make a supply of gold and damage tokens, sorted by type and value.',
      5,
      'Create a supply with the gold tokens and damage tokens',
    ),
    line(
      'player-mat',
      'Each crawler takes a player mat; set the health marker on 10 and the mana marker on 2.',
      6,
      'Take a health marker (red) and a mana marker (purple).',
    ),
    line(
      'gold',
      'Take 3 gold tokens worth 1 each and put them on your player mat.',
      6,
      'Take 3 gold tokens worth 1 gold each from the supply.',
    ),
    line(
      'portrait',
      'Put your crawler’s portrait card on your player mat.',
      6,
      'Find the card with the portrait of your chosen crawler.',
    ),
    line(
      'race-class',
      'Put your race and class cards along the top edge of the mat and follow any extra setup on your race.',
      6,
      'Find the cards for your chosen race and class.',
    ),
    line(
      'starting-deck',
      'Shuffle your 11-card deck and put it on the mat, threat side up.',
      6,
      'Gather your initial 11-card deck. Shuffle the deck and place it in the designated',
    ),
    line(
      'hand',
      'Draw 3 cards and hold them core side up.',
      6,
      'Draw 3 cards from your deck. Hold these cards in your hand so that you are viewing the core side',
    ),
    line(
      'battlefield',
      'Put 3 cards from your deck in a row beside it, threat side up, adding more until 3 non-Fast threats are out and 1 is on top of the deck.',
      6,
      'Take 3 cards from your deck. Place these cards in a row next to your deck',
    ),
    line(
      'discs',
      'Put your 6 action point discs aside, and stack your 2 level discs above the level 1 core deck.',
      6,
      'Find the 6 action point discs of your chosen player color.',
    ),
  ],
};

const cranium: SetupCard = {
  counts: range(4, 12),
  tags: {},
  lines: () => [
    line(
      'teams',
      'Divide into two teams of two or more. A large group can make up to four teams, each of at least two.',
      5,
      'Divide into two teams of two or more players.',
    ),
    line(
      'movers',
      'Each team chooses a mover and puts it on the purple START space.',
      5,
      'Each team chooses a mover and places it on the purple space labeled START.',
    ),
    line(
      'boxes',
      'Set out the four card boxes: Creative Cat, Word Worm, Star Performer and Data Head.',
      5,
      'Set out the four card boxes: Creative Cat, Word Worm, Star Performer, and Data Head.',
    ),
    line(
      'tools',
      'Set out the die, the timer and the tub of Cranium Clay.',
      5,
      'Set out the die, timer, and tub of Cranium Clay.',
    ),
    line(
      'notepads',
      'Give each team a notepad and pencil (not included).',
      5,
      'Give each team a notepad and pencil (not included).',
    ),
    line(
      'length',
      'Fold the board for the game length you want: quick (30 minutes), mid-sized (60) or full-sized (90).',
      6,
      'Fold the board to pick the game length you want.',
    ),
    line(
      'first-player',
      'The team whose player has the next birthday goes first.',
      6,
      'The team with the player whose birthday is coming up next goes first.',
    ),
  ],
};

const forTheGirls: SetupCard = {
  counts: range(3, 10),
  tags: {},
  lines: () => [
    line(
      'first-player',
      'Whoever has the most Instagram followers goes first, rolling the die.',
      2,
      'Whoever has most Instagram followers goes first, rolling the die.',
    ),
  ],
};

const cardsAgainstHumanity: SetupCard = {
  counts: range(4, 10),
  tags: {},
  lines: () => [
    line('deal', 'Each player draws ten White Cards.', 1, 'To start the game, each player draws ten White Cards.'),
    line(
      'first-player',
      'The person who most recently pooped is the first Card Czar and plays a Black Card.',
      1,
      'The person who most recently pooped begins as the Card Czar and plays a Black Card.',
    ),
  ],
};

export const moreCards: Readonly<Record<string, SetupCard>> = {
  'taco-vs-burrito': tacoVsBurrito,
  'taco-goat-cheese-pizza': tacoCatGoatCheesePizza,
  'throw-throw-burrito': throwThrowBurrito,
  mysterium,
  suspicion,
  cranium,
  'for-the-girls': forTheGirls,
  'cards-against-humanity': cardsAgainstHumanity,
  'dominion.intrigue': dominionIntrigue,
  'hogwarts-battle': hogwartsBattle,
  'hogwarts-battle.game-2': hogwartsGame2,
  'hogwarts-battle.game-3': hogwartsGame3,
  'hogwarts-battle.game-4': hogwartsGame4,
  'hogwarts-battle.game-5': hogwartsGame5,
  'hogwarts-battle.game-6': hogwartsGame6,
  'hogwarts-battle.game-7': hogwartsGame7,
  'arkham-horror-remastered': arkhamHorror,
  'dungeon-crawler-carl-unstoppable': dungeonCrawlerCarl,
};
