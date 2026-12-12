/**
 * Setup cards for the party and conversation games, and for One Night Ultimate
 * Werewolf with its Daybreak and Vampire versions, written the way
 * setupMore.ts's are (a stable `id`, a `{ n }` segment where a number changes
 * with the count, a `quote` found word for word on the cited page).
 */
import { line, PICK, range } from './setupLines';
import type { SetupCard } from './setupTypes';

const analyzeMe: SetupCard = {
  counts: range(3, 10),
  tags: {},
  lines: () => [
    line('box', 'Put the box in the middle of the table.', 2, 'Place the game box in the middle of the table.'),
    line(
      'stacks',
      'Make 4 stacks of Question cards, one for each category, and put each stack in a slot of the box.',
      2,
      'Arrange the question cards in 4 stacks, corresponding to each category',
    ),
    line('answers', 'Each player takes 3 Answer cards: A, B and C.', 2, 'Each player receives 3 Answer Cards'),
    line(
      'first-player',
      'The player with the nicest smile is the first Shrink Apprentice.',
      2,
      'The player who has the nicest smile kicks off',
    ),
  ],
};

const taboo: SetupCard = {
  counts: range(4, 10),
  tags: {},
  lines: () => [
    line(
      'teams',
      'Split into two even teams, sitting so you can keep an eye on each other.',
      1,
      'SPLIT INTO TWO EVEN TEAMS',
    ),
    line('first-team', [PICK, ' to decide which team goes first.'], 2, 'decide which team goes first'),
    line(
      'cards',
      'Pick a colour to play, make sure the cards all face the same way, then put them in piles with that colour face down.',
      1,
      'Make sure the cards are all facing the same way',
    ),
  ],
};

const truthOrDareTower: SetupCard = {
  counts: range(2, 8),
  tags: {},
  lines: () => [
    line(
      'tower',
      'Build the tower from all the blocks, in levels of three, each level crosswise to the one below.',
      1,
      'Build the tower from all the blocks in levels of three',
    ),
  ],
};

const carolingCharades: SetupCard = {
  counts: range(2, 8),
  tags: {},
  lines: () => [
    line(
      'teams',
      'Split into two teams. With two players, take turns performing for each other.',
      1,
      'Split into two teams; with two players, take turns performing',
    ),
  ],
};

const farOutQuestions: SetupCard = {
  counts: range(2, 8),
  tags: {},
  lines: () => [line('shuffle', 'Shuffle the deck.', 1, 'it works with a group of friends too. Shuffle the deck.')],
};

const theseCards: SetupCard = {
  counts: range(2, 8),
  tags: {},
  lines: () => [
    line(
      'deck',
      'Shuffle the deck and put it face down in the middle.',
      1,
      'Shuffle the deck and put it face down in the middle.',
    ),
  ],
};

const oneNightWerewolf: SetupCard = {
  counts: range(3, 10),
  tags: {},
  lines: (n) => [
    line(
      'roles',
      ['Choose the roles to play, always with ', { n: String(n + 3) }, ' role cards: 3 more than players.'],
      2,
      'you must always have 3 more cards than players',
    ),
  ],
};

const VAMPIRE = 'vampire';

const oneNightVampire: SetupCard = {
  counts: range(3, 10),
  tags: {},
  lines: () => [
    line(
      'deal',
      'Each player gets one role card, face down, to look at in secret, and one Mark of Clarity, face down beside it.',
      2,
      'Each player receives one car (face down, they look at secretly) and one Mark',
      VAMPIRE,
    ),
    line(
      'vampires',
      'Any number of Vampires can play, but two Vampires works best.',
      2,
      'While you may use any number of Vampires, we',
      VAMPIRE,
    ),
    line(
      'center',
      'Put the three extra role cards face down in the middle of the table.',
      2,
      'Place the three extra cards in the center of the table',
      VAMPIRE,
    ),
    line(
      'marks',
      'Put the Marks boards below the 3 center cards, the Marks above them, and the Marks in the game face down.',
      2,
      'Place the corresponding Marks above these boards,and flip Marks that are in the game face down.',
      VAMPIRE,
    ),
  ],
};

const DAYBREAK = 'daybreak';

const oneNightDaybreak: SetupCard = {
  counts: range(3, 10),
  tags: {},
  lines: () => [
    line(
      'shield',
      'With the Sentinel, put a shield token near the center cards, where the Sentinel can reach it.',
      2,
      'During setup, a shield token should be placed near the center cards',
      DAYBREAK,
    ),
    line(
      'alpha-wolf',
      'With the Alpha Wolf, lay another Werewolf card face down and sideways next to the three center cards.',
      2,
      'face down and perpendicular to the three center cards',
      DAYBREAK,
    ),
  ],
};

const poetryForNeanderthals: SetupCard = {
  counts: range(4, 10),
  tags: {},
  lines: () => [
    line(
      'teams',
      'Form two teams, Team Glad and Team Mad, and give each team a Point Slate. It is okay if one team has an extra player.',
      1,
      'each team their Point Slate (see image below)',
    ),
    line(
      'seats',
      'Sit around the table in alternating team positions.',
      1,
      'Sit around the table in alternating team positions',
    ),
    line(
      'first-player',
      [PICK, ' on Team Glad to be the first Neanderthal Poet. Team Glad goes first.'],
      1,
      'Glad goes first and picks a player to be the',
    ),
    line(
      'side',
      'The Poet chooses which side of the Poetry Cards all players read from, gray or orange, for the whole game.',
      1,
      'The Poet chooses which side of the Poetry Cards all',
    ),
    line(
      'stick',
      'A player from Team Mad who can see the card in the Poet’s hand gets the NO! Stick.',
      1,
      "Poet's hand gets the NO! Stick",
    ),
  ],
};

export const partyCards: Readonly<Record<string, SetupCard>> = {
  'analyze-me': analyzeMe,
  taboo,
  'poetry-for-neanderthals': poetryForNeanderthals,
  'truth-or-dare-tower': truthOrDareTower,
  'caroling-charades': carolingCharades,
  'far-out-questions': farOutQuestions,
  'these-cards-will-get-you-drunk': theseCards,
  'one-night-werewolf': oneNightWerewolf,
  'one-night-werewolf.vampire': oneNightVampire,
  'one-night-werewolf.daybreak': oneNightDaybreak,
};
