// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { collectionGame } from '../data/collection';
import { rulebooks } from '../utils/rulebooks';
import { ANSWERED } from './helpers/collection';

describe('collectionGame', () => {
  it("leaves off a keyword this build doesn't know, and names a further rulebook's tab by its slug without a label", () => {
    const [first] = ANSWERED;
    const game = collectionGame({
      ...first,
      keywords: ['social', 'future-keyword'],
      rulebooks: [
        ...first.rulebooks,
        {
          key: `${first.id}.extra`,
          sub: null,
          slug: 'extra',
          label: null,
          url: `/rules/${first.id}.extra.pdf`,
          size: 9,
          hash: 'h',
        },
        { key: `${first.id}.gone`, sub: null, slug: 'gone', label: 'Gone' },
      ],
    });
    expect(game.kw).toEqual(['social']);
    // A further rulebook with no file (not indexed yet, or from an older saved answer) has no tab.
    expect(game.moreRules).toEqual([{ slug: 'extra', label: 'extra', pdf: `/rules/${first.id}.extra.pdf`, bytes: 9 }]);
  });

  it("takes the owner's researched weight, for a game and for a game inside one, and none from an answer without it", () => {
    const [first] = ANSWERED;
    const sub = {
      slug: 'president',
      kind: 'card-game' as const,
      description: null,
      name: 'President',
      players: '3–7',
      minPlayers: 3,
      maxPlayers: 7,
      dur: '20 min',
      minutes: 20,
      short: 's',
      video: 'v',
      bggId: null,
      keywords: [],
      detail: [],
    };
    expect(collectionGame({ ...first, rpgId: 118267 }).rpg).toBe(118267);
    expect('rpg' in collectionGame({ ...first, rpgId: null })).toBe(false);
    expect('rpg' in collectionGame(first)).toBe(false);
    const game = collectionGame({ ...first, weight: 1.1, subgames: [{ ...sub, weight: 1.2 }, sub] });
    expect(game.weight).toBe(1.1);
    expect(game.subgames?.map((s) => s.weight)).toEqual([1.2, undefined]);
    expect(collectionGame({ ...first, weight: null }).weight).toBeUndefined();

    const art = { url: 'https://store/art/x--sub-0123456789ab.webp', hash: '0123456789ab', edge: '#336699' };
    const [own, edgeless, none] = collectionGame({
      ...first,
      subgames: [
        { ...sub, art },
        { ...sub, art: { ...art, edge: null } },
        { ...sub, art: null },
      ],
    }).subgames!;
    expect(own).toMatchObject({ img: art.url, imgEdge: '#336699' });
    expect(edgeless.img).toBe(art.url);
    expect(edgeless.imgEdge).toBeUndefined();
    expect(none.img).toBeUndefined();
  });

  it('gives a game inside one its own keywords, known ones only, and none when it has none', () => {
    const [first] = ANSWERED;
    const sub = {
      slug: 'hearts',
      kind: 'card-game' as const,
      description: null,
      name: 'Hearts',
      players: '3–5',
      minPlayers: 3,
      maxPlayers: 5,
      dur: '30 min',
      minutes: 30,
      short: 's',
      video: 'v',
      bggId: null,
      keywords: [],
      detail: [],
    };
    const game = collectionGame({
      ...first,
      subgames: [
        { ...sub, keywords: ['card-game', 'nonsense', 'classic'] },
        { ...sub, slug: 'rummy', keywords: ['nonsense'] },
        { ...sub, slug: 'golf' },
      ],
    });
    expect(game.subgames?.map((s) => s.kw)).toEqual([['card-game', 'classic'], undefined, undefined]);
  });
});

describe("a rulebook's differences from the owner's box", () => {
  const changes = [{ says: 'Player aid', use: 'Building costs card' }];
  const [first] = ANSWERED;
  const book = (slug: string | null, sub: string | null) => ({
    key: [first.id, sub, slug].filter(Boolean).join('.'),
    sub,
    slug,
    label: null,
    url: `/rules/${slug ?? sub ?? first.id}.pdf`,
    changes,
  });

  it("reaches every tab of the game's rulebooks, and only those that have any", () => {
    const inside = { ...ANSWERED.find((g) => g.subgames.length > 0)!.subgames[0], slug: 'inside' };
    const game = collectionGame({
      ...first,
      subgames: [inside],
      rulebooks: [book(null, null), book('extra', null), book(null, 'inside'), book('more', 'inside')],
    });
    expect(rulebooks(game).map((r) => r.changes)).toEqual([changes, changes, changes, changes]);
    const without = collectionGame({
      ...first,
      subgames: [inside],
      rulebooks: [book(null, null), book('extra', null), book(null, 'inside'), book('more', 'inside')].map((r) => ({
        ...r,
        changes: null,
      })),
    });
    expect(rulebooks(without)).toHaveLength(4);
    for (const r of rulebooks(without)) expect(r).not.toHaveProperty('changes');
  });
});
