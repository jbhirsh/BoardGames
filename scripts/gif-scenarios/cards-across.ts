// A quote cut by a page break (#594): Fixture Quest's `pp. 5–6` chip opens the reader, marking the whole
// sentence.
//
//   npm run pr-gif -- scripts/gif-scenarios/cards-across.ts
//
// Stand-ins (e2e/cards.ts, page-break.pdf), nothing paid. main lacks the chip, so "before" holds still.
import { GAMES_ACROSS, QUEST } from '../../e2e/cards.ts';
import { answerGames } from '../gif-setup.ts';
import { openRuleHelper } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'cards-across',
  path: `/rules/${QUEST}`,
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: (page) => answerGames(page, GAMES_ACROSS),
  ready: async (page) => {
    const group = await openRuleHelper(page);
    await group.getByRole('button', { name: 'Setup' }).click();
  },
  play: async (page, gif) => {
    if (gif.side === 'before') return page.waitForTimeout(2000);
    await page.waitForTimeout(1200);
    await gif.click(page, page.getByRole('link', { name: /pages 5 to 6/ }));
    await page.getByRole('group', { name: 'Page 6 of 6' }).getByText('and repels barbarian').waitFor();
    await page.waitForTimeout(3000);
  },
} satisfies Scenario;
