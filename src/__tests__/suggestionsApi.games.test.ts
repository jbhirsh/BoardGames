// Adding, editing and listing games (split from suggestionsApi.test.ts).
// @vitest-environment node
import type { SuggestionsDeps } from '../../api/_resolvers/deps';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

// The lookup's token reports go through reportError; spied here so a test
// can see them without a Sentry client.
vi.mock('../../api/_lib/sentry.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/sentry')>()),
  reportError: vi.fn(async () => {}),
}));
// A lookup that throws is captured through Sentry: spied here, the rest real.
const sentry = vi.hoisted(() => ({ captureException: vi.fn() }));
vi.mock('@sentry/node', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@sentry/node')>()),
  captureException: sentry.captureException,
}));
import { eq } from 'drizzle-orm';
import { addGame, decideSuggestion, wishlist } from '../../api/_resolvers/suggestions';
import { previewBggId, previewGame } from '../../api/_resolvers/lookups';
import { editGame, type EditInput } from '../../api/_resolvers/editGame';
import { listGames } from '../../api/_resolvers/games';
import { ApiError } from '../../api/_resolvers/errors';
import { bggInfo, games, ownerAwards, rulebooks, suggestions } from '../../api/_db/schema';
import { parseThing, type GameDetails, type LookupResult } from '../../api/_lib/bgg';
import { MINS_MAX, NOTE_MAX, PLAYERS_MAX } from '../../api/_lib/limits';
import { testDb, type TestDb } from './helpers/testDb';
import { curated, pendingRow, seed } from './helpers/rows';

type Found = Omit<GameDetails, 'categories' | 'mechanics' | 'section'> & Partial<GameDetails>;
const found = (details: Found): LookupResult => ({
  outcome: 'found',
  details: { categories: [], mechanics: [], section: 'strategy', ...details },
});

const WINGSPAN = {
  bggId: 266192,
  name: 'Wingspan',
  year: 2019,
  min: 1,
  max: 5,
  mins: 70,
  desc: 'Birds.',
  kw: ['strategy'],
  img: 'https://cf.geekdo-images.com/w.jpg',
  weight: 2.48,
  summary: 'Attract birds.',
  honours: [{ name: 'Kennerspiel des Jahres', year: 2019, result: 'Winner' }],
};

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
});
afterEach(() => db.close());

/** The services' dependencies on the test's database, with `over` changed. */
const deps = (over: Partial<SuggestionsDeps> = {}): SuggestionsDeps => ({
  db: () => Promise.resolve(db.db),
  mailer: {
    send: vi.fn(() => Promise.resolve()),
  },
  baseUrl: () => 'https://games.example',
  lookup: null,
  now: () => 5000,
  randomId: () => 'sug-bbbbbb',
  ...over,
});

/** What a call refused with. */
async function refusal(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (err) {
    if (err instanceof ApiError) return err;
    throw err;
  }
  throw new Error('expected a refusal');
}

const rows = async () => ({
  games: await db.db.select().from(games),
  suggestions: await db.db.select().from(suggestions),
  info: await db.db.select().from(bggInfo),
});

/**
 * editGame answers only id and name, so tests check the row via the
 * wishlist.
 */
async function editedRow(d: SuggestionsDeps, input: EditInput) {
  const answer = await editGame(d, input);
  return (await wishlist(d)).find((g) => g.id === answer.id)!;
}

