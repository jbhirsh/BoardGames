// A finger resting on a poll's vote tick shows who voted, and lifting it casts no vote (#777).
//
//   npm run pr-gif -- scripts/gif-scenarios/poll-voters.ts
//
// Stubbed. The touch is sent as pointer events, as the recorder's mouse would only hover.
import { GAMES_ANSWER } from '../../e2e/games.ts';
import { asOwner } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';
import { must } from '../../shared/must.ts';

const SLUGS = GAMES_ANSWER.games.collection.slice(0, 3).map((g) => g.id);
const ID = '0123456789abcdef';
const FINGER = { pointerType: 'touch', bubbles: true };

export default {
  name: 'poll-voters',
  path: `/poll/${ID}`,
  viewport: { width: 402, height: 874 },
  setup: async (page) => {
    await asOwner(page, {
      Poll: () => ({
        poll: {
          id: ID,
          title: 'Game night',
          games: SLUGS,
          addedGames: [],
          closesAt: Date.UTC(2030, 0, 8, 12),
          ballots: [
            { name: 'Sam', picks: [must(SLUGS[0])] },
            { name: 'Dana', picks: [must(SLUGS[0])] },
          ],
          mine: null,
        },
      }),
    });
  },
  ready: async (page) => {
    await page.getByRole('heading', { level: 2, name: 'Game night' }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(1200);
    const tick = page.getByRole('button', { name: /^Vote for .*\(2 votes\)/ });
    await tick.dispatchEvent('pointerdown', FINGER);
    await gif.hold(2400);
    await tick.dispatchEvent('pointerup', FINGER);
    await tick.dispatchEvent('pointerout', FINGER);
    await gif.hold(1200);
  },
} satisfies Scenario;
