// The Rule Helper's Campaign tab, kept in the play log. Log an attempt wins Game 2:
// its window lights up in the castle, and Game 3 is next.
//
//   npm run pr-gif -- scripts/gif-scenarios/hogwarts-campaign.ts
//
// Owner-signed-in, stubbed; the log keeps what's saved. main lacks the tab,
// so "before" is left out.
import { asReturningOwner, loggedPlay } from '../gif-plays.ts';
import type { Scenario } from '../gif-types.ts';

/** Attempts so far, newest first: Game 1 won, then Game 2 lost. */
const startingLog = () => [
  {
    ...loggedPlay(0, 'hogwarts-battle', 7, ['Dana', 'Priya'], []),
    chapter: 'game-2',
    houseRules: ['Stack duplicates'],
  },
  {
    ...loggedPlay(1, 'hogwarts-battle', 14, ['Dana', 'Priya'], ['Dana', 'Priya']),
    chapter: 'game-1',
    houseRules: ['Stack duplicates'],
  },
];

export default {
  name: 'hogwarts-campaign',
  path: '/rules/hogwarts-battle',
  viewport: { width: 402, height: 874 },
  setup: async (page) => {
    let plays = startingLog();
    await asReturningOwner(page, {
      Plays: () => ({ plays }),
      CampaignStart: () => ({ campaignStart: null }),
      LogPlay: (v) => {
        const play = v.play as (typeof plays)[number];
        plays = [{ ...play, createdAt: 200 }, ...plays];
        return { logPlay: { id: play.id } };
      },
    });
  },
  ready: async (page) => {
    // The button on a wide screen or on main, the dock's handle on a phone.
    await page.getByRole('button', { name: /Rule Helper/ }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1200);
    const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
    // A phone's dock has no button: its tabs open it.
    if (await toggle.isVisible()) await gif.clickInShot(page, toggle);
    const tabs = page.getByRole('group', { name: 'Rule Helper' });
    await gif.clickInShot(page, tabs.getByRole('button', { name: 'Campaign' }));
    await page.getByRole('button', { name: 'Log Game 2' }).waitFor();
    await gif.hold(2000);
    await gif.clickInShot(page, page.getByRole('button', { name: 'Log Game 2' }));
    const sheet = page.getByRole('dialog', { name: 'Log Game 2' });
    await sheet.waitFor();
    await gif.hold(1800);
    await gif.clickInShot(page, sheet.getByText('Won', { exact: true }));
    await gif.hold(600);
    // Epic mode is the sheet's last row. Unless the sheet is scrolled to its end, the Save button covers it.
    await gif.scroll(page, 1500);
    await gif.clickInShot(page, sheet.getByRole('checkbox', { name: 'Epic mode' }));
    await gif.hold(600);
    await gif.clickInShot(page, sheet.getByRole('button', { name: 'Save Game 2, won' }));
    await page.getByText('Game 2 won.', { exact: true }).waitFor();
    await gif.hold(3000);
    await gif.clickInShot(page, page.getByRole('button', { name: /^Game 3/ }));
    await gif.hold(2500);
  },
} satisfies Scenario;
