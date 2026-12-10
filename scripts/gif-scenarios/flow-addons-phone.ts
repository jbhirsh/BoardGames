// How to page a Coming Soon card to the game inside it, from the home page, on a phone.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-addons-phone.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow } from '../gif-flow.ts';

export default flow(
  'addons',
  'phone',
  [
    {
      tap: [
        (p) => p.getByRole('button', { name: 'Show as cards' }),
        (p) => p.getByRole('button', { name: 'Grid view' }),
      ],
    },
    { tap: [(p) => p.getByRole('region', { name: 'Coming Soon' }).getByRole('button', { name: /^Next: / })] },
  ],
  [(p) => p.getByRole('region', { name: 'Coming Soon' }).getByRole('heading', { level: 3, name: /Dunwich Horror/ })],
);
