// Dominion's Kingdom picker, opened by Choose Kingdom cards on the setup card (#427):
// Deal 10 asked for ten spread over the costs, the cards sorted by cost,
// each way of showing the cards, the first card tapped, then Clear choices.
//
//   npm run pr-gif -- scripts/gif-scenarios/dominion-kingdom.ts
//
// On main the Kingdom panel is on the score pad, so the before side only holds the setup card.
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
    // main's setup card has no Choose Kingdom cards button: its side holds the card.
    if (gif.side === 'before') return page.waitForTimeout(3000);
    await gif.click(page, page.getByRole('button', { name: 'Experienced' }));
    // The line sits below the fold of a phone: scroll it into the clip, then tap it.
    const choose = page.getByRole('button', { name: /^Choose Kingdom cards/ });
    await choose.scrollIntoViewIfNeeded();
    await gif.click(page, choose);
    const panel = page.getByRole('dialog', { name: 'Kingdom cards' });
    await page.waitForTimeout(1200);
    await gif.click(page, panel.getByRole('button', { name: 'View' }));
    await gif.click(page, panel.getByRole('menuitemradio', { name: 'Icons', exact: true }));
    await gif.click(page, panel.getByRole('button', { name: 'Deal 10' }));
    await gif.click(page, panel.getByRole('menuitem', { name: /^Even costs/ }));
    await page.waitForTimeout(1200);
    await gif.click(page, panel.getByRole('button', { name: 'Sort' }));
    await gif.click(page, panel.getByRole('menuitemradio', { name: 'Cost, low to high' }));
    await page.waitForTimeout(1200);
    await gif.click(page, panel.getByRole('button', { name: 'View' }));
    await gif.click(page, panel.getByRole('menuitemradio', { name: 'Descriptions', exact: true }));
    await page.waitForTimeout(1500);
    await gif.click(page, panel.getByRole('button', { name: 'View' }));
    await gif.click(page, panel.getByRole('menuitemradio', { name: 'Icons + descriptions' }));
    await page.waitForTimeout(1500);
    await gif.click(page, panel.getByRole('button', { name: /^Cellar/ }));
    await page.waitForTimeout(1000);
    await gif.click(page, panel.getByRole('button', { name: 'Show only chosen cards' }));
    await page.waitForTimeout(1200);
    await gif.click(page, panel.getByRole('button', { name: 'Show only chosen cards' }));
    await gif.click(page, panel.getByRole('button', { name: 'Clear choices' }));
    await page.waitForTimeout(1200);
  },
} satisfies Scenario;
