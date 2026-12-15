// Motion: the first-player wheel's spin and its new ease to a stop.
//
//   npm run pr-gif -- scripts/gif-scenarios/motion-first-player-wheel.ts
import { firstPlayerEnd, toFirstPlayer } from '../gif-flow-defs.ts';
import { flow } from '../gif-flow.ts';

export default flow('first-player-wheel', 'phone', toFirstPlayer, firstPlayerEnd, async (page, gif) => {
  await gif.click(page, page.getByRole('button', { name: 'Spin' }));
  await page.waitForTimeout(7000);
});
