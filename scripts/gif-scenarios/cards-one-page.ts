// A setup step citing page 5 twice (#915): its one chip opens the reader and marks both passages.
//
//   npm run pr-gif -- scripts/gif-scenarios/cards-one-page.ts
//
// Stand-ins (e2e/cards.ts, catan.pdf), nothing paid. main shows a chip for each source.
import { GAMES_TWICE, QUEST } from '../../e2e/cards.ts';
import { answerGames } from '../gif-setup.ts';
import { openRuleHelper } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'cards-one-page',
  path: `/rules/${QUEST}`,
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: (page) => answerGames(page, GAMES_TWICE),
  ready: async (page) => {
    const group = await openRuleHelper(page);
    await group.getByRole('button', { name: 'Setup' }).click();
  },
  play: async (page, gif) => {
    await gif.hold(1500);
    // main has two chips of this name: its first marks only its own sentence.
    await gif.click(page, page.getByRole('link', { name: /p\.5/ }).first());
    await page
      .getByRole('group', { name: /^Page 5 of/ })
      .getByText('Each of your settlements')
      .waitFor();
    await gif.hold(3000);
  },
} satisfies Scenario;