describe('addGame', () => {
  it("puts the owner's game straight on the wishlist, looked up, and refuses one already there", async () => {
    const lookup = vi.fn(() => Promise.resolve(found({ ...WINGSPAN, section: 'strategy' })));
    const added = await addGame(deps({ lookup }), { game: 'Wingspan', name: 'Jess', note: 'Ours' });
    expect(added).toMatchObject({ item: { id: 'sug-bbbbbb', status: 'approved', source: 'owner' }, lookup: 'found' });
    const {
      games: [game],
      suggestions: [s],
    } = await rows();
    expect(game).toMatchObject({
      id: 'wingspan',
      source: 'owner',
      suggestedBy: null,
      section: 'strategy',
      createdAt: 5000,
    });
    expect(s).toMatchObject({ gameId: 'wingspan', note: 'Ours' });
    const dup = await refusal(
      addGame(deps({ lookup, randomId: () => 'sug-cccccc' }), { game: 'WINGSPAN', name: 'Jess' }),
    );
    expect([dup.status, dup.message]).toEqual([409, 'Wingspan is already on the list']);
  });

  it('adds with the previewed details, or none, without a lookup', async () => {
    const lookup = vi.fn(() => Promise.resolve(found(WINGSPAN)));
    await addGame(deps({ lookup }), { game: 'Azul', name: 'Jess', details: null });
    expect(lookup).not.toHaveBeenCalled();
    expect((await rows()).games[0]).toMatchObject({ name: 'Azul', bggId: null, section: null });
  });

  it('adds what a preview answered for a BGG entry past the bounds (999 players, 720 minutes, a soft hyphen)', async () => {
    const crowd = parseThing(
      '<items><item type="boardgame" id="7"><name type="primary" value="Crowd"/><description>Every&#173;one plays.</description><minplayers value="3"/><maxplayers value="999"/><playingtime value="720"/></item></items>',
    )!;
    const previewed = await previewGame(deps({ lookup: () => Promise.resolve(found(crowd)) }), 'Crowd');
    // Sent back as the client sends it: through JSON, as the add's details.
    const { details } = JSON.parse(JSON.stringify(previewed)) as { details: Record<string, unknown> };
    delete details.name;
    await addGame(deps({ item: () => Promise.resolve(null) }), { game: 'Crowd', name: 'Jess', details });
    expect((await rows()).games[0]).toMatchObject({
      bggId: 7,
      minPlayers: 3,
      maxPlayers: PLAYERS_MAX,
      minutes: MINS_MAX,
      description: 'Everyone plays.',
    });
  });

  it("holds previewed details to an edit's rules and stores nothing when they fail", async () => {
    const { bggId, year, min, max, mins, desc, kw, img } = WINGSPAN;
    const PREVIEWED = { bggId, year, min, max, mins, desc, kw, img };
    for (const [details, message] of [
      ['nope', 'details must be an object'],
      [[PREVIEWED], 'details must be an object'],
      [{ ...PREVIEWED, min: 5, max: 2 }, 'players must be whole numbers from 1 to 99, min at most max'],
      [{ ...PREVIEWED, kw: ['not-a-real-keyword'] }, 'keywords must be a short list of keyword ids'],
      [{ ...PREVIEWED, bggId: 0 }, 'bggId must be a positive whole number'],
      [{ ...PREVIEWED, bggId: '266192' }, 'bggId must be a positive whole number'],
      [{ ...PREVIEWED, year: 2019.5 }, 'year must be a whole number'],
      [{ ...PREVIEWED, year: 10_000 }, 'year must be a whole number'],
      [{ ...PREVIEWED, img: 'http://insecure.example/x.jpg' }, 'img must be a BoardGameGeek image URL'],
      [
        { ...PREVIEWED, img: `https://cf.geekdo-images.com/${'x'.repeat(500)}` },
        'img must be a BoardGameGeek image URL',
      ],
      [{ ...PREVIEWED, img: 42 }, 'img must be a BoardGameGeek image URL'],
      // Box art comes from BGG's image CDN only, never another https host.
      [{ ...PREVIEWED, img: 'https://evil.example/x.jpg' }, 'img must be a BoardGameGeek image URL'],
      [
        { ...PREVIEWED, img: 'https://cf.geekdo-images.com.evil.example/x.jpg' },
        'img must be a BoardGameGeek image URL',
      ],
    ] as const) {
      const err = await refusal(addGame(deps(), { game: 'Wingspan', name: 'Jess', details }));
      expect([err.status, err.message], JSON.stringify(details).slice(0, 80)).toEqual([400, message]);
      expect(await rows()).toMatchObject({ games: [], suggestions: [] });
    }
  });

  it.each([
    [{ game: 'x', name: 'Jess' }, 400],
    [{ game: 'Azul', name: '!' }, 400],
    [{ game: 'Azul', name: 'Jess', note: '\u0007' }, 400],
    [{ game: 'Azul', name: 'Jess', details: { kw: ['nope'] } }, 400],
  ])('refuses %o', async (input, status) => {
    expect((await refusal(addGame(deps(), input))).status).toBe(status);
  });
});

