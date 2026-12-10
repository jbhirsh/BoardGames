// How to get to the filters, from the home page, on a 13-inch desktop.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-filters-desktop.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow } from '../gif-flow.ts';

export default flow(
  'filters',
  'desktop',
  [{ tap: [(p) => p.getByRole('button', { name: /^Filters/ }), (p) => p.getByRole('button', { name: /^Sort/ })] }],
  [(p) => p.getByRole('dialog', { name: 'Filters' }), (p) => p.getByRole('menu'), (p) => p.getByRole('radio')],
);
