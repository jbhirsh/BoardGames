// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { fileURLToPath } from 'url';
import { askRulesAssistant } from '../../api/_lib/rulesAssistant.ts';
import type { GoldenEntry } from '../../eval/grading.ts';
import { main, run } from '../../eval/run-eval.ts';
import { openRulesText } from '../../eval/rulesDb.ts';
import { quoteProblems } from '../../eval/quotes.ts';

const judgeAnswer = vi.hoisted(() => vi.fn<(client: unknown, prompt: string) => Promise<string>>());
const anthropicOptions = vi.hoisted(() => [] as unknown[]);

vi.mock('fs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('fs')>()),
  existsSync: vi.fn(),
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
}));
vi.mock('../../api/_lib/rulesAssistant.ts', () => ({
  RULES_ASSISTANT_MODEL: 'test-model',
  askRulesAssistant: vi.fn(),
}));
vi.mock('../../eval/quotes.ts', () => ({ quoteProblems: vi.fn() }));
vi.mock('../../eval/rulesDb.ts', () => ({ openRulesText: vi.fn() }));
vi.mock('../../eval/judge.ts', () => ({ JUDGE_MODEL: 'judge-model', judgeAnswer }));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    constructor(options: unknown) {
      anthropicOptions.push(options);
    }
  },
}));

const PASS = JSON.stringify({ verdict: 'PASS', reason: 'same meaning' });

const RESULTS_PATH = fileURLToPath(new URL('../../eval/results.json', import.meta.url));
const ENV_PATH = resolve(process.cwd(), '.env.local');

const entry = (over: Partial<GoldenEntry> & Pick<GoldenEntry, 'id' | 'matchType' | 'expected'>): GoldenEntry => ({
  game: 'azul',
  question: `question for ${over.id}?`,
  sourceQuote: '',
  ...over,
});

const ENTRIES = [
  entry({ id: 'exact-one', matchType: 'exact', expected: 'Five' }),
  entry({
    id: 'contains-one',
    matchType: 'contains',
    expected: 'seven points',
    game: 'ticket-to-ride',
    parts: ['europe'],
  }),
  entry({ id: 'judge-one', matchType: 'judge', expected: 'the first player', notes: 'any wording' }),
  entry({ id: 'regex-one', matchType: 'regex', expected: '\\b(3|three)\\b' }),
];

/** The assistant's answer to each entry, by id (a string, or an error it throws), as each test starts. */
const ANSWERS: Readonly<Record<string, string | Error>> = {
  'exact-one': 'five (p. 2)',
  'contains-one': 'You score seven points.',
  'judge-one': 'Whoever went first.',
  'regex-one': 'Four.',
};

/** The files there are: .env.local's text (when given) and each golden set's, by path. */
function files(golden: Record<string, string>, envLocal?: string) {
  vi.mocked(existsSync).mockImplementation((path) => path === ENV_PATH && envLocal !== undefined);
  vi.mocked(readFileSync).mockImplementation((path) => {
    if (path === ENV_PATH && envLocal !== undefined) return envLocal;
    const text = golden[String(path)];
    if (text === undefined) throw new Error(`ENOENT: no such file, open '${String(path)}'`);
    return text;
  });
}

const goldenJson = (entries: GoldenEntry[]) => JSON.stringify({ status: 'verified', entries });
const DEFAULT_GOLDEN = resolve(process.cwd(), 'eval/golden-set.json');

interface Report {
  generatedAt: string;
  goldenFile: string;
  model: string;
  judge: string;
  runsPerEntry: number;
  summary: {
    total: number;
    passed: number;
    failed: number;
    errored: number;
    passRate: number;
    threshold: number;
    ok: boolean;
  };
  results: {
    id: string;
    answer: string;
    passed: boolean;
    passes: number;
    runs: number;
    errors: number;
    reason: string;
    game: string;
    matchType: string;
  }[];
}

/** The report main wrote to eval/results.json. */
function writtenReport(): Report {
  expect(writeFileSync).toHaveBeenCalledTimes(1);
  const [path, text] = vi.mocked(writeFileSync).mock.calls[0];
  expect(path).toBe(RESULTS_PATH);
  expect(String(text).endsWith('}\n')).toBe(true);
  return JSON.parse(String(text)) as Report;
}

