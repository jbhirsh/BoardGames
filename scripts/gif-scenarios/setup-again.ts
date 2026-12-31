// A finished setup card (#779): one tap on "Set up again" unticks every step and unfolds the list.
//
//   npm run pr-gif -- scripts/gif-scenarios/setup-again.ts
//
// The steps are ticked before recording.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'setup-again',
  path: '/rules/catan?p=5',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: async (page) => {
    const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
    // A phone's dock has no button: its tabs open it.
    await page
      .getByRole('button', { name: /Rule Helper/ })
      .first()
      .waitFor();
    if (await toggle.isVisible()) await toggle.click();
    await page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'Setup', exact: true }).click();
    const card = page.getByRole('region', { name: 'Setup for Catan' });
    // `all` doesn't wait, so the steps have to be drawn first.
    await card.getByRole('checkbox').first().waitFor();
    for (const box of await card.getByRole('checkbox').all()) await box.click();
    await card.getByRole('button', { name: 'Set up again' }).scrollIntoViewIfNeeded();
  },
  play: async (page, gif) => {
    await gif.hold(1500);
    await gif.click(page, page.getByRole('button', { name: 'Set up again' }));
    await gif.hold(2500);
  },
} satisfies Scenario;
