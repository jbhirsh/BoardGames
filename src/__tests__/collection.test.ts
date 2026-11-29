import { describe, expect, it } from 'vitest';
import { collectionGame } from '../data/collection';
import { ANSWERED } from './helpers/collection';

describe('collectionGame', () => {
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
