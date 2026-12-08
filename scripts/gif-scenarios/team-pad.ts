// The team pad (#423): Taboo's setup saved, a turn scored with the table
// timer started, and End turn handing it to the next team.
//
//   npm run pr-gif -- scripts/gif-scenarios/team-pad.ts
//
// It needs this change's page, so main's recording ("before") fails and PR
// GIFs leaves it out.
import { clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

export default {
  name: 'team-pad',
  path: '/score/taboo',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  ready: async (page) => {
    await page.getByRole('button', { name: 'Start', exact: true }).waitFor();
  },
  play: async (page, gif) => {
    await clickInShot(page, gif, page.getByRole('button', { name: 'Start', exact: true }));
    await clickInShot(page, gif, page.getByRole('button', { name: 'Start the timer' }));
    for (let i = 0; i < 3; i++) await clickInShot(page, gif, page.getByRole('button', { name: 'More Cards guessed' }));
    await clickInShot(page, gif, page.getByRole('button', { name: 'More Squeaked or skipped' }));
    await clickInShot(page, gif, page.getByRole('button', { name: /^End turn/ }));
    await page.getByRole('heading', { name: 'Team 2', exact: true }).waitFor();
  },
} satisfies Scenario;
