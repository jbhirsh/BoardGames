// A How to play line citing four sentences on one page, opened on a desktop.
// Its chips stack, so the line keeps its width (before, they took the line).
//
//   npm run pr-gif -- scripts/gif-scenarios/helper-chips.ts
//
// Uses e2e stubs, nothing paid.
import { HOWTO_SIX, QUEST, withCards } from '../../e2e/cards.ts';
import { present } from '../../shared/must.ts';
import { answerGames } from '../gif-setup.ts';
import { openRuleHelper } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

const line = present(HOWTO_SIX.lines[0]);
const HOWTO = {
  lines: [
    {
      ...line,
      text: "If the game goes on, the marker's holder refills each display with 4 tiles from the bag. Refill an empty bag from the lid. If both run out, start anyway.",
      sources: line.sources.slice(0, 4).map((s) => ({ ...s, page: 5 })),
    },
  ],
};

export default {
  name: 'helper-chips',
  path: `/rules/${QUEST}`,
  viewport: { width: 1470, height: 956 },
  colorScheme: 'dark',
  setup: (page) => answerGames(page, withCards(['howto', HOWTO])),
  ready: async (page) => {
    const tabs = await openRuleHelper(page);
    await tabs.getByRole('button', { name: 'How to play', exact: true }).click();
    await page.getByRole('button', { name: '+2' }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1500);
    await gif.click(page, page.getByRole('button', { name: '+2' }));
    await gif.hold(2500);
    await gif.click(page, page.getByRole('button', { name: 'Fewer', exact: true }));
    await gif.hold(1500);
  },
} satisfies Scenario;
