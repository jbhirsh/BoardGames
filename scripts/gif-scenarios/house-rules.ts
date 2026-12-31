// How to play's rows (#871): House rules opens and closes, then a Don't forget topic.
//
//   npm run pr-gif -- scripts/gif-scenarios/house-rules.ts
//
// Uses e2e stubs. main has no such rows, so "before" is left out.
import { withHogwartsCard } from '../../e2e/cards.ts';
import { answerGames } from '../gif-setup.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'house-rules',
  path: '/rules/hogwarts-battle',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    await answerGames(page, withHogwartsCard());
  },
  ready: async (page) => {
    // The button on a wide screen or on main, the dock's handle on a phone.
    await page.getByRole('button', { name: /Rule Helper/ }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1200);
    const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
    // A phone's dock has no button: its tabs open it.
    if (await toggle.isVisible()) await gif.click(page, toggle);
    const tabs = page.getByRole('group', { name: 'Rule Helper' });
    await gif.click(page, tabs.getByRole('button', { name: 'How to play', exact: true }));
    const houseRules = page.getByRole('button', { name: /^House rules/ });
    await houseRules.waitFor();
    await gif.hold(1200);
    await gif.click(page, houseRules);
    await gif.hold(2500);
    await gif.click(page, houseRules);
    await gif.hold(800);
    await gif.click(page, page.getByRole('button', { name: /^Cards/ }));
    await gif.hold(1800);
    await gif.click(page, page.getByRole('button', { name: /^Villains/ }));
    await gif.hold(2500);
  },
} satisfies Scenario;