describe('editGame', () => {
  beforeEach(() => seed(db.db, { gameRows: [curated(), curated({ id: 'azul', name: 'Azul', bggId: 230802 })] }));

  it('reads an hours label as its short end in minutes, and says the new time in hours (#456)', async () => {
    await seed(db.db, { gameRows: [curated({ id: 'long', name: 'Long', bggId: 1, dur: '1–8 hrs', minutes: 480 })] });
    expect(await editedRow(deps(), { id: 'long', details: { mins: 300 } })).toMatchObject({
      minutes: 300,
      dur: '1–5 hrs',
    });
  });

  it('reads the short end of a stored label whole, decimals and "hr" included', async () => {
    let n = 0;
    const edit = async (dur: string, minutes: number, mins: number) => {
      const id = `long-${++n}`;
      await seed(db.db, { gameRows: [curated({ id, name: `Long ${n}`, bggId: 100 + n, dur, minutes })] });
      return editedRow(deps(), { id, details: { mins } });
    };
    expect(await edit('1.55–2 hrs', 120, 150)).toMatchObject({ minutes: 150, dur: '93–150 min' });
    expect(await edit('1–2.55 hrs', 153, 200)).toMatchObject({ minutes: 200, dur: '60–200 min' });
    expect(await edit('1.5–2.5 hrs', 150, 180)).toMatchObject({ minutes: 180, dur: '1.5–3 hrs' });
    expect(await edit('1–2 hr', 120, 180)).toMatchObject({ minutes: 180, dur: '1–3 hrs' });
  });

  it('keeps an hours label when the sheet sends the times it was opened with', async () => {
    await seed(db.db, { gameRows: [curated({ id: 'long', name: 'Long', bggId: 1, dur: '1–8 hrs', minutes: 480 })] });
    expect(
      await editedRow(deps(), { id: 'long', details: { from: 60, mins: 480, short: 'A new line' } }),
    ).toMatchObject({
      minutes: 480,
      dur: '1–8 hrs',
    });
  });

  it('keeps a playing time range with its label, and the short end under the long one (#456)', async () => {
    expect(await editedRow(deps(), { id: 'seti', details: { from: 30, mins: 45 } })).toMatchObject({
      minutes: 45,
      dur: '30–45 min',
    });
    // Left out, the short end stays; a single time follows the long end.
    expect(await editedRow(deps(), { id: 'seti', details: { mins: 60 } })).toMatchObject({ dur: '30–60 min' });
    expect(await editedRow(deps(), { id: 'azul', details: { mins: 20 } })).toMatchObject({ minutes: 20 });
    expect(await editedRow(deps(), { id: 'seti', details: { from: 60, mins: 60 } })).toMatchObject({ dur: '1 hr' });
    const err = await refusal(editGame(deps(), { id: 'seti', details: { from: 90, mins: 60 } }));
    expect([err.status, err.message]).toEqual([400, 'the shortest time can be at most the longest']);
  });

  it('files the game by what the owner sees, not by a section she picks, and saves the line as written (#456)', async () => {
    expect(await editedRow(deps(), { id: 'seti', details: { kw: ['cooperative'] } })).toMatchObject({
      section: 'coop',
    });
    // Naming a type still holds, as before.
    expect(await editedRow(deps(), { id: 'seti', details: { type: 'heavy', kw: ['party'] } })).toMatchObject({
      section: 'heavy',
    });
    expect(await editedRow(deps(), { id: 'seti', details: { short: ' Listen   up. ' } })).toMatchObject({
      short: 'Listen up.',
      bggSummary: false,
    });
    expect((await refusal(editGame(deps(), { id: 'seti', details: { short: 'x'.repeat(161) } }))).status).toBe(400);
  });

  it('edits a game that was written into the site, keeping what the edit leaves out', async () => {
    const edited = await editedRow(deps(), {
      id: 'seti',
      game: 'SETI',
      details: { min: 2, desc: 'Search\n the   stars.', kw: ['strategy', 'thematic'], type: 'strategy' },
    });
    expect(edited).toMatchObject({
      name: 'SETI',
      minPlayers: 2,
      maxPlayers: 4,
      players: '2–4',
      minutes: 160,
      dur: '40–160 min',
      description: 'Search the stars.',
      keywords: ['strategy', 'thematic'],
      section: 'strategy',
      note: '',
    });
  });

  it('edits the note of the suggestion a game came from, and refuses one for a written entry', async () => {
    await seed(db.db, { suggestionRows: [pendingRow({ note: 'Old' })] });
    await decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'approve', details: null });
    expect(await editedRow(deps(), { id: 'wingspan', note: '  Calm   one ' })).toMatchObject({ note: 'Calm one' });
    expect((await editedRow(deps(), { id: 'wingspan', note: '' })).note).toBe('');
    for (const [input, message] of [
      [{ id: 'seti', note: 'Hers' }, 'only a game suggested on the site has a note'],
      [{ id: 'wingspan', note: null }, `note must be at most ${NOTE_MAX} characters`],
      [{ id: 'wingspan', note: 'x'.repeat(NOTE_MAX + 1) }, `note must be at most ${NOTE_MAX} characters`],
    ] as const) {
      const err = await refusal(editGame(deps(), input));
      expect([err.status, err.message]).toEqual([400, message]);
    }
  });

  it('files a game under "Suggested by friends" with type null', async () => {
    expect((await editedRow(deps(), { id: 'seti', details: { type: null } })).section).toBeNull();
  });

  it.each([
    [{ id: 'seti' }, 400, 'nothing to change'],
    [{ id: 'seti', details: { min: 5, max: 2 } }, 400, 'players must be whole numbers from 1 to 99, min at most max'],
    [{ id: 'seti', details: { mins: 601 } }, 400, 'minutes must be a whole number from 0 to 600'],
    [{ id: 'seti', details: { type: 'suggested' } }, 400, 'unknown wishlist type'],
    [{ id: 'seti', details: 'x' }, 400, 'details must be an object'],
    [{ id: 'seti', game: 'azul' }, 409, 'Azul is already on the list'],
    [{ id: 'Nope!' }, 400, 'invalid id'],
    [{ id: 'nope' }, 404, 'game not found'],
  ])('refuses %o', async (input, status, message) => {
    const err = await refusal(editGame(deps(), input));
    expect([err.status, err.message]).toEqual([status, message]);
  });
});

