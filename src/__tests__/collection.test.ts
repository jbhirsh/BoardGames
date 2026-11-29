import { describe, expect, it } from 'vitest';
import seed from '../../data/seed.json';
import { collectionGame, type AnsweredGame } from '../data/collection';
import { ALL_GAMES } from '../data/games';

// The seed's group and kind are plain strings to TypeScript; the API holds
// them to the app's lists (api/_db/collectionRules.ts).
const ANSWERED = seed.collection as AnsweredGame[];

describe('collectionGame', () => {
  // games.ts goes once the page reads the query (#376's second PR), and this with it.
  it("gives back src/data/games.ts from the seed's answer, game for game", () => {
    expect(ANSWERED.map(collectionGame)).toEqual(ALL_GAMES);
  });

  it("leaves off a keyword this build doesn't know, and names a further rulebook's tab by its slug without a label", () => {
    const [first] = ANSWERED;
    const game = collectionGame({
      ...first,
      keywords: ['social', 'future-keyword'],
      rulebooks: [...first.rulebooks, { key: `${first.id}.extra`, sub: null, slug: 'extra', label: null }],
    });
    expect(game.kw).toEqual(['social']);
    expect(game.moreRules).toEqual([{ slug: 'extra', label: 'extra', pdf: `/rules/${first.id}.extra.pdf` }]);
  });
});
