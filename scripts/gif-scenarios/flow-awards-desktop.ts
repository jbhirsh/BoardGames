// How to get to a game's awards, from the home page, on a desktop.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-awards-desktop.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow } from '../gif-flow.ts';

export default flow(
  'awards',
  'desktop',
  [
    {
      tap: [
        (p) => p.getByRole('button', { name: 'Show as cards' }),
        (p) => p.getByRole('button', { name: 'Grid view' }),
      ],
    },
    { tap: [(p) => p.getByRole('button', { name: /, show which$/ })] },
  ],
  [(p) => p.getByRole('group', { name: /: \d+ awards?$/ })],
);