describe('editGame, moving a game to another BoardGameGeek entry', () => {
  const CONTAINER = {
    bggId: 453740,
    name: 'Container',
    year: 2026,
    min: 3,
    max: 5,
    mins: 90,
    desc: 'Ports and ships.',
    kw: ['strategy'],
    img: 'https://cf.geekdo-images.com/c.jpg',
    weight: 3.1,
    summary: 'Run the shipping port.',
    honours: [{ name: 'Golden Geek Best Strategy Game', year: 2026, result: 'Nominee' }],
  };
  const lookupById = (result: LookupResult = found(CONTAINER)) =>
    vi.fn<(bggId: number) => Promise<LookupResult>>(() => Promise.resolve(result));
  beforeEach(() => seed(db.db, { gameRows: [curated({ keywords: ['party'], section: 'party' })] }));

  const stored = async () => (await db.db.select().from(games).where(eq(games.id, 'seti')))[0];

  it("replaces the players, time, description, art and year with the entry's, keeping the keywords and section", async () => {
    const lookup = lookupById();
    const edited = await editedRow(deps({ lookupById: lookup }), { id: 'seti', details: { bgg: '453740' } });
    expect(lookup).toHaveBeenCalledWith(453740);
    expect(edited).toMatchObject({
      bggId: 453740,
      year: 2026,
      image: 'https://cf.geekdo-images.com/c.jpg',
      minPlayers: 3,
      maxPlayers: 5,
      players: '3–5',
      minutes: 90,
      dur: '1.5 hrs',
      description: 'Ports and ships.',
      keywords: ['party'],
      section: 'party',
    });
  });

  it("stores the entry's weight and honours at once, so the card shows them", async () => {
    await editedRow(deps({ lookupById: lookupById() }), { id: 'seti', details: { bgg: '453740' } });
    expect((await rows()).info).toMatchObject([
      {
        bggId: 453740,
        name: 'Container',
        summary: 'Run the shipping port.',
        weight: 3.1,
        honours: [{ name: 'Golden Geek Best Strategy Game', year: 2026, result: 'Nominee' }],
        fetchedAt: 5000,
      },
    ]);
  });

  it('stores an empty row for the next refresh when BGG gave no honours', async () => {
    const bare = Object.fromEntries(
      Object.entries(CONTAINER).filter(([key]) => key !== 'honours' && key !== 'summary'),
    ) as unknown as Found;
    await editedRow(deps({ lookupById: lookupById(found(bare)) }), { id: 'seti', details: { bgg: '453740' } });
    expect((await rows()).info).toMatchObject([{ bggId: 453740, honours: [], weight: 3.1, fetchedAt: 0 }]);
  });

  it('reads a boardgamegeek.com game link as its id', async () => {
    const lookup = lookupById();
    await editedRow(deps({ lookupById: lookup }), {
      id: 'seti',
      details: { bgg: 'https://boardgamegeek.com/boardgame/453740/container' },
    });
    expect(lookup).toHaveBeenCalledWith(453740);
  });

  it("takes BGG's players, time and description when the edit leaves them as stored, and keeps what the owner changed", async () => {
    const edited = await editedRow(deps({ lookupById: lookupById() }), {
      id: 'seti',
      details: { bgg: '453740', min: 1, max: 4, mins: 160, desc: 'Search the stars.', kw: ['party'] },
    });
    // Sent as the form prefills them, equal to what is stored: BGG's replace them.
    expect(edited).toMatchObject({ minPlayers: 3, maxPlayers: 5, minutes: 90, description: 'Ports and ships.' });
    const mine = await editedRow(deps({ lookupById: lookupById() }), {
      id: 'seti',
      details: { bgg: '453740', min: 2, max: 4, mins: 45, desc: 'My words.' },
    });
    expect(mine).toMatchObject({
      bggId: 453740,
      minPlayers: 2,
      maxPlayers: 4,
      players: '2–4',
      minutes: 45,
      description: 'My words.',
    });
  });

  it('keeps the picture and blanks the year when the new entry has neither', async () => {
    const bare = Object.fromEntries(
      Object.entries(CONTAINER).filter(([key]) => key !== 'img' && key !== 'year'),
    ) as unknown as Found;
    const edited = await editedRow(deps({ lookupById: lookupById(found(bare)) }), {
      id: 'seti',
      details: { bgg: '453740' },
    });
    expect(edited).toMatchObject({ bggId: 453740, image: '/images/wishlist/seti.jpg', year: null });
  });

  it('counts a stored description with stray whitespace as unchanged when the form sends it back', async () => {
    await db.db.update(games).set({ description: '  Search   the stars. ' }).where(eq(games.id, 'seti'));
    const edited = await editedRow(deps({ lookupById: lookupById() }), {
      id: 'seti',
      details: { bgg: '453740', desc: 'Search the stars.' },
    });
    expect(edited.description).toBe('Ports and ships.');
  });

  it('does not ask BGG when the id is the one the game already has', async () => {
    const lookup = lookupById();
    const edited = await editedRow(deps({ lookupById: lookup }), { id: 'seti', details: { bgg: '418059', mins: 30 } });
    expect(lookup).not.toHaveBeenCalled();
    expect(edited).toMatchObject({ bggId: 418059, minutes: 30, image: '/images/wishlist/seti.jpg' });
    expect((await rows()).info).toEqual([]);
  });

  it.each([
    [
      'a value that is no id or game link',
      { bgg: 'container' },
      found(CONTAINER),
      400,
      'paste a BoardGameGeek game link',
    ],
    ['a zero id', { bgg: '0' }, found(CONTAINER), 400, 'paste a BoardGameGeek game link'],
    [
      'an id BGG does not have',
      { bgg: '999999999' },
      { outcome: 'no-match' },
      404,
      'BoardGameGeek has no game with id 999999999',
    ],
    ['BGG not answering', { bgg: '453740' }, { outcome: 'unavailable' }, 502, "BoardGameGeek didn't answer for 453740"],
    ['a missing token', { bgg: '453740' }, { outcome: 'no-token' }, 502, "BoardGameGeek didn't answer for 453740"],
    [
      'a refused token',
      { bgg: '453740' },
      { outcome: 'refused', status: 401 },
      502,
      "BoardGameGeek didn't answer for 453740",
    ],
  ] as const)('refuses %s and changes nothing', async (_what, details, result, status, message) => {
    const before = await stored();
    const err = await refusal(
      editGame(deps({ lookupById: lookupById(result) }), { id: 'seti', details: { ...details, mins: 30 } }),
    );
    expect([err.status, err.message]).toEqual([status, expect.stringContaining(message)]);
    expect(await stored()).toEqual(before);
    expect((await rows()).info).toEqual([]);
  });

  it('answers 502 too when the lookup throws, or none is configured', async () => {
    const throwing = vi.fn(() => {
      return Promise.reject(new Error('boom'));
    });
    expect(
      (await refusal(editGame(deps({ lookupById: throwing }), { id: 'seti', details: { bgg: '453740' } }))).status,
    ).toBe(502);
    expect(
      (await refusal(editGame(deps({ lookupById: null }), { id: 'seti', details: { bgg: '453740' } }))).status,
    ).toBe(502);
  });
});

