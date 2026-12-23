// The team and category games' rules as the pads' tests drive them: what the pads written in code once held
// (#575), now what a stored card says.
import type { Band, CategoryGameRules, TeamGameRules } from '../../data/scoreCalculators';

export type TeamGameId = 'taboo' | 'poetry-for-neanderthals' | 'caroling-charades';

const POETRY_BANDS: readonly Band[] = [
  { from: 0, name: 'This Team Bad' },
  { from: 11, name: 'Team Is So-So At Make Words' },
  { from: 31, name: 'Team Have Much Big Brain' },
  { from: 50, name: 'A Stunning Evolutionary Exemplar' },
];

/**
 * The team games, scored as their rulebooks have them (the PDFs in Blob,
 * #384; page numbers are the PDF's own). Taboo p. 2 and Poetry pp. 1–2 are
 * the publishers'; Caroling Charades is The Game Room's own house sheet.
 * Applying Poetry's ratings to a team game is the pad's own addition: the
 * rulebook gives them for two players only.
 */
export const TEAM_GAMES: Record<TeamGameId, TeamGameRules> = {
  taboo: {
    name: 'Taboo',
    unit: 'points',
    seconds: 60,
    turns: 3,
    turnsLabel: 'Turns each',
    kinds: [
      { id: 'guessed', label: 'Cards guessed', note: '1 point each', points: 1, to: 'self' },
      { id: 'squeaked', label: 'Squeaked or skipped', note: '1 point to the other team each', points: 1, to: 'other' },
    ],
    rules: [
      { text: 'A guessed card is 1 point; squeaked or skipped is 1 to the other team', page: 2 },
      { text: 'Most points wins; a tie is one more turn each', page: 2 },
    ],
  },
  'poetry-for-neanderthals': {
    name: 'Poetry for Neanderthals',
    unit: 'points',
    seconds: 90,
    turns: 3,
    turnsLabel: 'Turns each',
    teamNames: ['Team Glad', 'Team Mad'],
    kinds: [
      { id: 'words', label: '1-point words', note: '1 point each', points: 1, to: 'self' },
      { id: 'phrases', label: '3-point phrases', note: '3 points each', points: 3, to: 'self' },
      { id: 'caught', label: 'NO! or skipped', note: '1 point to the other team each', points: 1, to: 'other' },
    ],
    rules: [
      { text: 'A 1-point word scores 1, a 3-point phrase scores 3', page: 1 },
      { text: 'NO! or skipped: 1 point to the other team', page: 1 },
      { text: 'Most points wins', page: 2 },
      { text: '10 or less: This Team Bad', page: 2 },
      { text: '11 to 30: Team Is So-So At Make Words', page: 2 },
      { text: '31 to 49: Team Have Much Big Brain', page: 2 },
      { text: '50 or more: A Stunning Evolutionary Exemplar', page: 2 },
    ],
    twoPlayer: {
      turnsLabel: 'Turns each as Poet',
      kinds: [
        { id: 'words', label: '1-point words', note: '1 point each', points: 1, to: 'self' },
        { id: 'phrases', label: '3-point phrases', note: '3 points each', points: 3, to: 'self' },
        { id: 'skipped', label: 'Skipped', note: '\u22121 point each', points: 1, to: 'minus' },
      ],
      rules: [
        { text: 'A 1-point word scores 1, a 3-point phrase scores 3', page: 1 },
        { text: 'A skipped card costs 1 point', page: 2 },
        { text: '10 or less: Player Bad', page: 2 },
        { text: '11 to 30: Player Is So-So At Make Words', page: 2 },
        { text: '31 to 49: Player Have Much Big Brain', page: 2 },
        { text: '50 or more: A Stunning Evolutionary Exemplar', page: 2 },
      ],
    },
    bands: POETRY_BANDS,
  },
  'caroling-charades': {
    name: 'Caroling Charades',
    unit: 'cards',
    seconds: 60,
    turns: 3,
    turnsLabel: 'Rounds',
    kinds: [{ id: 'carols', label: 'Carols guessed', note: '1 card each', points: 1, to: 'self' }],
    rules: [
      { text: 'A carol guessed is 1 point', page: 1 },
      { text: 'Most cards wins', page: 1 },
    ],
  },
};

/** The games a category pad scores. */
export type CategoryGameId = 'analyze-me';

/**
 * The category games, scored as their rulebooks have them (the PDFs in
 * Blob, #384; page numbers are the PDF's own). Analyze Me's rulebook covers
 * 3 to 8 players, though the collection lists it for 3 to 10.
 */
export const CATEGORY_GAMES: Record<CategoryGameId, CategoryGameRules> = {
  'analyze-me': {
    name: 'Analyze Me',
    minPlayers: 3,
    maxPlayers: 8,
    categories: ['Play', 'Work', 'Social', 'Private'],
    rules: (players) => [
      { text: 'Win by taking one Question Card from each of the **4** categories', page: 2 },
      { text: 'The Shrink Apprentice guesses which Patient gave which Answer Card', page: 3 },
      {
        text:
          players <= 5
            ? `With **${players}** players, guess every answer right to win the card`
            : `With **${players}** players, guess at least **${players === 6 ? 3 : 4}** right to win the card`,
        page: 4,
      },
    ],
  },
};
