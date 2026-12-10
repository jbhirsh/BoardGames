// How to get to the wishlist, from the home page, on a phone.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-wishlist-phone.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow } from '../gif-flow.ts';

export default flow(
  'wishlist',
  'phone',
  [{ tap: [(p) => p.getByRole('button', { name: /^(We want|Wishlist)/ })] }],
  [(p) => p.getByRole('heading', { level: 2, name: 'Wishlist' })],
);
