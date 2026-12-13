// Motion: the pop-up's page dots glide under the pill and its text slides in from the side the page turned.
//
//   npm run pr-gif -- scripts/gif-scenarios/motion-popup-pager.ts
//
// main's recording ("before") plays the same taps on the old pop-up.
import { flow } from '../gif-flow.ts';

export default flow(
  'popup-pager',
  'desktop',
  [
    { fill: [(p) => p.getByPlaceholder('Search games...')], text: 'Catan' },
    { tap: [(p) => p.getByRole('button', { name: /^More about Catan/ }).first()] },
  ],
  [(p) => p.getByRole('dialog')],
  async (page, gif) => {
    const next = page.getByRole('dialog').getByRole('button', { name: /^Next: / });
    await gif.click(page, next.first());
    await page.waitForTimeout(1500);
    if (await next.first().isVisible()) await gif.click(page, next.first());
    await page.waitForTimeout(1500);
    await gif.click(
      page,
      page
        .getByRole('dialog')
        .getByRole('button', { name: /^Previous: / })
        .first(),
    );
    await page.waitForTimeout(1800);
  },
);
