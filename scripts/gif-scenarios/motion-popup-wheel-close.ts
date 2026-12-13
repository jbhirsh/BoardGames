// Motion: a pop-up closing from a trackpad pull, with wheel momentum, as the sheet settles.
//
//   npm run pr-gif -- scripts/gif-scenarios/motion-popup-wheel-close.ts
import { flow } from '../gif-flow.ts';

export default flow(
  'popup-wheel-close',
  'desktop',
  [
    { fill: [(p) => p.getByPlaceholder('Search games...')], text: 'Catan' },
    { tap: [(p) => p.getByRole('button', { name: /^More about Catan/ }).first()] },
  ],
  [(p) => p.getByRole('dialog')],
  async (page) => {
    const dialog = page.getByRole('dialog');
    const box = (await dialog.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 120);
    for (let i = 0; i < 14; i++) {
      await page.mouse.wheel(0, -60 + i * 3);
      await page.waitForTimeout(35);
    }
    await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
  },
);
