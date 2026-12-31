// A round's small wall on Azul's score sheet, tapped to look at it closely, then closed.
//
//   npm run pr-gif -- scripts/gif-scenarios/wall-zoom.ts
import { saveAzul } from '../../e2e/azul.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'wall-zoom',
  path: '/score/azul',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: (page) => saveAzul(page, 4),
  ready: (page) => page.getByRole('rowheader', { name: 'Round 4' }).waitFor(),
  play: async (page, gif) => {
    await gif.hold(1200);
    // Main has no button there: its tap on the small wall opens the rules.
    const zoom = async (name: RegExp) => {
      const target = page.getByRole(gif.side === 'before' ? 'img' : 'button', { name });
      await gif.clickInShot(page, target);
      await gif.hold(2000);
      await gif.clickInShot(page, page.getByRole('dialog').getByRole('button', { name: /^Close/ }));
      await gif.hold(1200);
    };
    await zoom(/after round 4/);
    await zoom(/after round 2/);
  },
} satisfies Scenario;
