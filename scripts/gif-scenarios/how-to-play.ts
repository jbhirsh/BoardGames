// A game's How to play card (#426): its rules page, the Rule Helper opens, How to play is chosen, a count picked there
// leaves only the lines for it (and carries into the Setup card), then the Ask AI pill opens the chat.
//
//   npm run pr-gif -- scripts/gif-scenarios/how-to-play.ts
//
// The API's answers are the e2e stubs' (e2e/cards.ts). It needs this change's panel, so main's recording
// ("before") fails and PR GIFs leaves it out.
import { HOWTO, QUEST, SETUP, withCards } from '../../e2e/cards.ts';
import { answerGames } from '../gif-setup.ts';
import type { Scenario } from '../gif-types.ts';

const ANSWER = withCards(['setup', SETUP], ['howto', HOWTO]);

export default {
  name: 'how-to-play',
  path: `/rules/${QUEST}`,
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    await answerGames(page, ANSWER);
  },
  ready: async (page) => {
    await page.getByRole('button', { name: /Rule Helper/ }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1500);
    // A card that asks for a count opens by itself, on Setup: How to play is the tab beside it.
    const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
    if (await toggle.isVisible()) await gif.click(page, toggle);
    await gif.click(
      page,
      page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'How to play', exact: true }),
    );
    const card = page.getByLabel('How to play', { exact: true });
    await card.waitFor();
    await page.waitForTimeout(1500);
    const players = card.getByRole('group', { name: 'Players' });
    await gif.click(page, players.getByRole('button', { name: '3', exact: true }));
    await page.waitForTimeout(1200);
    await gif.click(page, players.getByRole('button', { name: '4', exact: true }));
    await page.waitForTimeout(1500);
    await gif.click(page, page.getByRole('button', { name: 'Ask AI', exact: true }));
    await page.getByPlaceholder('Ask AI about the rules').waitFor();
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
