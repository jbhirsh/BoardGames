// Pick for us's fortune cards: one turned over, then another deal.
//
//   npm run pr-gif -- scripts/gif-scenarios/pick-fortune-cards.ts
import { pickScenario } from '../gif-pick.ts';

export default pickScenario('pick-fortune-cards', 'Fortune cards', async (page, gif, dialog) => {
  // Long enough for the deal to land and the light to cross the cards.
  await gif.hold(2500);
  await gif.clickInShot(page, dialog.getByRole('button', { name: 'Flip card 2 of 5' }));
  await gif.hold(3500);
  await gif.clickInShot(page, dialog.getByRole('button', { name: 'Deal again' }));
  await gif.hold(2000);
  await gif.clickInShot(page, dialog.getByRole('button', { name: 'Flip card 4 of 5' }));
  await gif.hold(3500);
});
