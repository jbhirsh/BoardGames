// The Dominion pad's Kingdom picker (#427): Random 10 asked for ten spread
// over the costs, the cards sorted by cost, Long description shown and put
// away, the first card tapped, then Clear choices.
//
//   npm run pr-gif -- scripts/gif-scenarios/dominion-kingdom.ts
//
// On main the pad has five tick boxes, so the before side only holds them.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'dominion-kingdom',
  path: '/score/dominion',
  viewport: { width: 402, height: 874 },
  ready: async (page) => {
    await page.getByRole('heading', { name: 'Kingdom cards' }).waitFor();
  },
  play: async (page, gif) => {
    const panel = page.getByRole('region', { name: 'Kingdom cards' });
    await panel.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await page.waitForTimeout(1200);
    // main's tick boxes have none of the taps below: its side holds the old panel.
    if (gif.side === 'before') return page.waitForTimeout(3000);
    await gif.click(page, panel.getByRole('button', { name: 'Random 10' }));
    await gif.click(page, panel.getByRole('menuitem', { name: /^Even costs/ }));
    await page.waitForTimeout(1200);
    await gif.click(page, panel.getByRole('button', { name: 'Sort' }));
    await gif.click(page, panel.getByRole('menuitemradio', { name: 'Cost, low to high' }));
    await page.waitForTimeout(1200);
    await gif.click(page, panel.getByRole('button', { name: 'Long description' }));
    await page.waitForTimeout(1500);
    await gif.click(page, panel.getByRole('button', { name: 'Short description' }));
    await page.waitForTimeout(1000);
    await gif.click(page, panel.getByRole('button', { name: /^Cellar/ }));
    await page.waitForTimeout(1000);
    await gif.click(page, panel.getByRole('button', { name: 'Clear choices' }));
    await page.waitForTimeout(1200);
  },
} satisfies Scenario;
