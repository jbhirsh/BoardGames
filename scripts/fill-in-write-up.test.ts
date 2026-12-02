// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import seed from '../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../api/_db/collectionRules.ts';
import { games, rulebooks, rulebookText, writeUpDrafts } from '../api/_db/schema.ts';
import { parseJobs, RESULT_PREFIX } from '../api/_lib/github.ts';
import type { DraftReply, WriteUpSource } from '../api/_lib/writeUp.ts';
import { importCollection } from '../src/__tests__/helpers/importCollection.ts';
import { curated, seed as seedRows } from '../src/__tests__/helpers/rows.ts';
import { testDb, type TestDb } from '../src/__tests__/helpers/testDb.ts';
import { recordEnvironment } from './db.ts';
import { draftedLine, draftGame, run } from './fill-in-write-up.ts';

// The fill-in run's write-up job over a migrated test database and a fake
// model: what it saves, the line it ends with for each way a draft can come
// out, and that the id it is given is checked.

const COLLECTION = seed.collection as CollectionGame[];
const SECTIONS = [
  { heading: 'The Draft', body: 'Take every tile of one colour from a factory, in 2018 style.' },
  { heading: 'The Wall', body: 'Fill your rows before the round ends.' },
];
const reply = (over: Partial<DraftReply> = {}): DraftReply => ({
  text: JSON.stringify({ sections: SECTIONS }),
  stop: 'end_turn',
  refusal: null,
  ...over,
});

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
  await importCollection(db.db, COLLECTION);
  await seedRows(db.db, { gameRows: [curated()] });
  await db.db.insert(rulebookText).values({ key: 'azul', text: '[Page 1]\nAzul: draft tiles from the factories.' });
});
afterEach(() => db.close());

const ask = (answer: () => Promise<DraftReply> = async () => reply()) =>
  vi.fn<(source: WriteUpSource, timeoutMs: number) => Promise<DraftReply>>(async () => answer());
const drafts = () => db.db.select().from(writeUpDrafts);

describe('draftGame', () => {
  it('drafts from the game’s row, rulebook text and description, and saves the draft as the site does', async () => {
    const model = ask();
    const outcome = await draftGame({ db: db.db, ask: model, now: () => 7000 }, 'azul');
    expect(outcome).toEqual({ ok: true, line: 'Drafted: 2 sections, 1 to check' });
    const azul = COLLECTION.find((g) => g.id === 'azul')!;
    expect(model.mock.calls[0][0]).toEqual({
      name: 'Azul',
      players: azul.players,
      dur: azul.dur,
      description: azul.description,
      rulebooks: ['[Page 1]\nAzul: draft tiles from the factories.'],
    });
    expect(await drafts()).toEqual([
      { gameId: 'azul', sections: SECTIONS, unsourced: [['2018'], []], createdAt: 7000 },
    ]);
  });

  it('replaces an earlier draft, and says nothing to check when there is nothing', async () => {
    await draftGame({ db: db.db, ask: ask() }, 'azul');
    const again = [{ heading: 'Again', body: 'A second go.' }];
    const outcome = await draftGame(
      { db: db.db, ask: ask(async () => reply({ text: JSON.stringify({ sections: again }) })) },
      'azul',
    );
    expect(outcome.line).toBe('Drafted: 1 section');
    expect((await drafts()).map((d) => d.sections)).toEqual([again]);
  });

  it('refuses a game with neither a rulebook nor a description, in words, without asking the model', async () => {
    await db.db.update(games).set({ description: ' ' }).where(eq(games.id, 'catan'));
    await db.db.delete(rulebooks).where(eq(rulebooks.gameId, 'catan'));
    const model = ask();
    expect(await draftGame({ db: db.db, ask: model }, 'catan')).toEqual({
      ok: false,
      line: 'No draft: the game has neither a rulebook nor a description.',
    });
    expect(model).not.toHaveBeenCalled();
    expect(await drafts()).toEqual([]);
  });

  it.each([
    [
      'the spend cap',
      () => Promise.reject(Object.assign(new Error('cap'), { type: 'billing_error' })),
      "No draft: Claude's spend cap is reached.",
    ],
    [
      'a timeout',
      () => Promise.reject(Object.assign(new Error('slow'), { name: 'APIConnectionTimeoutError' })),
      'No draft: Claude took too long.',
    ],
    ['a decline', () => Promise.resolve(reply({ stop: 'refusal' })), 'No draft: Claude declined to write one.'],
    [
      'an answer cut off',
      () => Promise.resolve(reply({ stop: 'max_tokens' })),
      "No draft: Claude's answer couldn't be used (it stopped early (max_tokens)).",
    ],
  ])('ends in one line, and saves nothing, for %s', async (_, answer, line) => {
    expect(await draftGame({ db: db.db, ask: ask(answer) }, 'azul')).toEqual({ ok: false, line });
    expect(await drafts()).toEqual([]);
  });

  it('refuses a game that is not on Coming Soon or the shelf, or not there', async () => {
    const model = ask();
    expect((await draftGame({ db: db.db, ask: model }, 'seti')).line).toBe(
      "No draft: the game isn't on Coming Soon or the shelf.",
    );
    expect((await draftGame({ db: db.db, ask: model }, 'no-such')).line).toBe(
      'No draft: the game is no longer on the site.',
    );
    expect(model).not.toHaveBeenCalled();
  });

  it('saves nothing when the game is taken off the shelf while Claude drafts', async () => {
    const model = ask(async () => {
      await db.db.update(games).set({ status: 'removed' }).where(eq(games.id, 'azul'));
      return reply();
    });
    expect(await draftGame({ db: db.db, ask: model }, 'azul')).toEqual({
      ok: false,
      line: 'No draft: the game was moved or removed while it was drafted.',
    });
    expect(await drafts()).toEqual([]);
  });

  it('throws what it did not expect, for the log', async () => {
    await expect(
      draftGame(
        {
          db: db.db,
          ask: ask(() => Promise.reject(new Error('boom'))),
        },
        'azul',
      ),
    ).rejects.toThrow('boom');
  });
});

