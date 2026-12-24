// Names a phone remembers (#626): on 7 Wonders' setup, box lists, a tap fills, typing narrows.
//
//   npm run pr-gif -- scripts/gif-scenarios/remembered-names.ts
//
// Names are saved beforehand. main has no list, so "before" is left out.
import type { Scenario } from '../gif-types.ts';

const NAMES = ['Priya', 'Leo', 'Maya', 'Ben', 'Sam'];

export default {
  name: 'remembered-names',
  path: '/score/7-wonders',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    await page.addInitScript((list) => localStorage.setItem('gameroom:player-names', JSON.stringify(list)), NAMES);
  },
  ready: async (page) => {
    await page.getByLabel('Player 1 name').waitFor();
  },
  play: async (page, gif) => {
    const list = page.getByRole('group', { name: 'Recent players' });
    await page.waitForTimeout(1200);
    await gif.click(page, page.getByLabel('Player 1 name'));
    await list.waitFor();
    await page.waitForTimeout(900);
    await gif.click(page, list.getByRole('button', { name: 'Priya', exact: true }));
    await page.waitForTimeout(900);
    await gif.click(page, page.getByLabel('Player 2 name'));
    await list.waitFor();
    await page.waitForTimeout(900);
    // Typing narrows the list to the names that start with it.
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('M', { delay: 250 });
    await page.waitForTimeout(900);
    await gif.click(page, list.getByRole('button', { name: 'Maya', exact: true }));
    await page.waitForTimeout(900);
    await gif.click(page, page.getByRole('button', { name: 'Start' }));
    await page.getByRole('list', { name: 'Players' }).waitFor();
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
