// Motion: phone pop-up version dots sit in the footer over a fade; tapping turns the page.
//
//   npm run pr-gif -- scripts/gif-scenarios/motion-popup-dots-phone.ts
//
// On main the dots are on the art, unfound, so "before" only opens the pop-up.
import { popupEnd, toCatanPopup } from '../gif-flow-defs.ts';
import { flow } from '../gif-flow.ts';

export default flow('popup-dots', 'phone', toCatanPopup, popupEnd, async (page, gif) => {
  const dots = page.getByRole('dialog').getByRole('group', { name: 'Versions' }).getByRole('button');
  await gif.click(page, dots.nth(1));
  await page.waitForTimeout(1500);
  await gif.click(page, dots.nth(0));
  await page.waitForTimeout(1800);
});