/** The rules text the eval reads, and what closing it did. */
const READER = { texts: vi.fn(), partsOf: vi.fn() };
const close = vi.fn();

let answers: Record<string, string | Error>;
let log: MockInstance<typeof console.log>;
let error: MockInstance<typeof console.error>;

beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', 'key-from-env');
  vi.stubEnv('ANTHROPIC_API_KEY', 'judge-key-from-env');
  answers = { ...ANSWERS };
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  vi.mocked(askRulesAssistant).mockImplementation(({ message }) => {
    const found = ENTRIES.find((e) => e.question === message);
    const answer = found ? answers[found.id] : new Error('unknown question');
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
  judgeAnswer.mockResolvedValue(PASS);
  vi.mocked(openRulesText).mockResolvedValue({ reader: READER, close });
  vi.mocked(quoteProblems).mockResolvedValue([]);
  files({ [DEFAULT_GOLDEN]: goldenJson(ENTRIES) });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.mocked(writeFileSync).mockReset();
  judgeAnswer.mockReset();
  anthropicOptions.length = 0;
  close.mockReset();
  process.exitCode = undefined;
});

describe('main', () => {
  it('asks every entry three times as production asks it, grades each, and writes the report', async () => {
    // 3 of 4 pass: 0.75 meets a 0.75 threshold.
    expect(await main(['--threshold', '0.75'])).toBe(0);

    const ask = (slug: string, id: string, parts?: string[]) => ({
      slug,
      parts,
      reader: READER,
      message: `question for ${id}?`,
      apiKey: 'key-from-env',
    });
    // Back to back, three of each, with no temperature.
    expect(vi.mocked(askRulesAssistant).mock.calls.map(([options]) => options)).toEqual([
      ...Array(3).fill(ask('azul', 'exact-one')),
      ...Array(3).fill(ask('ticket-to-ride', 'contains-one', ['europe'])),
      ...Array(3).fill(ask('azul', 'judge-one')),
      ...Array(3).fill(ask('azul', 'regex-one')),
    ]);
    // Only the judge entry is judged, once a run, on the answer it got; the
    // judge's client has the SDK's retries off.
    expect(judgeAnswer).toHaveBeenCalledTimes(3);
    const prompt = judgeAnswer.mock.calls[0][1];
    expect(prompt).toContain('Whoever went first.');
    expect(prompt).toContain('the first player');
    expect(anthropicOptions).toEqual([{ apiKey: 'judge-key-from-env', maxRetries: 0 }]);

    const report = writtenReport();
    expect(report.goldenFile).toBe('eval/golden-set.json');
    expect(report.model).toBe('test-model');
    expect(report.judge).toBe('judge-model');
    expect(report.runsPerEntry).toBe(3);
    expect(Number.isNaN(Date.parse(report.generatedAt))).toBe(false);
    expect(report.summary).toEqual({
      total: 4,
      passed: 3,
      failed: 1,
      errored: 0,
      passRate: 0.75,
      threshold: 0.75,
      ok: true,
    });
    expect(report.results.map(({ id, answer, passed, passes, runs }) => [id, answer, passed, passes, runs])).toEqual([
      ['exact-one', 'five (p. 2)', true, 3, 3],
      ['contains-one', 'You score seven points.', true, 3, 3],
      ['judge-one', 'Whoever went first.', true, 3, 3],
      ['regex-one', 'Four.', false, 0, 3],
    ]);
    expect(report.results[2].reason).toBe(
      'run 1: judge: same meaning; run 2: judge: same meaning; run 3: judge: same meaning',
    );
    expect(log).toHaveBeenCalledWith(`\nResults written to ${RESULTS_PATH}`);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('3/4 passed (75.0%)'));
    expect(log).toHaveBeenCalledWith('pass (3/3)');
    expect(log).toHaveBeenCalledWith('FAIL (0/3)');
  });

  it('passes an entry on two runs of three, and fails it on one', async () => {
    judgeAnswer
      .mockResolvedValueOnce(PASS)
      .mockResolvedValueOnce(JSON.stringify({ verdict: 'FAIL', reason: 'wrong' }))
      .mockResolvedValueOnce(PASS);

    await main(['--threshold', '0']);
    expect(writtenReport().results[2]).toMatchObject({ passed: true, passes: 2, runs: 3 });

    vi.mocked(writeFileSync).mockReset();
    judgeAnswer
      .mockResolvedValueOnce(PASS)
      .mockResolvedValueOnce(JSON.stringify({ verdict: 'FAIL', reason: 'wrong' }))
      .mockResolvedValueOnce(JSON.stringify({ verdict: 'FAIL', reason: 'wrong' }));
    await main(['--threshold', '0']);
    expect(writtenReport().results[2]).toMatchObject({ passed: false, passes: 1, runs: 3 });
  });

  it('checks the golden set quotes against the rules text first, and lets the connection go after', async () => {
    await main(['--threshold', '0.75']);

    expect(quoteProblems).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: 'exact-one' })]),
      READER,
    );
    expect(close).toHaveBeenCalledOnce();
  });

  it('fails before any Gemini call, naming each entry, when a quote is not in the rules text', async () => {
    vi.mocked(quoteProblems).mockResolvedValue([
      'exact-one: no rules text for azul',
      "regex-one: its quote isn't in it",
    ]);

    expect(await main([])).toBe(1);

    expect(error).toHaveBeenCalledWith(
      "The golden set's quotes are not in the rules text:\n  exact-one: no rules text for azul\n  regex-one: its quote isn't in it",
    );
    expect(askRulesAssistant).not.toHaveBeenCalled();
    expect(writeFileSync).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });

  it('fails when the rules text cannot be opened, without a Gemini call', async () => {
    vi.mocked(openRulesText).mockRejectedValue(new Error('set TURSO_DATABASE_URL'));

    await run(['--threshold', '0']);

    expect(process.exitCode).toBe(1);
    expect(error).toHaveBeenCalledWith('set TURSO_DATABASE_URL');
    expect(askRulesAssistant).not.toHaveBeenCalled();
  });

  it('fails when the pass rate is below the default threshold of 0.9, still writing the report', async () => {
    expect(await main([])).toBe(1);

    expect(writtenReport().summary).toMatchObject({ passRate: 0.75, threshold: 0.9, ok: false });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('FAIL'));
  });

  it('passes at the default threshold when every answer passes', async () => {
    answers['regex-one'] = 'Three.';

    expect(await main([])).toBe(0);

    expect(writtenReport().summary).toMatchObject({ passed: 4, ok: true });
  });

  it('records an entry the assistant or the judge errors on as an error, not a fail, and carries on', async () => {
    answers['exact-one'] = new Error('quota exceeded');
    judgeAnswer.mockRejectedValue(new Error('the judge refused (cyber)'));

    expect(await main(['--threshold', '0'])).toBe(0);

    const report = writtenReport();
    expect(report.results[0]).toMatchObject({ answer: '', passed: false, errors: 3 });
    expect(report.results[0].reason).toContain('run 1: error: quota exceeded');
    // The judge failing keeps the answer it was asked about.
    expect(report.results[2]).toMatchObject({ answer: 'Whoever went first.', passed: false, errors: 3 });
    expect(report.results[2].reason).toContain('judge error: the judge refused (cyber)');
    expect(report.results).toHaveLength(4);
    expect(report.summary).toMatchObject({ errored: 2 });
  });

  it('records a judge reply that is not the verdict JSON as an error, not a fail', async () => {
    judgeAnswer.mockResolvedValue('PASS, probably');

    await main(['--threshold', '0']);

    expect(writtenReport().results[2]).toMatchObject({ passed: false, errors: 3 });
    expect(writtenReport().results[2].reason).toContain('judge error: not a verdict: "PASS, probably"');
  });

  it('reads the golden set --file names, from the current directory, and records it', async () => {
    const one = [entry({ id: 'exact-one', matchType: 'exact', expected: 'Five' })];
    files({ [resolve(process.cwd(), 'tmp/smoke.json')]: goldenJson(one) });

    expect(await main(['--file', 'tmp/smoke.json', '--threshold', '1'])).toBe(0);

    expect(askRulesAssistant).toHaveBeenCalledTimes(3);
    expect(writtenReport()).toMatchObject({ goldenFile: 'tmp/smoke.json', summary: { total: 1, threshold: 1 } });
  });

  it('fails an empty golden set, which never passes', async () => {
    files({ [DEFAULT_GOLDEN]: goldenJson([]) });

    expect(await main(['--threshold', '0'])).toBe(1);
    expect(writtenReport().summary).toMatchObject({ total: 0, ok: false });
  });

  it('fails before calling anything when a key is not set anywhere, naming each missing one', async () => {
    for (const [unset, named] of [
      [['GEMINI_API_KEY'], 'GEMINI_API_KEY'],
      [['ANTHROPIC_API_KEY'], 'ANTHROPIC_API_KEY'],
      [['GEMINI_API_KEY', 'ANTHROPIC_API_KEY'], 'GEMINI_API_KEY and ANTHROPIC_API_KEY'],
    ] as const) {
      vi.stubEnv('GEMINI_API_KEY', 'key-from-env');
      vi.stubEnv('ANTHROPIC_API_KEY', 'judge-key-from-env');
      for (const name of unset) vi.stubEnv(name, undefined);

      expect(await main([])).toBe(1);

      expect(error).toHaveBeenLastCalledWith(`${named} not set. Export it or add it to .env.local at the repo root.`);
    }
    expect(askRulesAssistant).not.toHaveBeenCalled();
    expect(writeFileSync).not.toHaveBeenCalled();
  });

  it('takes the key from .env.local when the environment has none', async () => {
    vi.stubEnv('GEMINI_API_KEY', undefined);
    vi.stubEnv('ANTHROPIC_API_KEY', undefined);
    files(
      { [DEFAULT_GOLDEN]: goldenJson(ENTRIES) },
      'GEMINI_API_KEY=key-from-file\nANTHROPIC_API_KEY=judge-key-from-file\n',
    );

    await main([]);

    expect(vi.mocked(askRulesAssistant).mock.calls[0][0].apiKey).toBe('key-from-file');
    expect(anthropicOptions).toEqual([{ apiKey: 'judge-key-from-file', maxRetries: 0 }]);
  });

  it("never lets .env.local override the environment's own value", async () => {
    files({ [DEFAULT_GOLDEN]: goldenJson(ENTRIES) }, 'GEMINI_API_KEY=key-from-file\n');

    await main([]);

    expect(vi.mocked(askRulesAssistant).mock.calls[0][0].apiKey).toBe('key-from-env');
  });

  it('fails, naming the file, when the golden set is missing or invalid', async () => {
    files({});
    expect(await main([])).toBe(1);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining(`Failed to load golden set from ${DEFAULT_GOLDEN}: ENOENT`),
    );

    files({ [DEFAULT_GOLDEN]: JSON.stringify({ status: 'draft' }) });
    expect(await main([])).toBe(1);
    expect(error).toHaveBeenCalledWith(
      `Failed to load golden set from ${DEFAULT_GOLDEN}: golden set "entries" must be an array`,
    );
    expect(askRulesAssistant).not.toHaveBeenCalled();
    expect(writeFileSync).not.toHaveBeenCalled();
  });
});

describe('run', () => {
  it("sets the exit code to the eval's", async () => {
    await run(['--threshold', '0.75']);
    expect(process.exitCode).toBe(0);

    await run([]);
    expect(process.exitCode).toBe(1);
  });

  it('prints the error and exits 1 when the arguments are bad', async () => {
    await run(['--threshold', 'high']);

    expect(process.exitCode).toBe(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('between 0 and 1'));
    expect(askRulesAssistant).not.toHaveBeenCalled();
  });

  it('prints a thrown non-Error as it is', async () => {
    vi.mocked(writeFileSync).mockImplementation(() => {
      throw 'disk full';
    });

    await run(['--threshold', '0']);

    expect(process.exitCode).toBe(1);
    expect(error).toHaveBeenCalledWith('disk full');
  });
});
