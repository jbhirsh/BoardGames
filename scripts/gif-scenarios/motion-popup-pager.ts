// Motion: the pop-up's text slides in from the side the page turned (its dots, in the footer, glide with it).
//
//   npm run pr-gif -- scripts/gif-scenarios/motion-popup-pager.ts
//
// main's recording ("before") plays the same taps on the old pop-up.
import { popupEnd, toCatanPopup } from '../gif-flow-defs.ts';
import { flow } from '../gif-flow.ts';

export default flow('popup-pager', 'desktop', toCatanPopup, popupEnd, async (page, gif) => {
  // the pop-up turns by the dots in its footer
  const dots = page.getByRole('dialog').getByRole('group', { name: 'Versions' }).getByRole('button');
  await gif.click(page, dots.nth(1));
  await gif.hold(1500);
  if ((await dots.count()) > 2) await gif.click(page, dots.nth(2));
  await gif.hold(1500);
  await gif.click(page, dots.first());
  await gif.hold(1800);
});
