// How to get to Catan's setup card, from the home page, on a 13-inch desktop.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-setup-desktop.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow, toGame } from '../gif-flow.ts';

export default flow(
  'setup',
  'desktop',
  [
    ...toGame('Catan'),
    {
      tap: [
        (p) => p.getByRole('button', { name: '4', exact: true }),
        (p) => p.getByRole('button', { name: 'Setup', exact: true }),
      ],
    },
  ],
  [(p) => p.getByRole('region', { name: 'Setup for Catan' })],
);
