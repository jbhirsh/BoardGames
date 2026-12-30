// Pick for us's spotlight: it hops round the games by itself, is stopped, and lands on one.
//
//   npm run pr-gif -- scripts/gif-scenarios/pick-spotlight.ts
import { landed, pickScenario } from '../gif-pick.ts';

export default pickScenario('pick-spotlight', 'Spotlight', async (page, gif, dialog) => {
  await gif.hold(3000);
  await gif.clickInShot(page, dialog.getByRole('button', { name: 'Stop' }));
  await landed(gif, dialog);
});
