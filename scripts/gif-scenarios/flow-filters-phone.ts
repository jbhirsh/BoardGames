// How to reach the filters from home on a phone, then pull the sheet closed.
//
//   npm run pr-gif -- scripts/gif-scenarios/flow-filters-phone.ts
//
// "before" uses the old page where it can.
import { flow } from '../gif-flow.ts';
import { present } from '../../shared/must.ts';

export default flow(
  'filters',
  'phone',
  [{ tap: [(p) => p.getByRole('button', { name: /^Filters/ }), (p) => p.getByRole('button', { name: /^Keywords/ })] }],
  [(p) => p.getByRole('dialog', { name: 'Filters' }), (p) => p.getByRole('menu')],
  async (page, gif) => {
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    const grab = sheet.locator('[data-sheet-grab]').first();
    if (!(await grab.isVisible())) return;
    const at = present(await grab.boundingBox());
    // A sheet closes on a finger's pull alone, never a mouse drag.
    await gif.swipe(page, { x: at.x + at.width / 2, y: at.y + at.height / 2 }, { x: at.x + at.width / 2, y: 860 }, 900);
    await sheet.waitFor({ state: 'hidden' });
    await gif.hold(1200);
  },
);
