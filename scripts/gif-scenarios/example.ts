// An example `npm run pr-gif` scenario: drag the cover carousel, then search.
//
//   npm run pr-gif -- scripts/gif-scenarios/example.ts --side-by-side
//
// Copy it onto a PR branch; pushes record and attach GIFs (pr-gif.yml,
// pr-gif-attach.yml). Delete PR-only copies before merging, or every later PR
// touching them records again.
import type { Scenario } from '../gif-types.ts';
import { present } from '../../shared/must.ts';

export default {
  path: '/',
  // From the carousel's box, the window's width, with room above and below for the pointer.
  clip: async (page) => {
    const box = present(await page.getByRole('list', { name: 'Collection covers' }).boundingBox());
    return { x: 0, y: Math.max(0, box.y - 45), width: present(page.viewportSize()).width, height: box.height + 165 };
  },
  ready: async (page) => {
    await page.getByRole('list', { name: 'Collection covers' }).waitFor();
  },
  play: async (page, gif) => {
    const row = present(await page.getByRole('list', { name: 'Collection covers' }).boundingBox());
    const width = present(page.viewportSize()).width;
    const y = row.y + row.height / 2;
    // Rest under the row, in shot but off the covers, which would hold it.
    const rest = { x: width / 2, y: y + row.height / 2 + 30 };
    await gif.glide(page, rest);
    await gif.hold(1200);
    await gif.drag(page, { x: width * 0.25, y }, { x: width * 0.75, y });
    await gif.glide(page, rest);
    await gif.hold(2500);
    // Into the search box, typed in (the label building up), and Tabbed out of.
    await gif.click(page, page.getByPlaceholder('Search games...'));
    await page.keyboard.type('cat', { delay: 350 });
    await gif.hold(900);
    await page.keyboard.press('Tab');
    await gif.hold(1500);
  },
} satisfies Scenario;
