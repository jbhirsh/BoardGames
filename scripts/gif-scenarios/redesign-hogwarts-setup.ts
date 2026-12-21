// A game on a series of rulebooks (#481): Hogwarts Battle's play page, its setup asking which game is being played,
// the rulebook following the pick, and the Pick a player link inside a setup step.
//
//   npm run pr-gif -- scripts/gif-scenarios/redesign-hogwarts-setup.ts
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'redesign-hogwarts-setup',
  path: '/rules/hogwarts-battle?p=4',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page
      .getByRole('button', { name: 'Rule Helper', exact: true })
      .or(page.getByRole('group', { name: 'Rule Helper' }))
      .waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1200);
    const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
    if (await toggle.isVisible()) await gif.click(page, toggle);
    await gif.click(
      page,
      page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'Setup', exact: true }),
    );
    const card = page.getByRole('region', { name: /^Setup for/ });
    await card.waitFor();
    await page.waitForTimeout(1500);
    // Another game of the series: the setup and the rulebook change with it.
    const picks = card.getByRole('button', { name: /^Game \d/ });
    await gif.click(page, picks.nth(1));
    await page.waitForTimeout(1800);
    // A step that lets the table choose is a link to the first-player picker.
    const pick = card.getByRole('button', { name: /Pick a player/ }).first();
    if (await pick.count()) {
      await gif.click(page, pick);
      await page.waitForTimeout(2200);
    }
  },
} satisfies Scenario;
