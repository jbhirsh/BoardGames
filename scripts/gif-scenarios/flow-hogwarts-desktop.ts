// How to get to Hogwarts Battle's game picker, from the home page, on a 13-inch desktop.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-hogwarts-desktop.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow, toGame } from '../gif-flow.ts';

export default flow(
  'hogwarts',
  'desktop',
  [
    ...toGame('Hogwarts Battle'),
    {
      tap: [
        (p) => p.getByRole('button', { name: 'Setup', exact: true }),
        (p) => p.getByRole('button', { name: '4', exact: true }),
      ],
    },
    { tap: [(p) => p.getByRole('button', { name: /^Game 2/ })] },
  ],
  [(p) => p.getByRole('region', { name: /^Setup for / })],
);