describe('previewBggId', () => {
  it('shows the game an id or link names, storing nothing', async () => {
    const lookupById = vi.fn<(bggId: number) => Promise<LookupResult>>(() => Promise.resolve(found(WINGSPAN)));
    const r = await previewBggId(deps({ lookupById }), 'https://boardgamegeek.com/boardgame/266192/wingspan');
    expect(r.outcome === 'found' && r.details.name).toBe('Wingspan');
    expect(lookupById).toHaveBeenCalledWith(266192);
    expect(await rows()).toEqual({ games: [], suggestions: [], info: [] });
  });

  it('looks a pasted /rpg/ or /rpgitem/ link up as a role-playing game', async () => {
    const lookupById = vi.fn<(bggId: number, rpg?: boolean) => Promise<LookupResult>>(() =>
      Promise.resolve(found({ ...WINGSPAN, rpg: true })),
    );
    const r = await previewBggId(deps({ lookupById }), 'https://boardgamegeek.com/rpgitem/472442/starter-set');
    expect(r.outcome).toBe('found');
    expect(lookupById).toHaveBeenCalledWith(472442, true);
  });

  it('offers the items of a pasted /rpg/ line, and the games a similar name finds', async () => {
    const lookupFamily = vi.fn<(id: number) => Promise<LookupResult>>(() =>
      Promise.resolve(found({ ...WINGSPAN, rpg: true })),
    );
    const r = await previewBggId(deps({ lookupFamily }), 'https://boardgamegeek.com/rpg/118267/dungeon-crawler');
    expect(r.outcome).toBe('found');
    expect(lookupFamily).toHaveBeenCalledWith(118267);
    expect(await previewBggId(deps({ lookupFamily: null }), 'https://boardgamegeek.com/rpg/118267')).toEqual({
      outcome: 'unavailable',
    });
    const lookup = vi.fn<(name: string, similar?: boolean) => Promise<LookupResult>>(() =>
      Promise.resolve(found(WINGSPAN)),
    );
    await previewGame(deps({ lookup }), 'Dungeon Crawler Carl Role Playing Game');
    expect(lookup).toHaveBeenCalledWith('Dungeon Crawler Carl Role Playing Game', true);
  });

  it('asks for an item of a pasted /rpg/ line when saving an edit', async () => {
    await seed(db.db, { gameRows: [curated({ bggId: 7 })] });
    const error = await refusal(
      editGame(deps({ lookupById: () => Promise.resolve(found(WINGSPAN)) }), {
        id: 'seti',
        details: { bgg: 'https://boardgamegeek.com/rpg/118267/x' },
      }),
    );
    expect(error.status).toBe(400);
    expect(error.message).toContain('rpgitem');
  });

  it('saves a role-playing game picked by link without its BGG id', async () => {
    await seed(db.db, { gameRows: [curated({ bggId: 7 })] });
    const lookupById = vi.fn<(bggId: number, rpg?: boolean) => Promise<LookupResult>>(() =>
      Promise.resolve(found({ ...WINGSPAN, bggId: 118267, rpg: true })),
    );
    const edited = await editedRow(deps({ lookupById }), {
      id: 'seti',
      details: { bgg: 'https://boardgamegeek.com/rpgitem/118267/x' },
    });
    expect(lookupById).toHaveBeenCalledWith(118267, true);
    expect(edited.bggId).toBeNull();
    // Its item id is kept apart, so the match shows again when the sheet reopens.
    expect(edited.rpgId).toBe(118267);
  });

  it('forgets a role-playing item when a board game is picked afterward', async () => {
    await seed(db.db, { gameRows: [curated({ bggId: null, rpgId: 118267 })] });
    const lookupById = vi.fn<(bggId: number, rpg?: boolean) => Promise<LookupResult>>(() =>
      Promise.resolve(found(WINGSPAN)),
    );
    const edited = await editedRow(deps({ lookupById }), { id: 'seti', details: { bgg: '266192' } });
    expect([edited.bggId, edited.rpgId]).toEqual([WINGSPAN.bggId, null]);
  });

  it("never reads the old board game's id for awards saved with a move to a role-playing game", async () => {
    await seed(db.db, { gameRows: [curated({ bggId: 7 })] });
    const lookupById = vi.fn<(bggId: number, rpg?: boolean) => Promise<LookupResult>>(() =>
      Promise.resolve(found({ ...WINGSPAN, bggId: 118267, rpg: true })),
    );
    const error = await refusal(
      editGame(deps({ lookupById }), {
        id: 'seti',
        details: { bgg: 'https://boardgamegeek.com/rpgitem/118267/x' },
        awards: [{ name: 'Prize', year: 2020, result: 'Winner' }],
      }),
    );
    expect([error.status, error.message]).toEqual([
      400,
      'SETI: Search for Extraterrestrial Intelligence has no BoardGameGeek match yet: match it first',
    ]);
    expect((await db.db.select().from(games).where(eq(games.id, 'seti')))[0].bggId).toBe(7);
  });

  it('refuses a value that is no id or link with a 400, and says unavailable with no lookup configured', async () => {
    expect((await refusal(previewBggId(deps(), 'wingspan'))).status).toBe(400);
    expect(await previewBggId(deps({ lookupById: null }), '266192')).toEqual({ outcome: 'unavailable' });
  });
});

