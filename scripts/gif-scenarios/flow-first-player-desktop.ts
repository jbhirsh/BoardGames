// How to get to who goes first, from the home page, on a 13-inch desktop.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-first-player-desktop.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow, toGame } from '../gif-flow.ts';

export default flow(
  'first-player',
  'desktop',
  [
    ...toGame('Poetry for Neanderthals'),
    {
      tap: [
        (p) => p.getByRole('button', { name: 'Setup', exact: true }),
        (p) => p.getByRole('button', { name: '4', exact: true }),
      ],
    },
    {
      tap: [
        (p) => p.getByRole('link', { name: /Pick a player/ }),
        (p) => p.getByRole('button', { name: /Pick a player/ }),
      ],
    },
  ],
  [(p) => p.getByRole('button', { name: 'Spin' })],
);
