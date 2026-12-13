// How to get to the Card Deck's games, from the home page, on a desktop: open it, pick a game, say how many are playing, open its Setup.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-card-deck-desktop.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow, toGame } from '../gif-flow.ts';

export default flow(
  'card-deck',
  'desktop',
  [
    ...toGame('Card Deck'),
    { tap: [(p) => p.getByRole('link', { name: /^Hearts/ })] },
    {
      tap: [
        (p) => p.getByRole('dialog', { name: 'How many are playing?' }).getByRole('button', { name: '4', exact: true }),
      ],
    },
    { tap: [(p) => p.getByRole('button', { name: 'Setup' })] },
  ],
  [(p) => p.getByRole('group', { name: 'Players' }).getByRole('button', { name: '4', exact: true })],
);
