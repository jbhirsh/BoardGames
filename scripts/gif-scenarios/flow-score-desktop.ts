// How to get to Taboo's team score pad, from the home page, on a 13-inch desktop.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-score-desktop.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow, toGame } from '../gif-flow.ts';

export default flow(
  'score',
  'desktop',
  [
    ...toGame('Taboo'),
    { tap: [(p) => p.getByRole('link', { name: 'Score', exact: true })] },
    { tap: [(p) => p.getByRole('button', { name: 'Start', exact: true })] },
  ],
  [(p) => p.getByRole('button', { name: 'Start the timer' }), (p) => p.getByRole('heading', { name: /Team 1/ })],
);
