// Coming Soon follows the collection's view (#428): the list view's rows
// (a phone's lines) with the blue Arriving pill, then the cards, and a card's add-ons opening
// in its own column with the cards beside it unmoved.
//
//   npm run pr-gif -- scripts/gif-scenarios/coming-soon-view.ts
//
// The API's answers are the e2e stubs' (e2e/games.ts). On main, Coming Soon
// is cards whichever view is chosen, and a card's add-ons span the row.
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
