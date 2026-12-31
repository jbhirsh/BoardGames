// A piece's name in a rule opens its picture (#836): Catan's Setup, a piece, then its step ticked.
//
//   npm run pr-gif -- scripts/gif-scenarios/rule-pieces.ts
//
// Plain discs stand in for the pictures. Main has none to tap, so "before" only opens Setup.
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'rule-pieces',
  path: '/rules/catan?p=4',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: async (page) => {
    // The button on a wide screen or on main, the dock's handle on a phone.
    await page.getByRole('button', { name: /Rule Helper/ }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(800);
    const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
    // A phone's dock has no button: its tabs open it.
    if (await toggle.isVisible()) await gif.clickInShot(page, toggle);
    await gif.clickInShot(
      page,
      page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'Setup', exact: true }),
    );
    const card = page.getByRole('region', { name: 'Setup for Catan' });
    const step = card.getByRole('listitem').filter({ hasText: 'Put the robber' });
    await step.waitFor();
    await step.scrollIntoViewIfNeeded();
    await gif.hold(1500);
    if (gif.side === 'before') return;
    await gif.clickInShot(page, step.getByRole('button', { name: 'robber, show its picture' }));
    await gif.hold(1800);
    // Anywhere closes it, and does nothing else.
    await gif.click(page, { x: 200, y: 120 });
    await gif.hold(900);
    await gif.clickInShot(page, step.getByRole('checkbox'));
    await gif.hold(1500);
  },
} satisfies Scenario;
