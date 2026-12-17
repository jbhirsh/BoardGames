// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { COLLECTION } from './helpers/collection';
import { collectionWithBgg, indexBgg, toWishlistItem, type ListedGame } from '../utils/bggInfo';
import { awardLine, honoursSummary, splitHonours } from '../utils/honours';

// Made-up BoardGameGeek data, none of it BGG's.
const win = { name: 'Fixture Award', year: 2020, result: 'Winner' };
const nominee = { name: 'Fixture Prize', year: 2021, result: 'Nominee' };

describe('collectionWithBgg', () => {
  const catan = COLLECTION.find((g) => g.slug === 'catan')!;
  const azul = COLLECTION.find((g) => g.slug === 'azul')!;
  const info = indexBgg([
    { bggId: catan.bgg!, summary: 'Trade and build.', weight: 2.3, honours: [win, nominee] },
    { bggId: azul.bgg!, summary: 'Tiles.', weight: 1.8, honours: [] },
  ]);
  const [withCatan, withAzul] = ['catan', 'azul'].map((slug) =>
    collectionWithBgg(COLLECTION, info).find((g) => g.slug === slug)!,
  );

  it("gives each game BGG's weight and honours, and BGG's summary only to a game the owner picked", () => {
    expect(catan.bggSummary).toBe(true);
    expect(withCatan).toMatchObject({ weight: 2.3, short: 'Trade and build.', awards: [win, nominee] });
    expect(azul.bggSummary).toBeUndefined();
    expect(withAzul).toMatchObject({ weight: 1.8, short: azul.short, awards: [] });
  });

  it('leaves a game BGG has nothing for as it is', () => {
    expect(collectionWithBgg(COLLECTION, new Map())).toEqual(COLLECTION);
  });

  it("keeps a picked game's own line when BGG has no summary", () => {
    const none = indexBgg([{ bggId: catan.bgg!, summary: null, weight: null, honours: [] }]);
    expect(collectionWithBgg(COLLECTION, none).find((g) => g.slug === 'catan')!.short).toBe(catan.short);
  });
});

describe('toWishlistItem', () => {
  const game: ListedGame = {
    id: 'sug-1',
    name: 'Root',
    source: 'FRIEND',
    suggestedBy: 'Alex',
    note: 'Mean fun',
    players: '2–4',
    minPlayers: 2,
    maxPlayers: 4,
    dur: '90 min',
    minutes: 90,
    description: 'Woodland war. Asymmetric factions.',
    keywords: ['strategy', 'nope'],
    section: 'heavy',
    bggId: 237182,
  };

  it("takes BGG's summary as its line, the description and the friend's note behind More", () => {
    const item = toWishlistItem(
      game,
      indexBgg([{ bggId: 237182, summary: 'Rule the woods.', weight: 3.7, honours: [win] }]),
    );
    expect(item).toMatchObject({
      short: 'Rule the woods.',
      desc: 'Woodland war. Asymmetric factions. “Mean fun”',
      blurb: 'Woodland war. Asymmetric factions.',
      kw: ['strategy'],
      type: 'heavy',
      weight: 3.7,
      awards: [win],
      source: 'friend',
      suggestedBy: 'Alex',
      yt: 'how to play Root board game',
    });
  });

  it("falls back to the description's first sentence, and files a game with no section under friends", () => {
    expect(toWishlistItem({ ...game, rpgId: 118267, source: 'OWNER', note: '' }, new Map()).rpg).toBe(118267);
    expect('rpg' in toWishlistItem({ ...game, rpgId: null, source: 'OWNER', note: '' }, new Map())).toBe(false);
    const item = toWishlistItem({ ...game, section: null, bggId: null, source: 'OWNER', note: '' }, new Map());
    expect(item).toMatchObject({ short: 'Woodland war.', type: 'suggested', source: 'owner', awards: [] });
    expect(item.weight).toBeUndefined();
    expect(toWishlistItem({ ...game, description: '', note: '', source: 'OWNER' }, new Map()).desc).toBe(
      'Added by the owner.',
    );
  });
});

