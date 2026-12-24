// Coming Soon follows the collection's view (#428): list rows with an Arriving pill, then
// cards with add-ons.
//
//   npm run pr-gif -- scripts/gif-scenarios/coming-soon-view.ts
//
// Uses e2e stubs. On main it is always cards, and add-ons span the row.
import { clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

const soon = (page: Parameters<NonNullable<Scenario['ready']>>[0]) => page.getByRole('region', { name: 'Coming Soon' });

export default {
  name: 'coming-soon-view',
  path: '/',
  ready: async (page) => {
    await soon(page).waitFor();
    await soon(page).scrollIntoViewIfNeeded();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1500);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Show as cards' }));
    await page.waitForTimeout(1500);
    await clickInShot(page, gif, soon(page).getByRole('button', { name: /^Arkham Horror: Remastered: \+1 expansion/ }));
    await page.waitForTimeout(2000);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Show as rows' }));
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
