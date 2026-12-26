// The Dungeon Crawler Carl campaign sheet (#547): record a cleared floor with
// achievements and boss, then save.
//
//   npm run pr-gif -- scripts/gif-scenarios/campaign-sheet.ts
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'campaign-sheet',
  path: '/score/dungeon-crawler-carl-unstoppable',
  viewport: { width: 402, height: 874 },
  ready: async (page) => {
    await page.getByRole('button', { name: /Floor 1\s*Record/ }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1200);
    await gif.click(page, page.getByRole('button', { name: /Floor 1\s*Record/ }));
    const sheet = page.getByRole('dialog');
    await sheet.waitFor();
    await gif.hold(1000);
    await gif.click(page, sheet.getByRole('button', { name: 'Yes' }));
    await gif.click(page, sheet.getByRole('button', { name: 'HI ZEV!, 1 XP' }));
    await gif.click(page, sheet.getByRole('button', { name: 'What Big Muscles You Have!, 2 XP' }));
    await gif.click(page, sheet.getByRole('button', { name: 'Medusadon, 2 XP' }));
    await gif.hold(1000);
    await gif.click(page, sheet.getByRole('button', { name: 'Save floor' }));
    await page.getByText('Floor 2 is next').waitFor();
    await gif.hold(1500);
  },
} satisfies Scenario;
