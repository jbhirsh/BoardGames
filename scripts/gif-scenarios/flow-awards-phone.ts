// How to get to a game's awards, from the home page, on a phone.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-awards-phone.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow } from '../gif-flow.ts';

export default flow(
  'awards',
  'phone',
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
