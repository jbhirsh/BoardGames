// Dominion's Kingdom picker (#427): pick cards into the hand, sort both, take one out, deal ten.
//
//   npm run pr-gif -- scripts/gif-scenarios/dominion-kingdom.ts
//
// main has no hand, so "before" only holds the setup card.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'dominion-kingdom',
  path: '/rules/dominion?p=3',
  viewport: { width: 402, height: 874 },
  ready: async (page) => {
    const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
    const tab = page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'Setup', exact: true });
    await toggle.or(tab).waitFor();
    if (await toggle.isVisible()) await toggle.click();
    await tab.click();
    await page.getByRole('region', { name: 'Setup for Dominion' }).waitFor();
  },
  play: async (page, gif) => {
    if (gif.side === 'before') return gif.hold(3000);
    await gif.click(page, page.getByRole('button', { name: 'Experienced' }));
    // The line sits below the fold of a phone: scroll it into the clip, then tap it.
    const choose = page.getByRole('button', { name: /^Choose Kingdom cards/ });
    await choose.scrollIntoViewIfNeeded();
    await gif.click(page, choose);
    const panel = page.getByRole('dialog', { name: 'Kingdom cards' });
    await gif.hold(1200);
    for (const card of [/^Bandit/, /^Cellar/, /^Chapel/])
      await gif.click(page, panel.getByRole('button', { name: card }));
    await gif.hold(1000);
    await gif.click(page, panel.getByRole('button', { name: 'Sort' }));
    await gif.click(page, panel.getByRole('menuitemradio', { name: 'Cost, low to high' }));
    await gif.hold(1200);
    await gif.click(page, panel.getByRole('button', { name: 'Look at Bandit' }));
    await gif.hold(1200);
    await gif.click(page, page.getByRole('button', { name: 'Remove', exact: true }));
    await gif.hold(1000);
    await gif.click(page, panel.getByRole('button', { name: 'Deal 10' }));
    await gif.click(page, panel.getByRole('menuitem', { name: /^Even costs/ }));
    await gif.hold(1500);
  },
} satisfies Scenario;
