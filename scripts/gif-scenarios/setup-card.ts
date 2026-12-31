// The setup card (#424): Catan at five players, change count, Experienced setup, tick every line.
//
//   npm run pr-gif -- scripts/gif-scenarios/setup-card.ts
//
// main lacks the Rule Helper, so "before" is left out.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'setup-card',
  path: '/rules/catan?p=5',
  ready: async (page) => {
    // The button on a wide screen or on main, the dock's handle on a phone.
    await page.getByRole('button', { name: /Rule Helper/ }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(800);
    const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
    // A phone's dock has no button: its tabs open it.
    if (await toggle.isVisible()) await gif.click(page, toggle);
    await gif.click(
      page,
      page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'Setup', exact: true }),
    );
    const card = page.getByRole('region', { name: 'Setup for Catan' });
    await card.waitFor();
    await gif.hold(1200);
    // Another count, for the card alone.
    await gif.click(page, page.getByRole('group', { name: 'Players' }).getByRole('button', { name: '4', exact: true }));
    await gif.hold(1200);
    // The other way to set up: the board laid out at random.
    await gif.click(page, card.getByRole('button', { name: 'Experienced' }));
    await gif.hold(1200);
    // Tick every line.
    for (const box of await card.getByRole('checkbox').all()) {
      await box.scrollIntoViewIfNeeded();
      await gif.click(page, box);
      await gif.hold(300);
    }
    await gif.hold(1500);
  },
} satisfies Scenario;
