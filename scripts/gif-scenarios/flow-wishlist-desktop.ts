// How to get to the wishlist, from the home page, on a 13-inch desktop.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-wishlist-desktop.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow } from '../gif-flow.ts';

export default flow(
  'wishlist',
  'desktop',
  [{ tap: [(p) => p.getByRole('button', { name: /^(We want|Wishlist)/ })] }],
  [(p) => p.getByRole('heading', { level: 2, name: 'Wishlist' })],
);
