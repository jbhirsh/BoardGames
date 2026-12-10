// How to get to the filters, from the home page, on a phone, then closing them the way a sheet closes: held by its
// top and pulled down.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-filters-phone.ts
//
// main's recording ("before") plays it on the old page where it can.
import { flow } from '../gif-flow.ts';

export default flow(
  'filters',
  'phone',
  [{ tap: [(p) => p.getByRole('button', { name: /^Filters/ }), (p) => p.getByRole('button', { name: /^Keywords/ })] }],
  [(p) => p.getByRole('dialog', { name: 'Filters' }), (p) => p.getByRole('menu')],
  async (page, gif) => {
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    const grab = sheet.locator('[data-sheet-grab]').first();
    if (!(await grab.isVisible())) return;
    const at = (await grab.boundingBox())!;
    await gif.drag(page, { x: at.x + at.width / 2, y: at.y + at.height / 2 }, { x: at.x + at.width / 2, y: 860 }, 900);
    await sheet.waitFor({ state: 'hidden' });
    await page.waitForTimeout(1200);
  },
);