describe('draftedLine', () => {
  it('counts sections and what to check', () => {
    expect(draftedLine(3, 2)).toBe('Drafted: 3 sections, 2 to check');
    expect(draftedLine(1, 0)).toBe('Drafted: 1 section');
  });
});

describe('run', () => {
  let folder: string;
  let output: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'fill-in-'));
    output = join(folder, 'output');
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  /** The production database the job opens: this test's file, recorded as production. */
  async function env() {
    await recordEnvironment(db.db, 'production');
    return { GITHUB_OUTPUT: output, TURSO_URL: `file:${db.path}`, TURSO_TOKEN: 'token' };
  }
  const summary = () => readFileSync(output, 'utf8');

  it('writes the result line to the step’s output, which the site reads as the job’s result step', async () => {
    const code = await run(await env(), ['azul'], (database) => ({ db: database, ask: ask() }));
    expect(code).toBe(0);
    expect(summary()).toBe('summary=Drafted: 2 sections, 1 to check\n');
    // The workflow names its last step from that output; the site reads it back.
    const line = summary().slice('summary='.length).trim();
    expect(
      parseJobs({
        jobs: [
          {
            name: 'draft the write-up',
            status: 'completed',
            conclusion: 'success',
            steps: [{ name: 'Draft the write-up' }, { name: `${RESULT_PREFIX}${line}` }],
          },
        ],
      }),
    ).toEqual([{ name: 'draft the write-up', state: 'succeeded', summary: 'Drafted: 2 sections, 1 to check' }]);
  });

  it('exits 1, with the refusal in words, when no draft was made', async () => {
    const code = await run(await env(), ['azul'], (database) => ({
      db: database,
      ask: ask(() => Promise.resolve(reply({ stop: 'refusal' }))),
    }));
    expect(code).toBe(1);
    expect(summary()).toBe('summary=No draft: Claude declined to write one.\n');
  });

  it.each([[[]], [['a', 'b']], [['Not A Slug']], [['../x']], [['']]])(
    'refuses the id %j, touching nothing',
    async (args) => {
      const model = ask();
      expect(await run(await env(), args, (database) => ({ db: database, ask: model }))).toBe(1);
      expect(summary()).toBe("summary=No draft: that isn't a game id.\n");
      expect(model).not.toHaveBeenCalled();
      expect(await drafts()).toEqual([]);
    },
  );

  it('says the job failed, and throws for the log, on anything unexpected', async () => {
    await expect(
      run(await env(), ['azul'], (database) => ({ db: database, ask: ask(() => Promise.reject(new Error('boom'))) })),
    ).rejects.toThrow('boom');
    expect(summary()).toBe("summary=The draft job failed before it could draft: see the run's log.\n");
  });

  it('refuses a database that does not record production', async () => {
    const wrong = { GITHUB_OUTPUT: output, TURSO_URL: `file:${db.path}`, TURSO_TOKEN: 'token' };
    await recordEnvironment(db.db, 'preview');
    await expect(run(wrong, ['azul'], (database) => ({ db: database, ask: ask() }))).rejects.toThrow(/preview/);
    expect(await drafts()).toEqual([]);
  });
});
