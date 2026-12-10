// How to get to the table timer, through who goes first, from the home page, on a 13-inch desktop.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-timer-desktop.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow, toGame } from '../gif-flow.ts';

export default flow(
  'timer',
  'desktop',
  [
    ...toGame('Poetry for Neanderthals'),
    {
      tap: [
        (p) => p.getByRole('button', { name: '4', exact: true }),
        (p) => p.getByRole('button', { name: 'Setup', exact: true }),
      ],
    },
    { tap: [(p) => p.getByRole('link', { name: /Pick a player/ })] },
    { tap: [(p) => p.getByRole('button', { name: 'Spin' })] },
    { tap: [(p) => p.getByRole('link', { name: 'Start the timer' })] },
  ],
  [(p) => p.getByRole('button', { name: 'Start' })],
);
