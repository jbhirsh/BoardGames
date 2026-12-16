// A game's How to play card (#426): its rules page, the Rule Helper opens on How to play, a count picked there
// leaves only the lines for it (and carries into the Setup card), then the Ask tab shows the chat.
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
    await page.getByRole('button', { name: 'Rule Helper' }).waitFor();
  },
  play: async (page, gif) => {
    await page.waitForTimeout(1500);
    await gif.click(page, page.getByRole('button', { name: 'Rule Helper' }));
    const card = page.getByLabel('How to play', { exact: true });
    await card.waitFor();
    await page.waitForTimeout(1500);
    const players = card.getByRole('group', { name: 'Players' });
    await gif.click(page, players.getByRole('button', { name: '3', exact: true }));
    await page.waitForTimeout(1200);
    await gif.click(page, players.getByRole('button', { name: '4', exact: true }));
    await page.waitForTimeout(1500);
    const helper = page.getByRole('group', { name: 'Rule Helper' });
    await gif.click(page, helper.getByRole('button', { name: 'Ask AI', exact: true }));
    await page.getByPlaceholder('Ask a rules question...').waitFor();
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