describe('a wishlist game, field by field', () => {
  const base: ListedGame = {
    id: 'sug-2',
    name: 'Root',
    source: 'CURATED',
    note: '',
    minPlayers: 2,
    maxPlayers: 4,
    minutes: 90,
    description: 'Woodland war.',
    keywords: [],
  };
  const none = new Map();

  it('keeps only what it knows, leaving the optional fields out', () => {
    expect(toWishlistItem(base, none)).toStrictEqual({
      id: 'sug-2',
      name: 'Root',
      desc: 'Woodland war.',
      blurb: 'Woodland war.',
      detail: [],
      short: 'Woodland war.',
      yt: 'how to play Root board game',
      players: '',
      min: 2,
      max: 4,
      mins: 90,
      dur: '',
      kw: [],
      type: 'suggested',
      awards: [],
      source: 'curated',
    });
  });

  it('carries every optional field it is given', () => {
    const item = toWishlistItem(
      {
        ...base,
        players: '2–4',
        dur: '90 min',
        bggId: 5,
        year: 2018,
        suggestedBy: 'Alex',
        expands: 'Base',
        video: 'root video',
        art: { url: 'https://art.example/root.webp' },
      },
      indexBgg([{ bggId: 5, summary: null, weight: 3.7, honours: [{ name: 'Prize', year: 2019, result: 'Winner' }] }]),
    );
    expect(item).toStrictEqual({
      id: 'sug-2',
      name: 'Root',
      desc: 'Woodland war.',
      blurb: 'Woodland war.',
      detail: [],
      short: 'Woodland war.',
      yt: 'root video',
      players: '2–4',
      min: 2,
      max: 4,
      mins: 90,
      dur: '90 min',
      kw: [],
      type: 'suggested',
      awards: [{ name: 'Prize', year: 2019, result: 'Winner' }],
      source: 'curated',
      bgg: 5,
      year: 2018,
      weight: 3.7,
      suggestedBy: 'Alex',
      expands: 'Base',
      img: 'https://art.example/root.webp',
    });
  });

  it('keeps a version relation, and takes any other value for an expansion', () => {
    const listed = {
      id: 'v',
      name: 'V',
      note: '',
      source: 'CURATED' as const,
      players: '2',
      minPlayers: 2,
      maxPlayers: 2,
      dur: '10 min',
      minutes: 10,
      description: 'd',
      keywords: ['strategy'],
      expands: 'Base',
    };
    expect(toWishlistItem({ ...listed, expandsKind: 'version' }, new Map())).toMatchObject({
      expands: 'Base',
      expandsKind: 'version',
    });
    expect(toWishlistItem({ ...listed, expandsKind: 'expansion' }, new Map())).not.toHaveProperty('expandsKind');
    expect(toWishlistItem(listed, new Map())).not.toHaveProperty('expandsKind');
  });

  it('leaves the year out of an honour that has none', () => {
    const entry = {
      bggId: 5,
      summary: null,
      weight: null,
      honours: [{ name: 'Prize', year: null, result: 'Nominee' }],
    };
    expect(toWishlistItem({ ...base, bggId: 5 }, indexBgg([entry])).awards).toStrictEqual([
      { name: 'Prize', result: 'Nominee' },
    ]);
  });

  it('says why a game with no description has none, by who added it', () => {
    expect(toWishlistItem({ ...base, description: '' }, none).desc).toBe('No description yet.');
    expect(toWishlistItem({ ...base, description: '', source: 'OWNER' }, none).desc).toBe('Added by the owner.');
    expect(toWishlistItem({ ...base, description: '', note: 'Fun', source: 'OWNER' }, none).desc).toBe('“Fun”');
  });

  it('keeps only keywords it knows, never an inherited name', () => {
    expect(toWishlistItem({ ...base, keywords: ['strategy', 'constructor', 'nope', 'toString'] }, none).kw).toEqual([
      'strategy',
    ]);
  });

  it('files a game under a section it knows, and any other name under friends', () => {
    expect(toWishlistItem({ ...base, section: 'party' }, none).type).toBe('party');
    expect(toWishlistItem({ ...base, section: 'bogus' }, none).type).toBe('suggested');
    expect(toWishlistItem({ ...base, section: 'toString' }, none).type).toBe('suggested');
    expect(toWishlistItem({ ...base, section: 'suggested' }, none).type).toBe('suggested');
    expect(toWishlistItem({ ...base, section: undefined }, none).type).toBe('suggested');
  });

  describe('its art', () => {
    const img = (art: ListedGame['art'], image?: string | null) => toWishlistItem({ ...base, art, image }, none).img;

    it('is its file in storage first', () => {
      expect(img({ url: 'https://store.example/a.webp' }, 'https://bgg.example/t.jpg')).toBe(
        'https://store.example/a.webp',
      );
    });

    it('is an https link to another server when it has no file', () => {
      expect(img(null, 'https://bgg.example/t.jpg')).toBe('https://bgg.example/t.jpg');
      expect(img(undefined, 'https://bgg.example/t.jpg')).toBe('https://bgg.example/t.jpg');
    });

    it('is never a path the site no longer serves, or a link that is not https', () => {
      expect(img(null, '/art/root.webp')).toBeUndefined();
      expect(img(null, 'http://bgg.example/t.jpg')).toBeUndefined();
      expect(img(null, 'http://bgg.example/?to=https://elsewhere.example/t.jpg')).toBeUndefined();
      expect(img(null, '')).toBeUndefined();
      expect(img(null, null)).toBeUndefined();
      expect(img(null)).toBeUndefined();
      expect('img' in toWishlistItem({ ...base, image: '/art/root.webp' }, none)).toBe(false);
    });
  });
});

