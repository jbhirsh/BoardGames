// The setup card (#424): Catan's rules page at five players, the Setup button
// opened, the count changed on the card, the Experienced setup chosen, then every line ticked until the
// list closes and the button turns to "Set up", which a tap resets.
//
//   npm run pr-gif -- scripts/gif-scenarios/setup-card.ts
//
// It needs this change's button, so main's recording ("before") fails and PR
// GIFs leaves it out.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'setup-card',
  path: '/rules/catan?p=5',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Setup', exact: true }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(800);
    await gif.click(page, page.getByRole('button', { name: 'Setup', exact: true }));
    const card = page.getByRole('region', { name: 'Setup for Catan' });
    await card.waitFor();
    await page.waitForTimeout(1200);
    // Another count, for the card alone.
    await gif.click(page, page.getByRole('button', { name: 'Players: 5. Change' }));
    await page.waitForTimeout(800);
    await gif.click(page, page.getByRole('group', { name: 'Players' }).getByRole('button', { name: '4', exact: true }));
    await page.waitForTimeout(1200);
    // The other way to set up: the board laid out at random.
    await gif.click(page, card.getByRole('button', { name: 'Experienced' }));
    await page.waitForTimeout(1200);
    // Tick every line: the last one closes the card.
    for (const box of await card.getByRole('checkbox').all()) {
      await gif.click(page, box);
      await page.waitForTimeout(300);
    }
    const done = page.getByRole('button', { name: /^Set up, done/ });
    await done.waitFor();
    await page.waitForTimeout(1500);
    // A tap on it unticks everything and opens the list again.
    await gif.click(page, done);
    await card.waitFor();
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
