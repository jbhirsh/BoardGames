// Flows for the scripts/gif-scenarios/flow-* files. Phone and desktop share taps, written once here. Files name
// flow and screen (`flowFor('score', 'phone')`).
import { flow, toGame, type Pick, type Step, SCREENS } from './gif-flow.ts';
import type { Scenario } from './gif-types.ts';

type Def = { steps: Step[]; end: Pick[] };

/** The home page's cards view, which the old page calls the grid view. */
const showCards: Step = {
  tap: [(p) => p.getByRole('button', { name: 'Show as cards' }), (p) => p.getByRole('button', { name: 'Grid view' })],
};

/**
 * A game's Setup: Rule Helper if closed (count-asking cards self-open), then Setup tab. Old page: Setup button, then
 * count.
 */
const openSetup: Step[] = [
  {
    tap: [
      (p) => p.getByRole('button', { name: 'Setup', exact: true }),
      (p) => p.getByRole('button', { name: '4', exact: true }),
      (p) => p.getByRole('button', { name: 'Rule Helper', exact: true }),
    ],
  },
  {
    tap: [
      (p) => p.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'Setup', exact: true }),
      (p) => p.getByRole('button', { name: '4', exact: true }),
      // On the old page the first tap already opened the card.
      (p) => p.getByRole('region', { name: /^Setup for / }),
    ],
  },
];

/** Poetry for Neanderthals' Setup, then Pick a player: who goes first. */
export const toFirstPlayer: Step[] = [
  ...toGame('Poetry for Neanderthals'),
  ...openSetup,
  {
    tap: [
      (p) => p.getByRole('link', { name: /Pick a player/ }),
      (p) => p.getByRole('button', { name: /Pick a player/ }),
    ],
  },
];

/** Who goes first's wheel, waiting to be spun. */
export const firstPlayerEnd: Pick[] = [(p) => p.getByRole('button', { name: 'Spin' })];

/** Searching Catan, then opening its pop-up from "More about". */
export const toCatanPopup: Step[] = [
  { fill: [(p) => p.getByPlaceholder('Search games...')], text: 'Catan' },
  { tap: [(p) => p.getByRole('button', { name: /^More about Catan/ }).first()] },
];

/** The pop-up, open. */
export const popupEnd: Pick[] = [(p) => p.getByRole('dialog')];

const comingSoon: Pick = (p) => p.getByRole('region', { name: 'Coming Soon' });

const FLOWS = {
  // Taboo's team score pad.
  score: {
    steps: [
      ...toGame('Taboo'),
      { tap: [(p) => p.getByRole('link', { name: 'Open the full score page' })] },
      { tap: [(p) => p.getByRole('button', { name: 'Start', exact: true })] },
    ],
    end: [(p) => p.getByRole('button', { name: 'Start the timer' }), (p) => p.getByRole('heading', { name: /Team 1/ })],
  },
  // The table timer, through who goes first.
  timer: {
    steps: [
      ...toGame('Poetry for Neanderthals'),
      ...openSetup,
      {
        tap: [
          (p) => p.getByRole('button', { name: /Pick a player/ }),
          (p) => p.getByRole('link', { name: /Pick a player/ }),
        ],
      },
      { tap: [(p) => p.getByRole('button', { name: 'Spin' })] },
      {
        tap: [
          (p) => p.getByRole('button', { name: 'Start the timer' }),
          (p) => p.getByRole('link', { name: 'Start the timer' }),
        ],
      },
    ],
    end: [(p) => p.getByRole('button', { name: 'Start' })],
  },
  // The Card Deck's games: open it, pick a game, say how many are playing, open its Setup.
  'card-deck': {
    steps: [
      ...toGame('Card Deck'),
      { tap: [(p) => p.getByRole('link', { name: /^Hearts/ })] },
      {
        tap: [
          (p) =>
            p.getByRole('dialog', { name: 'How many are playing?' }).getByRole('button', { name: '4', exact: true }),
        ],
      },
      ...openSetup,
    ],
    end: [(p) => p.getByRole('group', { name: 'Players' }).getByRole('button', { name: '4', exact: true })],
  },
  // Hogwarts Battle's game picker.
  hogwarts: {
    steps: [...toGame('Hogwarts Battle'), ...openSetup, { tap: [(p) => p.getByRole('button', { name: /^Game 2/ })] }],
    end: [(p) => p.getByRole('region', { name: /^Setup for / })],
  },
  // The way to who goes first.
  'first-player': { steps: toFirstPlayer, end: firstPlayerEnd },
  // Paging a Coming Soon card to the game inside it.
  addons: {
    steps: [showCards, { tap: [(p) => comingSoon(p).getByRole('button', { name: /^Next: / })] }],
    end: [(p) => comingSoon(p).getByRole('heading', { level: 3, name: /Dunwich Horror/ })],
  },
  // A game's awards.
  awards: {
    steps: [showCards, { tap: [(p) => p.getByRole('button', { name: /, show which$/ })] }],
    end: [(p) => p.getByRole('group', { name: /: \d+ awards?$/ })],
  },
  // The cards, then a game opening.
  collection: {
    steps: [
      showCards,
      { tap: [(p) => p.getByRole('button', { name: /^More about / }), (p) => p.locator('.game-card p')] },
    ],
    end: [(p) => p.getByRole('dialog'), (p) => p.getByRole('button', { name: /^Less about / })],
  },
  // Catan's setup card.
  setup: {
    steps: [...toGame('Catan'), ...openSetup],
    end: [(p) => p.getByRole('region', { name: 'Setup for Catan' })],
  },
} satisfies Record<string, Def>;

/** The scenario for a flow on a screen. */
export function flowFor(name: keyof typeof FLOWS, screen: keyof typeof SCREENS): Scenario {
  const { steps, end } = FLOWS[name];
  return flow(name, screen, steps, end);
}