describe('a name several BoardGameGeek games share', () => {
  const ambiguous: LookupResult = {
    outcome: 'ambiguous',
    matches: [
      { categories: [], mechanics: [], section: 'strategy', ...WINGSPAN, bggId: 1, year: 2007 },
      { categories: [], mechanics: [], section: 'strategy', ...WINGSPAN, bggId: 2, year: 2026 },
    ],
  };

  it('is shown as it is by a preview, for the owner to pick from', async () => {
    expect(await previewGame(deps({ lookup: () => Promise.resolve(ambiguous) }), 'Wingspan')).toEqual(ambiguous);
  });

  it('is never approved on a guess: with no picked details, the approval is refused and the suggestion waits', async () => {
    await seed(db.db, { suggestionRows: [pendingRow()] });
    const err = await refusal(
      decideSuggestion(deps({ lookup: () => Promise.resolve(ambiguous) }), { id: 'sug-aaaaaa', decision: 'approve' }),
    );
    expect([err.status, err.message]).toEqual([409, expect.stringContaining('several games called Wingspan')]);
    expect(err.extensions).toMatchObject({ code: 'AMBIGUOUS' });
    expect(await rows()).toMatchObject({ games: [], suggestions: [{ id: 'sug-aaaaaa', status: 'pending' }], info: [] });
  });

  it('is never added on a guess either', async () => {
    const err = await refusal(
      addGame(deps({ lookup: () => Promise.resolve(ambiguous) }), { game: 'Wingspan', name: 'Jess' }),
    );
    expect(err.status).toBe(409);
    expect(await rows()).toEqual({ games: [], suggestions: [], info: [] });
  });

  it('is approved with the details the owner picked', async () => {
    await seed(db.db, { suggestionRows: [pendingRow()] });
    await decideSuggestion(deps(), {
      id: 'sug-aaaaaa',
      decision: 'approve',
      details: { bggId: 2, year: 2026, min: 1, max: 5, mins: 70, desc: 'Birds.', kw: [], section: 'strategy' },
    });
    expect((await rows()).games).toMatchObject([{ id: 'wingspan', bggId: 2, year: 2026 }]);
  });
});

