// Motion: a pop-up closing from a trackpad pull, with wheel momentum, as the sheet settles.
//
//   npm run pr-gif -- scripts/gif-scenarios/motion-popup-wheel-close.ts
import { popupEnd, toCatanPopup } from '../gif-flow-defs.ts';
import { flow } from '../gif-flow.ts';
import { present } from '../../shared/must.ts';

export default flow('popup-wheel-close', 'desktop', toCatanPopup, popupEnd, async (page, gif) => {
  const dialog = page.getByRole('dialog');
  const box = present(await dialog.boundingBox());
  await page.mouse.move(box.x + box.width / 2, box.y + 120);
  for (let i = 0; i < 14; i++) {
    await page.mouse.wheel(0, -60 + i * 3);
    await gif.hold(35);
  }
  await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined);
  await gif.hold(1500);
});
