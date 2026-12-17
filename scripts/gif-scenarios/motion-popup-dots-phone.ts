// Motion: on a phone the pop-up's version dots sit in its footer over a fade, and tapping one turns the page.
//
//   npm run pr-gif -- scripts/gif-scenarios/motion-popup-dots-phone.ts
//
// main's recording ("before") plays the same taps with the dots on the art, where they are not found, so it only
// opens the pop-up.
import { popupEnd, toCatanPopup } from '../gif-flow-defs.ts';
import { flow } from '../gif-flow.ts';

export default flow('popup-dots', 'phone', toCatanPopup, popupEnd, async (page, gif) => {
  const dots = page.getByRole('dialog').getByRole('group', { name: 'Versions' }).getByRole('button');
  await gif.click(page, dots.nth(1));
  await page.waitForTimeout(1500);
  await gif.click(page, dots.nth(0));
  await page.waitForTimeout(1800);
});