describe('the collection’s BGG data', () => {
  const catan = COLLECTION.find((g) => g.slug === 'catan')!;
  const entry = (over: Partial<Parameters<typeof indexBgg>[0][number]> = {}) =>
    indexBgg([{ bggId: catan.bgg!, summary: 'Trade and build.', weight: null, honours: [], ...over }]);
  const of = (game: typeof catan, info: ReturnType<typeof indexBgg>) => collectionWithBgg([game], info)[0];

  it('keeps a game’s own weight when BGG has none', () => {
    expect(of({ ...catan, weight: 2.5 }, entry({ weight: null }))).toHaveProperty('weight', 2.5);
    const unweighed: Partial<typeof catan> = { ...catan };
    delete unweighed.weight;
    expect(of(unweighed as typeof catan, entry({ weight: null }))).not.toHaveProperty('weight');
    expect(of({ ...catan, weight: 2.5 }, entry({ weight: 3.1 }))).toHaveProperty('weight', 3.1);
  });

  it('puts BGG’s summary only on a game whose flag is set', () => {
    expect(of({ ...catan, bggSummary: false as unknown as true }, entry()).short).toBe(catan.short);
    expect(of({ ...catan, bggSummary: true }, entry()).short).toBe('Trade and build.');
    const unflagged: Partial<typeof catan> = { ...catan };
    delete unflagged.bggSummary;
    expect(of(unflagged as typeof catan, entry()).short).toBe(catan.short);
  });

  it('gives a game with no BGG id what it had', () => {
    const unlisted: Partial<typeof catan> = { ...catan };
    delete unlisted.bgg;
    expect(of(unlisted as typeof catan, entry())).toStrictEqual(unlisted);
  });
});

describe('honours', () => {
  it('splits wins from the rest, newest first, and words each one way', () => {
    const { wins, others } = splitHonours([nominee, win, { name: 'Old', year: 2001, result: 'Winner' }]);
    expect(wins.map(awardLine)).toEqual(['Fixture Award, 2020', 'Old, 2001']);
    expect(others.map(awardLine)).toEqual(['Fixture Prize, 2021 · Nominee']);
    expect(awardLine({ name: 'Undated', result: 'Finalist' })).toBe('Undated · Finalist');
  });

  it('counts the rest by result, most first', () => {
    const n = (result: string) => ({ name: 'X', year: 2020, result });
    expect(
      honoursSummary([n('Nominee'), n('Nominee'), n('Nominee'), n('Recommended'), n('Finalist'), n('Finalist')]),
    ).toBe('Nominated 3 times · A finalist twice · Recommended once');
    expect(honoursSummary([])).toBe('');
  });
});
