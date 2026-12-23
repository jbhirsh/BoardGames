// What differs from our box (#663): on Catan's rules page, the Rule Helper's
// "Adjusted for our box" row opens the two-column list, which is closed again.
//
//   npm run pr-gif -- scripts/gif-scenarios/rules-adjusted.ts
//
// main has neither, so its recording ("before") only holds the page.
import { GAMES_ADJUSTED } from '../../e2e/cards.ts';
import { answerGames } from '../gif-setup.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'rules-adjusted',
  path: '/rules/catan?p=4',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: (page) => answerGames(page, GAMES_ADJUSTED),
  ready: async (page) => {
    const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
    const group = page.getByRole('group', { name: 'Rule Helper' });
    await toggle.or(group).waitFor();
    if (await toggle.isVisible()) await toggle.click();
    await group.waitFor();
  },
  play: async (page, gif) => {
    if (gif.side === 'before') return page.waitForTimeout(2000);
    const open = page.getByRole('button', { name: 'Adjusted for our box' });
    const list = page.getByRole('dialog', { name: 'Our older box' });
    await page.waitForTimeout(1000);
    await gif.click(page, open);
    await list.waitFor();
    await page.waitForTimeout(2500);
    await gif.click(page, list.getByRole('button', { name: 'Close' }));
    await list.waitFor({ state: 'hidden' });
  },
} satisfies Scenario;
