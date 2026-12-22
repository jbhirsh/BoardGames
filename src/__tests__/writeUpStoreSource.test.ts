// @vitest-environment node
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { games, rulebooks, rulebookText } from '../../api/_db/schema';
import { sourceOf } from '../../api/_db/writeUpStore';
import { testApi, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';

// What a draft of a game or of one of its parts is written from (sourceOf), read straight off the
// database: which rulebooks, in which order, for a tab, an expansion and a part with no text.

const COLLECTION = seed.collection as CollectionGame[];
const GAME = { id: 'catan', name: 'Catan', players: '3–4', dur: '60', description: 'Trade and build.' };

let api: TestApi;
afterEach(async () => {
  await api.close();
});

async function start(texts: Record<string, string>, extra: (typeof rulebooks.$inferInsert)[] = []) {
  api = testApi();
  const db = await api.db();
  await importCollection(db, COLLECTION);
  if (extra.length > 0) await db.insert(rulebooks).values(extra);
  for (const [key, text] of Object.entries(texts)) await db.insert(rulebookText).values({ key, text });
  return db;
}

describe('sourceOf for a part', () => {
  it('reads a tab’s own rulebook first, then the game’s own, for a part that is a tab and no sub-game', async () => {
    const db = await start({ catan: 'Base.', 'catan.tab': 'Tab.', 'catan.cities-and-knights': 'Cities.' }, [
      { key: 'catan.tab', gameId: 'catan', subSlug: null, slug: 'tab', position: 9 },
    ]);
    const source = await sourceOf(db, GAME, 'tab');
    expect(source.rulebooks).toEqual(['Tab.', 'Base.']);
    expect(source.name).toBe('Catan');
  });

  it('leaves out a tab of a game inside the game that shares the tab’s slug', async () => {
    const db = await start({ catan: 'Base.', 'catan.tab': 'Tab.', 'catan.cities-and-knights.tab': 'Cities tab.' }, [
      { key: 'catan.tab', gameId: 'catan', subSlug: null, slug: 'tab', position: 8 },
      { key: 'catan.cities-and-knights.tab', gameId: 'catan', subSlug: 'cities-and-knights', slug: 'tab', position: 9 },
    ]);
    expect((await sourceOf(db, GAME, 'tab')).rulebooks).toEqual(['Tab.', 'Base.']);
  });

  it('reads an expansion’s own rulebook first and the game’s own after it, never another game inside', async () => {
    const db = await start({
      catan: 'Base.',
      'catan.5-6-player-extension': 'Ext.',
      'catan.cities-and-knights': 'Cities.',
    });
    const source = await sourceOf(db, GAME, 'cities-and-knights');
    expect(source.rulebooks).toEqual(['Cities.', 'Base.']);
    expect(source.name).toBe('Cities & Knights');
  });

  it('has no source for an expansion whose own rulebook has no text, though the game’s has some', async () => {
    const db = await start({ catan: 'Base.' });
    expect((await sourceOf(db, GAME, 'cities-and-knights')).rulebooks).toEqual([]);
  });

  it('reads the text that exists when only some of a part’s own rulebooks have any', async () => {
    const db = await start({ catan: 'Base.', 'catan.cities-and-knights': 'Cities.' }, [
      { key: 'catan.cities-and-knights.more', gameId: 'catan', subSlug: 'cities-and-knights', position: 9 },
    ]);
    expect((await sourceOf(db, GAME, 'cities-and-knights')).rulebooks).toEqual(['Cities.', 'Base.']);
  });

  it('skips a rulebook of the game with no text', async () => {
    const db = await start({ catan: 'Base.', 'catan.cities-and-knights': 'Cities.' }, [
      { key: 'catan.notes', gameId: 'catan', subSlug: null, position: 9 },
    ]);
    expect((await sourceOf(db, GAME, 'cities-and-knights')).rulebooks).toEqual(['Cities.', 'Base.']);
    expect((await sourceOf(db, GAME)).rulebooks).toEqual(['Base.']);
  });

  it('reads a game inside’s later tab with the tabs before it, and the game inside without them', async () => {
    const db = await start(
      { catan: 'Base.', 'catan.cities-and-knights': 'One.', 'catan.box-2': 'Two.', 'catan.box-3': 'Three.' },
      [
        {
          key: 'catan.box-2',
          gameId: 'catan',
          subSlug: 'cities-and-knights',
          slug: 'box-2',
          label: 'Box 2',
          position: 8,
        },
        {
          key: 'catan.box-3',
          gameId: 'catan',
          subSlug: 'cities-and-knights',
          slug: 'box-3',
          label: 'Box 3',
          position: 9,
        },
      ],
    );
    expect((await sourceOf(db, GAME, 'cities-and-knights')).rulebooks).toEqual(['One.', 'Base.']);
    const second = await sourceOf(db, GAME, 'box-2');
    expect(second.rulebooks).toEqual(['Two.', 'One.', 'Base.']);
    expect(second.name).toBe('Box 2');
    expect((await sourceOf(db, GAME, 'box-3')).rulebooks).toEqual(['Three.', 'One.', 'Two.', 'Base.']);
  });

  it('reads the base game’s rulebooks after an expansion’s own for a card, not for a write-up or a version', async () => {
    const db = await start({ catan: 'Base.', risk: 'Sea.' });
    const sea = { ...GAME, id: 'risk' };
    await db.update(games).set({ expands: 'Catan' }).where(eq(games.id, 'risk'));
    expect((await sourceOf(db, sea, '', { withBase: true })).rulebooks).toEqual(['Sea.', 'Base.']);
    expect((await sourceOf(db, sea)).rulebooks).toEqual(['Sea.']);
    await db.update(games).set({ expandsKind: 'version' }).where(eq(games.id, 'risk'));
    expect((await sourceOf(db, sea, '', { withBase: true })).rulebooks).toEqual(['Sea.']);
  });

  it('reads all the tabs of a game inside that has no first book', async () => {
    const db = await start({ catan: 'Base.', 'catan.box-2': 'Two.', 'catan.box-3': 'Three.' }, [
      { key: 'catan.box-2', gameId: 'catan', subSlug: 'cities-and-knights', slug: 'box-2', position: 8 },
      { key: 'catan.box-3', gameId: 'catan', subSlug: 'cities-and-knights', slug: 'box-3', position: 9 },
    ]);
    expect((await sourceOf(db, GAME, 'cities-and-knights')).rulebooks).toEqual(['Two.', 'Three.', 'Base.']);
  });

  it('adds no base game to a part’s card, nor to an expansion with no text of its own', async () => {
    const db = await start({ catan: 'Base.', risk: 'Sea.', 'risk.tab': 'Tab.' }, [
      { key: 'risk.tab', gameId: 'risk', subSlug: null, slug: 'tab', position: 9 },
    ]);
    const sea = { ...GAME, id: 'risk' };
    await db.update(games).set({ expands: 'Catan' }).where(eq(games.id, 'risk'));
    expect((await sourceOf(db, sea, 'tab', { withBase: true })).rulebooks).toEqual(['Tab.', 'Sea.']);
    await db.delete(rulebookText).where(eq(rulebookText.key, 'risk'));
    await db.delete(rulebookText).where(eq(rulebookText.key, 'risk.tab'));
    expect((await sourceOf(db, sea, '', { withBase: true })).rulebooks).toEqual([]);
  });

  it('takes the game’s own tab, not a like-named one of a game inside, whichever is listed first', async () => {
    const db = await start({ catan: 'Base.', 'catan.tab': 'Tab.', 'catan.cities-and-knights.tab': 'Cities tab.' }, [
      { key: 'catan.cities-and-knights.tab', gameId: 'catan', subSlug: 'cities-and-knights', slug: 'tab', position: 8 },
      { key: 'catan.tab', gameId: 'catan', subSlug: null, slug: 'tab', position: 9 },
    ]);
    expect((await sourceOf(db, GAME, 'tab')).rulebooks).toEqual(['Tab.', 'Base.']);
  });
});
