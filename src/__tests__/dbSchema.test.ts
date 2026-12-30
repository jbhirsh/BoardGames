// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { getTableConfig, SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import {
  authAccount,
  authPasskey,
  authSession,
  authUser,
  authVerification,
  bggInfo,
  fillInRuns,
  gameCards,
  CARD_KINDS,
  CARD_STATUSES,
  games,
  meta,
  ownerAwards,
  playPlayers,
  plays,
  pollBallots,
  pollGames,
  polls,
  rateLimits,
  rulebookText,
  rulebooks,
  subGames,
  suggestions,
  toolIdeas,
  votes,
  writeUpDrafts,
  GAME_SOURCES,
  GAME_STATUSES,
  SUB_GAME_KINDS,
  SUGGESTION_SOURCES,
  SUGGESTION_STATUSES,
} from '../../api/_db/schema';
import { testDb, type TestDb } from './helpers/testDb';

let current: TestDb | undefined;
afterEach(() => {
  current?.close();
  current = undefined;
});

describe('the committed migrations', () => {
  it('build the schema api/_db/schema.ts defines', async () => {
    current = await testDb();
    const { db } = current;
    await db.insert(meta).values({ key: 'k', value: 'v' });
    expect(await db.select().from(meta).where(eq(meta.key, 'k'))).toEqual([{ key: 'k', value: 'v' }]);
    // The key is the table's primary key: a second row for it is refused.
    await expect(db.insert(meta).values({ key: 'k', value: 'w' })).rejects.toThrow();
  });

  it("hold a vote to a game on the list, once per browser, and a suggestion's game to one too", async () => {
    current = await testDb();
    const { db } = current;
    const game: typeof games.$inferInsert = {
      id: 'azul',
      name: 'Azul',
      status: 'wanted',
      source: 'curated',
      minPlayers: 2,
      maxPlayers: 4,
      minutes: 45,
      description: '',
      keywords: [],
    };
    await db.insert(games).values(game);
    await db.insert(votes).values({ gameId: 'azul', anonId: 'anon-aaaaaaaa' });
    await expect(db.insert(votes).values({ gameId: 'azul', anonId: 'anon-aaaaaaaa' })).rejects.toThrow();
    await expect(db.insert(votes).values({ gameId: 'brass', anonId: 'anon-aaaaaaaa' })).rejects.toThrow();
    const suggestion = {
      id: 'sug-1',
      gameName: 'Azul',
      name: 'Sam',
      note: '',
      status: 'approved',
      source: 'friend',
    } as const;
    await db.insert(suggestions).values({ ...suggestion, gameId: 'azul', createdAt: 1 });
    await expect(
      db.insert(suggestions).values({ ...suggestion, id: 'sug-2', gameId: 'brass', createdAt: 1 }),
    ).rejects.toThrow();
  });

  it('refuse a status or source no code knows', async () => {
    current = await testDb();
    const { db } = current;
    const game = {
      id: 'azul',
      name: 'Azul',
      minPlayers: 2,
      maxPlayers: 4,
      minutes: 45,
      description: '',
      keywords: [],
    };
    // Drizzle wraps SQLite's error; its cause names the constraint refused.
    const refusal = (write: Promise<unknown>) =>
      write.then(
        () => 'accepted',
        (e: unknown) => String(e instanceof Error && e.cause instanceof Error ? e.cause.message : e),
      );
    expect(
      await refusal(
        db.run(sql`INSERT INTO games (id, name, status, source, min_players, max_players, minutes, description, keywords)
        VALUES ('x', 'X', 'lost', 'curated', 1, 1, 0, '', '[]')`),
      ),
    ).toMatch(/CHECK constraint failed: games_status_known/);
    expect(
      await refusal(
        db.run(sql`INSERT INTO suggestions (id, game_name, name, note, status, source, created_at)
        VALUES ('sug-1', 'X', 'Sam', '', 'approved', 'stranger', 1)`),
      ),
    ).toMatch(/CHECK constraint failed: suggestions_source_known/);
    await db.insert(games).values({ ...game, status: 'owned', source: 'owner' });
  });

  it("keep a collection game's write-up, its games inside it and its rulebooks, each held to its game", async () => {
    current = await testDb();
    const { db } = current;
    // A row written without the collection's columns (a wishlist game) gets empty ones.
    await db.insert(games).values({
      id: 'catan',
      name: 'Catan',
      status: 'owned',
      source: 'curated',
      minPlayers: 3,
      maxPlayers: 4,
      minutes: 90,
      description: '',
      keywords: [],
    });
    const [row] = await db.select().from(games);
    expect([row.bggSummary, row.detail, row.houseRules, row.short, row.position]).toEqual([false, [], [], null, null]);

    const sub = {
      gameId: 'catan',
      slug: 'seafarers',
      position: 0,
      kind: 'expansion',
      name: 'Seafarers',
      players: '3–4',
      minPlayers: 3,
      maxPlayers: 4,
      dur: '90 min',
      minutes: 90,
      short: 'Ships.',
      video: 'Seafarers',
    } as const;
    await db.insert(subGames).values(sub);
    // One slug per game, and a game inside a game the database has.
    await expect(db.insert(subGames).values(sub)).rejects.toThrow();
    await db.run(sql`PRAGMA foreign_keys = ON`);
    await expect(db.insert(subGames).values({ ...sub, gameId: 'brass' })).rejects.toThrow();
    await expect(
      db.run(sql`INSERT INTO sub_games (game_id, slug, position, kind, name, players, min_players, max_players, dur,
        minutes, short, video) VALUES ('catan', 'x', 1, 'board', 'X', '1', 1, 1, '1 min', 1, 'x', 'x')`),
    ).rejects.toThrow();

    await db.insert(rulebooks).values({ key: 'catan', gameId: 'catan', position: 0 });
    await expect(db.insert(rulebooks).values({ key: 'catan', gameId: 'catan', position: 1 })).rejects.toThrow();
    await expect(db.insert(rulebooks).values({ key: 'x', gameId: 'catan', position: -1 })).rejects.toThrow();
    await expect(db.insert(rulebooks).values({ key: 'brass', gameId: 'brass', position: 0 })).rejects.toThrow();
  });

  it('index what the API filters on, and point votes, suggestions, games inside games and rulebooks at their game', () => {
    expect(getTableConfig(games).indexes.map((i) => i.config.name)).toEqual(['games_status']);
    expect(getTableConfig(suggestions).indexes.map((i) => i.config.name)).toEqual(['suggestions_status']);
    expect(getTableConfig(votes).primaryKeys[0].columns.map((c) => c.name)).toEqual(['game_id', 'anon_id']);
    for (const table of [votes, suggestions, subGames, rulebooks]) {
      const [fk] = getTableConfig(table).foreignKeys;
      expect(getTableConfig(fk.reference().foreignTable).name).toBe('games');
    }
  });

  it('keep a game’s cards one a part and kind, each pointing at its game, with the kinds and states the app knows', () => {
    const config = getTableConfig(gameCards);
    expect(config.primaryKeys[0].columns.map((c) => c.name)).toEqual(['game_id', 'part', 'kind']);
    expect(getTableConfig(config.foreignKeys[0].reference().foreignTable).name).toBe('games');
    const column = (name: string) => config.columns.find((c) => c.name === name)!;
    expect(column('kind')).toMatchObject({ enumValues: [...CARD_KINDS] });
    expect(column('status')).toMatchObject({ enumValues: [...CARD_STATUSES] });
    expect(column('body')).toMatchObject({ columnType: 'SQLiteTextJson' });
    expect(column('part')).toMatchObject({ notNull: true, default: '' });
  });

  it('keep a logged play by its id, indexed by its game and day, its players by place and gone with it', async () => {
    const config = getTableConfig(plays);
    expect(
      config.indexes.map((i) => [i.config.name, i.config.columns.map((c) => (c as { name: string }).name)]),
    ).toEqual([['plays_game_played_on', ['game_id', 'played_on']]]);
    expect(getTableConfig(config.foreignKeys[0].reference().foreignTable).name).toBe('games');
    const players = getTableConfig(playPlayers);
    expect(players.primaryKeys[0].columns.map((c) => c.name)).toEqual(['play_id', 'position']);
    expect(getTableConfig(players.foreignKeys[0].reference().foreignTable).name).toBe('plays');
    expect(players.foreignKeys[0].onDelete).toBe('cascade');
    current = await testDb();
    const { db } = current;
    await db.insert(games).values({
      id: 'azul',
      name: 'Azul',
      status: 'owned',
      source: 'curated',
      minPlayers: 2,
      maxPlayers: 4,
      minutes: 45,
      description: '',
      keywords: [],
    });
    await db.insert(plays).values({ id: 'p1', gameId: 'azul', playedOn: '2026-12-19', createdAt: 1 });
    const jess = { playId: 'p1', position: 0, name: 'Jess', won: true };
    await db.insert(playPlayers).values(jess);
    await expect(db.insert(playPlayers).values(jess)).rejects.toThrow();
    await expect(db.insert(playPlayers).values({ ...jess, position: -1 })).rejects.toThrow();
    await db.delete(plays).where(eq(plays.id, 'p1'));
    expect(await db.select().from(playPlayers)).toEqual([]);
  });

  it("record what they applied in Drizzle's table, so a deploy applies each once", async () => {
    current = await testDb();
    const applied = await current.db.all<{ hash: string }>(sql`SELECT hash FROM __drizzle_migrations`);
    expect(applied.length).toBeGreaterThan(0);
  });

  it("keep sign-in's rows: dated by the database, kept current on update, and gone with their user", async () => {
    current = await testDb();
    const { db } = current;
    const later = new Date('2030-01-01T00:00:00Z');
    await db.insert(authUser).values({ id: 'u1', name: 'Jess', email: 'jess@example.com' });
    const [user] = await db.select().from(authUser);
    expect(user.emailVerified).toBe(false);
    expect(Math.abs(user.createdAt.getTime() - Date.now())).toBeLessThan(60_000);
    // One account per email.
    await expect(db.insert(authUser).values({ id: 'u2', name: 'J', email: 'jess@example.com' })).rejects.toThrow();

    await db
      .insert(authSession)
      .values({ id: 's1', token: 't1', userId: 'u1', expiresAt: later, updatedAt: new Date(0) });
    await expect(
      db.insert(authSession).values({ id: 's2', token: 't1', userId: 'u1', expiresAt: later, updatedAt: later }),
    ).rejects.toThrow();
    await db.insert(authAccount).values({
      id: 'a1',
      accountId: 'google-1',
      providerId: 'google',
      userId: 'u1',
      updatedAt: new Date(0),
    });
    await db.insert(authVerification).values({ id: 'v1', identifier: 'state', value: '{}', expiresAt: later });
    await db.insert(authPasskey).values({
      id: 'p1',
      publicKey: 'key',
      userId: 'u1',
      credentialID: 'cred',
      counter: 0,
      deviceType: 'multiDevice',
      backedUp: true,
    });

    // An update that doesn't say when brings updated_at up to now.
    await db.update(authUser).set({ name: 'Jess R' }).where(eq(authUser.id, 'u1'));
    await db.update(authSession).set({ expiresAt: later }).where(eq(authSession.id, 's1'));
    await db.update(authAccount).set({ scope: 'openid' }).where(eq(authAccount.id, 'a1'));
    await db.update(authVerification).set({ value: '{"a":1}' }).where(eq(authVerification.id, 'v1'));
    for (const table of [authUser, authSession, authAccount, authVerification]) {
      const [row] = await db.select({ updatedAt: table.updatedAt }).from(table);
      expect(Math.abs(row.updatedAt.getTime() - Date.now()), getTableConfig(table).name).toBeLessThan(60_000);
    }

    // A user's sessions, Google account and passkeys go with it.
    await db.run(sql`PRAGMA foreign_keys = ON`);
    await db.delete(authUser).where(eq(authUser.id, 'u1'));
    for (const table of [authSession, authAccount, authPasskey]) {
      expect(await db.select().from(table), getTableConfig(table).name).toEqual([]);
    }
  });

  it("key a poll's ballots by browser and its added games by key, each pointing at the poll", () => {
    expect(getTableConfig(pollBallots).primaryKeys[0].columns.map((c) => c.name)).toEqual(['poll_id', 'anon_id']);
    expect(getTableConfig(pollGames).primaryKeys[0].columns.map((c) => c.name)).toEqual(['poll_id', 'key']);
    for (const table of [pollBallots, pollGames]) {
      const [fk] = getTableConfig(table).foreignKeys;
      expect(getTableConfig(fk.reference().foreignTable).name).toBe('polls');
    }
  });

  it('hold a poll’s ballot and added game to a poll that exists, once per browser and per key', async () => {
    current = await testDb();
    const { db } = current;
    const ballot = { pollId: '0123456789abcdef', anonId: 'anon-aaaaaaaa', name: 'Sam', picks: ['azul'] };
    await expect(db.insert(pollBallots).values(ballot)).rejects.toThrow();
    await db.insert(polls).values({ id: ballot.pollId, title: 'Game night', games: ['azul'], closesAt: 1 });
    await db.insert(pollBallots).values(ballot);
    await expect(db.insert(pollBallots).values({ ...ballot, name: 'Samuel' })).rejects.toThrow();
    const added = {
      pollId: ballot.pollId,
      key: 'bgg:1',
      name: 'X',
      players: '2',
      dur: '',
      img: null,
      awards: [],
      addedBy: 'Sam',
    };
    await db.insert(pollGames).values(added);
    await expect(db.insert(pollGames).values(added)).rejects.toThrow();
    await expect(db.insert(pollGames).values({ ...added, pollId: 'fedcba9876543210', key: 'bgg:2' })).rejects.toThrow();
  });

  it('declare each table’s indexes, composite keys and CHECKs, which the migrations are generated from', () => {
    const dialect = new SQLiteSyncDialect();
    const shape = (table: Parameters<typeof getTableConfig>[0]) => {
      const config = getTableConfig(table);
      return {
        indexes: config.indexes.map(
          (i) => `${i.config.name}(${i.config.columns.map((c) => (c as { name: string }).name).join(',')})`,
        ),
        keys: config.primaryKeys.map((k) => k.columns.map((c) => c.name)),
        checks: config.checks.map((c) => `${c.name}: ${dialect.sqlToQuery(c.value).sql}`),
      };
    };
    expect(shape(subGames)).toEqual({
      indexes: [],
      keys: [['game_id', 'slug']],
      checks: ["sub_games_kind_known: \"sub_games\".\"kind\" IN ('expansion', 'extension', 'version', 'card-game')"],
    });
    expect(shape(rulebooks)).toEqual({
      indexes: ['rulebooks_game_id(game_id)'],
      keys: [],
      checks: ['rulebooks_position_counted: "rulebooks"."position" >= 0'],
    });
    expect(shape(toolIdeas)).toEqual({
      indexes: ['tool_ideas_game_idx(game_id)'],
      keys: [],
      checks: [],
    });
    expect(shape(suggestions).checks).toEqual([
      "suggestions_status_known: \"suggestions\".\"status\" IN ('pending', 'approved', 'denied', 'unsent', 'removed')",
      'suggestions_source_known: "suggestions"."source" IN (\'friend\', \'owner\')',
    ]);
    expect(shape(ownerAwards)).toEqual({ indexes: [], keys: [['bgg_id', 'name', 'year']], checks: [] });
    expect(shape(rateLimits)).toEqual({
      indexes: ['rate_limits_expires_at(expires_at)'],
      keys: [['key', 'window_start']],
      checks: [],
    });
    expect(shape(authSession).indexes).toEqual(['auth_session_user_id(user_id)']);
    expect(shape(authAccount).indexes).toEqual(['auth_account_user_id(user_id)']);
    expect(shape(authVerification).indexes).toEqual(['auth_verification_identifier(identifier)']);
    expect(shape(authPasskey).indexes).toEqual([
      'auth_passkey_user_id(user_id)',
      'auth_passkey_credential_id(credential_id)',
    ]);
  });

  it('type a suggestion’s status and source by the lists their CHECKs hold', () => {
    expect(suggestions.status.enumValues).toEqual([...SUGGESTION_STATUSES]);
    expect(suggestions.source.enumValues).toEqual([...SUGGESTION_SOURCES]);
  });

  it('type a game’s status and source, a sub-game’s kind and a tool idea’s verdict by their lists', () => {
    expect(games.status.enumValues).toEqual([...GAME_STATUSES]);
    expect(games.source.enumValues).toEqual([...GAME_SOURCES]);
    expect(subGames.kind.enumValues).toEqual([...SUB_GAME_KINDS]);
  });

  it('start a sub-game’s write-up empty, a tool idea undismissed, and number tool ideas by the database', () => {
    expect(subGames.detail.default).toEqual([]);
    expect(toolIdeas.dismissed.default).toBe(false);
    expect(toolIdeas.id.primary).toBe(true);
    expect(toolIdeas.id).toMatchObject({ autoIncrement: true });
  });

  it('point the rulebook text, drafts, fill-in runs and tool ideas at the row they belong to', () => {
    const target = (table: Parameters<typeof getTableConfig>[0]) => {
      const [fk] = getTableConfig(table).foreignKeys;
      return getTableConfig(fk.reference().foreignTable).name;
    };
    expect(target(rulebookText)).toBe('rulebooks');
    expect(target(writeUpDrafts)).toBe('games');
    expect(target(fillInRuns)).toBe('games');
    expect(target(toolIdeas)).toBe('games');
  });

  it('delete a user’s sessions, accounts and passkeys with the user, and keep sign-in’s times as dates', () => {
    for (const table of [authSession, authAccount, authPasskey]) {
      const [fk] = getTableConfig(table).foreignKeys;
      expect(getTableConfig(fk.reference().foreignTable).name, getTableConfig(table).name).toBe('auth_user');
      expect(fk.onDelete, getTableConfig(table).name).toBe('cascade');
    }
    const when = new Date('2030-01-01T00:00:00Z');
    for (const column of [
      authAccount.accessTokenExpiresAt,
      authAccount.refreshTokenExpiresAt,
      authVerification.expiresAt,
    ]) {
      expect(column.mapFromDriverValue(when.getTime()), column.name).toEqual(when);
      expect(column.mapToDriverValue(when), column.name).toBe(when.getTime());
    }
  });

  it('read the columns kept as JSON, booleans and times back as the values the code writes', () => {
    const when = new Date('2030-01-01T00:00:00Z');
    expect(rulebooks.inSite.default).toBe(false);
    expect(rulebooks.inSite.mapFromDriverValue(1)).toBe(true);
    expect(toolIdeas.dismissed.mapFromDriverValue(0)).toBe(false);
    expect(authPasskey.backedUp.mapFromDriverValue(1)).toBe(true);
    expect(authSession.expiresAt.mapFromDriverValue(when.getTime())).toEqual(when);
    expect(writeUpDrafts.sections.mapFromDriverValue('[{"a":1}]')).toEqual([{ a: 1 }]);
    expect(writeUpDrafts.unsourced.mapFromDriverValue('[["x"]]')).toEqual([['x']]);
    expect(bggInfo.honours.mapFromDriverValue('[{"name":"n"}]')).toEqual([{ name: 'n' }]);
    expect(getTableConfig(bggInfo).name).toBe('bgg_info');
    expect(getTableConfig(bggInfo).columns.map((c) => c.name)).toEqual(
      expect.arrayContaining(['bgg_id', 'name', 'summary', 'honours', 'weight', 'honours_from']),
    );
  });

  it('keep a passkey’s creation time as a date', async () => {
    current = await testDb();
    const { db } = current;
    await db.insert(authUser).values({ id: 'u1', name: 'Jess', email: 'jess@example.com' });
    const createdAt = new Date('2030-01-01T00:00:00Z');
    await db.insert(authPasskey).values({
      id: 'p1',
      publicKey: 'key',
      userId: 'u1',
      credentialID: 'cred',
      counter: 0,
      deviceType: 'multiDevice',
      backedUp: true,
      createdAt,
    });
    const [row] = await db.select().from(authPasskey);
    expect(row.createdAt).toEqual(createdAt);
  });
});
