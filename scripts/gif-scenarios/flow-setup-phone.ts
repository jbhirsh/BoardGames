// How to get to Catan's setup card, from the home page, on a phone.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-setup-phone.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow, toGame } from '../gif-flow.ts';

export default flow(
  'setup',
  'phone',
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