describe('listGames', () => {
  it("carries a wishlist game's write-up and its indexed rulebooks, which any game can have (#456)", async () => {
    await seed(db.db, {
      gameRows: [
        curated({ detail: [{ heading: 'The Idea', body: 'Listen.' }] }),
        curated({ id: 'bare', name: 'Bare' }),
      ],
    });
    await db.db.insert(rulebooks).values([
      { key: 'seti-rules', gameId: 'seti', position: 0, inSite: true, size: 1024, hash: 'abcdef012345' },
      { key: 'bare-rules', gameId: 'bare', position: 0 },
    ]);
    const { wishlist: wanted } = await listGames(deps(), 'https://store1.public.blob.vercel-storage.com');
    const seti = wanted.find((g) => g.id === 'seti')!;
    expect(seti.detail).toEqual([{ heading: 'The Idea', body: 'Listen.' }]);
    expect(seti.rulebooks).toEqual([expect.objectContaining({ key: 'seti-rules', size: 1024 })]);
    expect(seti.rulebooks[0]?.url).toContain('site/rules/seti-rules.pdf');
    // Not indexed yet: listed with no address, as the collection's are.
    expect(wanted.find((g) => g.id === 'bare')!.rulebooks).toEqual([expect.objectContaining({ url: null })]);
  });

  it("names a wishlist game's art in the store once indexed, and keeps its old image field as it was", async () => {
    const art = { artPath: 'art/seti-0123456789ab.webp', artHash: '0123456789ab' };
    await seed(db.db, {
      gameRows: [curated({ ...art, image: '/images/wishlist/seti.webp' }), curated({ id: 'bare', name: 'Bare' })],
    });
    const { wishlist: wanted } = await listGames(deps(), 'https://store1.public.blob.vercel-storage.com');
    expect(wanted.find((g) => g.id === 'seti')).toMatchObject({
      image: '/images/wishlist/seti.webp',
      art: { url: 'https://store1.public.blob.vercel-storage.com/art/seti-0123456789ab.webp', hash: '0123456789ab' },
    });
    expect(wanted.find((g) => g.id === 'bare')?.art).toBeNull();
    expect((await listGames(deps(), null)).wishlist.find((g) => g.id === 'seti')?.art).toBeNull();
  });

  it('answers the wishlist with notes, and every game BGG knows with its honours and the owner’s wins', async () => {
    await seed(db.db, {
      gameRows: [curated(), curated({ id: 'gone', name: 'Gone', status: 'removed' })],
      suggestionRows: [pendingRow()],
    });
    await decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'approve', details: null });
    await db.db.update(suggestions).set({ note: 'Lovely' }).where(eq(suggestions.id, 'sug-aaaaaa'));
    const winner = { name: 'Spiel des Jahres', year: 2009, result: 'Winner' };
    await db.db.insert(bggInfo).values([
      { bggId: 36218, name: 'Dominion', honours: [winner], fetchedAt: 1 },
      { bggId: 209418, name: 'Dominion (2nd)', honours: [], honoursFrom: 36218, weight: 2.3, fetchedAt: 1 },
    ]);
    await db.db.insert(ownerAwards).values({ bggId: 209418, name: 'Dice Tower Best Game', year: 2009 });
    const answer = await listGames(deps(), null);
    expect(answer.wishlist.map((g) => [g.id, g.note])).toEqual([
      ['seti', ''],
      ['wingspan', 'Lovely'],
    ]);
    await addGame(deps({ now: () => 9000, randomId: () => 'sug-newest' }), {
      game: 'Azul',
      name: 'Jess',
      details: null,
    });
    expect((await listGames(deps(), null)).wishlist.map((g) => g.id)).toEqual(['seti', 'azul', 'wingspan']);
    expect(answer.bgg).toEqual([
      { bggId: 36218, name: 'Dominion', summary: null, weight: null, honours: [winner] },
      {
        bggId: 209418,
        name: 'Dominion (2nd)',
        summary: null,
        weight: 2.3,
        honours: [winner, { name: 'Dice Tower Best Game', year: 2009, result: 'Winner', own: true }],
      },
    ]);
  });

  it("shows the owner's awards for an id BGG hasn't been asked about yet, named by its game", async () => {
    await seed(db.db, { gameRows: [curated()] });
    const seti = (await rows()).games[0];
    await db.db.insert(ownerAwards).values([
      { bggId: seti.bggId!, name: 'Dice Tower Game of the Year', year: 2024 },
      { bggId: 77, name: 'Fixture Prize', year: 2010 },
    ]);
    expect((await listGames(deps(), null)).bgg).toEqual([
      {
        bggId: 77,
        name: 'BoardGameGeek 77',
        summary: null,
        weight: null,
        honours: [{ name: 'Fixture Prize', year: 2010, result: 'Winner', own: true }],
      },
      {
        bggId: seti.bggId,
        name: seti.name,
        summary: null,
        weight: null,
        honours: [{ name: 'Dice Tower Game of the Year', year: 2024, result: 'Winner', own: true }],
      },
    ]);
  });
});
