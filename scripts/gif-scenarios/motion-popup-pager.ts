// Motion: the pop-up's text slides in from the side the page turned (its dots, in the footer, glide with it).
//
//   npm run pr-gif -- scripts/gif-scenarios/motion-popup-pager.ts
//
// main's recording ("before") plays the same taps on the old pop-up.
import { popupEnd, toCatanPopup } from '../gif-flow-defs.ts';
import { flow } from '../gif-flow.ts';

export default flow('popup-pager', 'desktop', toCatanPopup, popupEnd, async (page, gif) => {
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
});
