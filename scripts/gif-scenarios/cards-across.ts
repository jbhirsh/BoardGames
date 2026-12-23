// A quote that a page break cuts (#594): Fixture Quest's setup step has one chip, `pp. 5–6`, and a tap on it
// opens the reader where page 5 meets page 6 with the whole sentence marked across both.
//
//   npm run pr-gif -- scripts/gif-scenarios/cards-across.ts
//
// The card and the rulebook are stand-ins (e2e/cards.ts, e2e/fixtures/rules/page-break.pdf), with nothing paid.
// main has no such chip, so its recording ("before") only holds the page.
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
