// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import seed from '../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../api/_db/collectionRules.ts';
import { games, rulebooks, rulebookText, toolIdeas } from '../api/_db/schema.ts';
import { parseJobs, RESULT_PREFIX } from '../api/_lib/github.ts';
import type { ToolSource } from '../api/_lib/toolIdeas.ts';
import type { DraftReply } from '../api/_lib/writeUp.ts';
import { importCollection } from '../src/__tests__/helpers/importCollection.ts';
import { curated, seed as seedRows } from '../src/__tests__/helpers/rows.ts';
import { testDb, type TestDb } from '../src/__tests__/helpers/testDb.ts';
import { recordEnvironment } from './db.ts';
import { gameIssues, NOTHING_LINE, run, suggestedLine, suggestTools } from './fill-in-tools.ts';

// The fill-in run's tools job over a migrated test database and a fake model:
// what it saves, the line it ends with for each way a request can come out,
// what it reads of the repository's issues, and that the id it is given is
// checked.

const COLLECTION = seed.collection as CollectionGame[];
const IDEA = {
  name: 'Factory counter',
  does: 'Counts the tiles left in each factory as they are drafted.',
  how: 'A page with a row of counters kept on the device.',
  possible: 'yes',
  why: 'Tracking what is left is the heart of the game.',
};
const reply = (ideas: unknown[] = [IDEA], over: Partial<DraftReply> = {}): DraftReply => ({
  text: JSON.stringify({ ideas }),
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
  vi.fn<(source: ToolSource, timeoutMs: number) => Promise<DraftReply>>(async () => answer());
const issues = (found = [] as { number: number; open: boolean; title: string }[]) => vi.fn(async () => found);
const saved = () => db.db.select().from(toolIdeas);

describe('suggestTools', () => {
  it('asks from the game’s sources, what the site has, the issues about it and the ideas seen, and saves what it gets', async () => {
    await db.db.insert(toolIdeas).values({
      gameId: 'azul',
      name: 'Old idea',
      does: 'x',
      how: 'x',
      possible: 'yes',
      why: 'x',
      dismissed: true,
      createdAt: 1,
    });
    const model = ask();
    const found = [{ number: 12, open: true, title: 'Azul score pad' }];
    const lookup = issues(found);
    const outcome = await suggestTools({ db: db.db, ask: model, issues: lookup, now: () => 9000 }, 'azul');
    expect(outcome).toEqual({ ok: true, line: 'Suggested: 1 tool' });
    const azul = COLLECTION.find((g) => g.id === 'azul')!;
    expect(lookup).toHaveBeenCalledWith('Azul');
    expect(model.mock.calls[0][0]).toEqual({
      name: 'Azul',
      players: azul.players,
      dur: azul.dur,
      description: azul.description,
      rulebooks: ['[Page 1]\nAzul: draft tiles from the factories.'],
      have: ['a rules page', 'the rules chat, answering from its rulebook', 'a random picker over the collection'],
      seen: ['Old idea'],
      issues: found,
    });
    expect((await saved()).filter((row) => !row.dismissed)).toEqual([
      { id: 2, gameId: 'azul', ...IDEA, dismissed: false, createdAt: 9000 },
    ]);
  });

  it('says so, and saves nothing, when Claude finds nothing worth a tool', async () => {
    expect(await suggestTools({ db: db.db, ask: ask(async () => reply([])), issues: issues() }, 'azul')).toEqual({
      ok: true,
      line: NOTHING_LINE,
    });
    expect(await saved()).toEqual([]);
  });

  it('drops an idea that is not possible, or was given before, and counts only what is saved', async () => {
    const outcome = await suggestTools(
      {
        db: db.db,
        ask: ask(async () => reply([IDEA, { ...IDEA, name: 'Not at all', possible: 'no' }])),
        issues: issues(),
      },
      'azul',
    );
    expect(outcome.line).toBe('Suggested: 1 tool');
    expect((await saved()).map((row) => row.name)).toEqual(['Factory counter']);
  });

  it('refuses a game with neither a rulebook nor a description, in words, without asking the model', async () => {
    await db.db.update(games).set({ description: ' ' }).where(eq(games.id, 'catan'));
    await db.db.delete(rulebooks).where(eq(rulebooks.gameId, 'catan'));
    const model = ask();
    expect(await suggestTools({ db: db.db, ask: model, issues: issues() }, 'catan')).toEqual({
      ok: false,
      line: 'No ideas: the game has neither a rulebook nor a description.',
    });
    expect(model).not.toHaveBeenCalled();
  });

  it.each([
    [
      'the spend cap',
      () => Promise.reject(Object.assign(new Error('cap'), { type: 'billing_error' })),
      "No ideas: Claude's spend cap is reached.",
    ],
    ['a decline', () => Promise.resolve(reply([], { stop: 'refusal' })), 'No ideas: Claude declined.'],
    [
      'an answer cut off',
      () => Promise.resolve(reply([], { stop: 'max_tokens' })),
      "No ideas: Claude's answer couldn't be used (it stopped early (max_tokens)).",
    ],
  ])('ends in one line, and saves nothing, for %s', async (_, answer, line) => {
    expect(await suggestTools({ db: db.db, ask: ask(answer), issues: issues() }, 'azul')).toEqual({ ok: false, line });
    expect(await saved()).toEqual([]);
  });

  it('refuses a game that is not on Coming Soon or the shelf, or not there', async () => {
    const model = ask();
    expect((await suggestTools({ db: db.db, ask: model, issues: issues() }, 'seti')).line).toBe(
      "No ideas: the game isn't on Coming Soon or the shelf.",
    );
    expect((await suggestTools({ db: db.db, ask: model, issues: issues() }, 'no-such')).line).toBe(
      'No ideas: the game is no longer on the site.',
    );
    expect(model).not.toHaveBeenCalled();
  });

  it('saves nothing when the game is taken off the shelf while Claude answers', async () => {
    const model = ask(async () => {
      await db.db.update(games).set({ status: 'removed' }).where(eq(games.id, 'azul'));
      return reply();
    });
    expect(await suggestTools({ db: db.db, ask: model, issues: issues() }, 'azul')).toEqual({
      ok: false,
      line: 'No ideas: the game was moved or removed while they were suggested.',
    });
    expect(await saved()).toEqual([]);
  });

  it('throws what it did not expect, for the log, as when the issues cannot be read', async () => {
    const lookup = vi.fn(async () => Promise.reject(new Error('GitHub down')));
    await expect(suggestTools({ db: db.db, ask: ask(), issues: lookup }, 'azul')).rejects.toThrow('GitHub down');
  });
});

describe('suggestedLine', () => {
  it('counts the tools', () => {
    expect(suggestedLine(3)).toBe('Suggested: 3 tools');
    expect(suggestedLine(1)).toBe('Suggested: 1 tool');
  });
});

describe('gameIssues', () => {
  const env = { GITHUB_REPOSITORY: 'jbhirsh/BoardGames', GITHUB_TOKEN: 't', GITHUB_API_URL: 'https://gh.test' };
  const page = (items: unknown[]) => Response.json(items);

  it('keeps the issues, not the pull requests, that name the game in their title or body, newest first, as the repository gave them', async () => {
    const fetchFn = vi.fn(async () =>
      page([
        { number: 5, state: 'open', title: 'Azul score pad', body: '' },
        { number: 4, state: 'closed', title: 'A timer', body: 'For Azul, please' },
        { number: 3, state: 'open', title: 'Azul fix', pull_request: {}, body: '' },
        { number: 2, state: 'open', title: 'Azulejo tiles', body: 'unrelated' },
        { number: 1, state: 'open', title: 'Dark mode', body: null },
        { number: 'x', state: 'open', title: 'bad' },
      ]),
    );
    expect(await gameIssues(env, 'Azul', fetchFn)).toEqual([
      { number: 5, open: true, title: 'Azul score pad' },
      { number: 4, open: false, title: 'A timer' },
    ]);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://gh.test/repos/jbhirsh/BoardGames/issues?state=all&per_page=100&page=1');
    expect(init.headers).toMatchObject({ authorization: 'Bearer t' });
  });

  it('reads on while a page is full, and treats a name as text, not a pattern', async () => {
    const full = Array.from({ length: 100 }, (_, i) => ({ number: i + 2, state: 'open', title: 'x', body: '' }));
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(page(full))
      .mockResolvedValueOnce(page([{ number: 1, state: 'open', title: 'Tools for A.B (2nd ed.)', body: '' }]));
    expect(await gameIssues(env, 'A.B (2nd ed.)', fetchFn)).toEqual([
      { number: 1, open: true, title: 'Tools for A.B (2nd ed.)' },
    ]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('throws when GitHub does not answer as documented, rather than suggest what was already filed', async () => {
    await expect(gameIssues(env, 'Azul', async () => new Response('no', { status: 403 }))).rejects.toThrow('403');
    await expect(gameIssues(env, 'Azul', async () => Response.json({ message: 'x' }))).rejects.toThrow('list');
    await expect(gameIssues({ ...env, GITHUB_TOKEN: undefined }, 'Azul')).rejects.toThrow('GITHUB_TOKEN');
  });
});

describe('run', () => {
  let folder: string;
  let output: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'fill-in-tools-'));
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
  const deps =
    (model = ask()) =>
    (database: typeof db.db) => ({ db: database, ask: model, issues: issues() });

  it('writes the result line to the step’s output, which the site reads as the job’s result step', async () => {
    expect(await run(await env(), ['azul'], deps())).toBe(0);
    expect(summary()).toBe('summary=Suggested: 1 tool\n');
    const line = summary().slice('summary='.length).trim();
    expect(
      parseJobs({
        jobs: [
          {
            name: 'suggest tool ideas',
            status: 'completed',
            conclusion: 'success',
            steps: [{ name: 'Suggest tools' }, { name: `${RESULT_PREFIX}${line}` }],
          },
        ],
      }),
    ).toEqual([{ name: 'suggest tool ideas', state: 'succeeded', summary: 'Suggested: 1 tool' }]);
  });

  it('exits 0 with nothing to suggest and with a refusal, saying why', async () => {
    expect(await run(await env(), ['azul'], deps(ask(async () => reply([]))))).toBe(0);
    expect(summary()).toBe(`summary=${NOTHING_LINE}\n`);
    rmSync(output);
    expect(await run(await env(), ['azul'], deps(ask(async () => reply([], { stop: 'refusal' }))))).toBe(0);
    expect(summary()).toBe('summary=No ideas: Claude declined.\n');
  });

  it.each([[[]], [['a', 'b']], [['Not A Slug']], [['../x']], [['']]])(
    'refuses the id %j, touching nothing',
    async (args) => {
      const model = ask();
      expect(await run(await env(), args, deps(model))).toBe(1);
      expect(summary()).toBe("summary=No ideas: that isn't a game id.\n");
      expect(model).not.toHaveBeenCalled();
      expect(await saved()).toEqual([]);
    },
  );

  it('says the job failed, and throws for the log, on anything unexpected', async () => {
    await expect(run(await env(), ['azul'], deps(ask(() => Promise.reject(new Error('boom')))))).rejects.toThrow(
      'boom',
    );
    expect(summary()).toBe("summary=The tools job failed before it could suggest: see the run's log.\n");
  });

  it('refuses a database that does not record production', async () => {
    const wrong = { GITHUB_OUTPUT: output, TURSO_URL: `file:${db.path}`, TURSO_TOKEN: 'token' };
    await recordEnvironment(db.db, 'preview');
    await expect(run(wrong, ['azul'], deps())).rejects.toThrow(/preview/);
    expect(await saved()).toEqual([]);
  });
});
