// How to get to collection: the cards, then a game opening, from the home page, on a 13-inch desktop.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-collection-desktop.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow } from '../gif-flow.ts';

export default flow(
  'collection',
  'desktop',
  [
    {
      tap: [
        (p) => p.getByRole('button', { name: 'Show as cards' }),
        (p) => p.getByRole('button', { name: 'Grid view' }),
      ],
    },
    { tap: [(p) => p.getByRole('button', { name: /^More about / }), (p) => p.locator('.game-card p')] },
  ],
  [(p) => p.getByRole('dialog'), (p) => p.getByRole('button', { name: /^Less about / })],
);
