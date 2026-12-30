// @vitest-environment node
import { throwValue } from './helpers/thrown';
import { ClaudeFailed, formatTally, newTally } from '../../eval/plan';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { fileURLToPath } from 'url';
import { askRulesAssistant } from '../../eval/ask.ts';
import type { GoldenEntry } from '../../eval/grading.ts';
import { formatUsage, main, run, usageSummary } from '../../eval/run-eval.ts';
import { openRulesText } from '../../eval/rulesDb.ts';
import { quoteProblems } from '../../eval/quotes.ts';

const judgeAnswer = vi.hoisted(() => vi.fn<(client: unknown, prompt: string) => Promise<string>>());
const anthropicOptions = vi.hoisted(() => [] as unknown[]);
const anthropicClients = vi.hoisted(() => [] as unknown[]);
const signIn = vi.hoisted(() => vi.fn<(model: string) => Promise<unknown>>());

vi.mock('fs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('fs')>()),
  existsSync: vi.fn(),
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
  appendFileSync: vi.fn(),
}));
const assembleRulesText = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<string>>());
vi.mock('../../api/_lib/rulesAssistant.ts', () => ({ RULES_ASSISTANT_MODEL: 'test-model', assembleRulesText }));
vi.mock('../../eval/ask.ts', () => ({ askRulesAssistant: vi.fn() }));
vi.mock('../../eval/quotes.ts', () => ({ quoteProblems: vi.fn() }));
vi.mock('../../eval/rulesDb.ts', () => ({ openRulesText: vi.fn() }));
vi.mock('../../eval/judge.ts', () => ({ JUDGE_MODEL: 'judge-model', judgeAnswer }));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    models = { retrieve: signIn };
    constructor(options: unknown) {
      anthropicOptions.push(options);
      anthropicClients.push(this);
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
  usage: { input: number; cacheWrite: number; cacheRead: number; output: number };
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
    error: boolean;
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
  expect((text as string).endsWith('}\n')).toBe(true);
  return JSON.parse(text as string) as Report;
}

/** The rules text the eval reads, and what closing it did. */
const READER = { texts: vi.fn(), partsOf: vi.fn() };
const close = vi.fn();

let answers: Record<string, string | Error>;
let log: MockInstance<typeof console.log>;
let error: MockInstance<typeof console.error>;

beforeEach(() => {
  vi.stubEnv('ANTHROPIC_API_KEY', 'key-from-env');
  vi.stubEnv('GITHUB_STEP_SUMMARY', '');
  answers = { ...ANSWERS };
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  vi.mocked(askRulesAssistant).mockImplementation((_client, { message }) => {
    const found = ENTRIES.find((e) => e.question === message);
    const answer = found ? answers[found.id] : new Error('unknown question');
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
  judgeAnswer.mockResolvedValue(PASS);
  assembleRulesText.mockResolvedValue('the game rulebook');
  signIn.mockResolvedValue({ id: 'judge-model' });
  vi.mocked(openRulesText).mockResolvedValue({ reader: READER, close });
  vi.mocked(quoteProblems).mockResolvedValue([]);
  files({ [DEFAULT_GOLDEN]: goldenJson(ENTRIES) });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.mocked(writeFileSync).mockReset();
  judgeAnswer.mockReset();
  signIn.mockReset();
  anthropicOptions.length = 0;
  anthropicClients.length = 0;
  close.mockReset();
  process.exitCode = undefined;
});

describe('formatUsage', () => {
  it('says what the answers used and how much of the prompt came from the cache', () => {
    expect(formatUsage({ input: 100, cacheWrite: 300, cacheRead: 600, output: 50 })).toBe(
      "Answers' tokens: 100 input, 300 cache write, 600 cache read (60% of the prompt), 50 output",
    );
    expect(formatUsage({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0 })).toContain('(0% of the prompt)');
  });
});

describe('usageSummary', () => {
  it("is the answers' total tokens and the usual line, for a job's summary page (#356)", () => {
    const usage = { input: 100, cacheWrite: 300, cacheRead: 600, output: 50 };
    expect(usageSummary(usage)).toBe(`### Rules eval tokens\n\n1,050 tokens in all. ${formatUsage(usage)}\n`);
  });
});

describe('main', () => {
  it('asks every entry once as production asks it, grades each, and writes the report', async () => {
    // 3 of 4 pass: 0.75 meets a 0.75 threshold.
    expect(await main(['--threshold', '0.75'])).toBe(0);
    expect(appendFileSync).not.toHaveBeenCalled();

    const ask = (slug: string, id: string, parts?: string[]) => ({
      slug,
      parts,
      reader: READER,
      message: `question for ${id}?`,
      onUsage: expect.any(Function) as unknown,
    });
    // Back to back, once each, with no temperature.
    expect(vi.mocked(askRulesAssistant).mock.calls.map(([, options]) => options)).toEqual([
      ask('azul', 'exact-one'),
      ask('ticket-to-ride', 'contains-one', ['europe']),
      ask('azul', 'judge-one'),
      ask('azul', 'regex-one'),
    ]);
    // Only the judge entry is judged, on the answer it got.
    expect(judgeAnswer).toHaveBeenCalledTimes(1);
    const prompt = judgeAnswer.mock.calls[0][1];
    expect(prompt).toContain('Whoever went first.');
    expect(prompt).toContain('the first player');
    // With the rulebook the assistant read, as its game and parts assembled it.
    expect(prompt).toContain('<rulebook>\nthe game rulebook\n</rulebook>');
    expect(assembleRulesText).toHaveBeenCalledOnce();
    expect(assembleRulesText).toHaveBeenCalledWith(READER, 'azul', undefined);
    // One client for answers and judge, retries off: federated sign-in can't
    // repeat.
    expect(anthropicOptions).toEqual([{ maxRetries: 0 }]);
    const [client] = anthropicClients;
    expect(vi.mocked(askRulesAssistant).mock.calls.every(([c]) => c === client)).toBe(true);
    expect(judgeAnswer.mock.calls.every(([c]) => c === client)).toBe(true);

    const report = writtenReport();
    expect(report.goldenFile).toBe('eval/golden-set.json');
    expect(report.model).toBe('test-model');
    expect(report.judge).toBe('judge-model');
    expect(report).not.toHaveProperty('runsPerEntry');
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
    expect(report.results.map(({ id, answer, passed }) => [id, answer, passed])).toEqual([
      ['exact-one', 'five (p. 2)', true],
      ['contains-one', 'You score seven points.', true],
      ['judge-one', 'Whoever went first.', true],
      ['regex-one', 'Four.', false],
    ]);
    expect(report.results[2].reason).toBe('judge: same meaning');
    expect(log).toHaveBeenCalledWith(`\nResults written to ${RESULTS_PATH}`);
    expect(report.usage).toEqual({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('3/4 passed (75.0%)'));
    expect(log).toHaveBeenCalledWith('pass');
    expect(log).toHaveBeenCalledWith('FAIL');
  });

  it('checks the golden set quotes against the rules text first, and lets the connection go after', async () => {
    await main(['--threshold', '0.75']);

    expect(quoteProblems).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: 'exact-one' })]),
      READER,
    );
    expect(close).toHaveBeenCalledOnce();
  });

  it('fails before any model call, naming each entry, when a quote is not in the rules text', async () => {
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

  it('fails when the rules text cannot be opened, without a model call', async () => {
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
    expect(report.results[0]).toMatchObject({ answer: '', passed: false, error: true });
    expect(report.results[0].reason).toContain('error: quota exceeded');
    // The judge failing keeps the answer it was asked about.
    expect(report.results[2]).toMatchObject({ answer: 'Whoever went first.', passed: false, error: true });
    expect(report.results[2].reason).toContain('judge error: the judge refused (cyber)');
    expect(report.results).toHaveLength(4);
    expect(report.summary).toMatchObject({ errored: 2 });
  });

  it('records a judge reply that is not the verdict JSON as an error, not a fail', async () => {
    judgeAnswer.mockResolvedValue('PASS, probably');

    await main(['--threshold', '0']);

    expect(writtenReport().results[2]).toMatchObject({ passed: false, error: true });
    expect(writtenReport().results[2].reason).toContain('judge error: not a verdict: "PASS, probably"');
  });

  it('reads the golden set --file names, from the current directory, and records it', async () => {
    const one = [entry({ id: 'exact-one', matchType: 'exact', expected: 'Five' })];
    files({ [resolve(process.cwd(), 'tmp/smoke.json')]: goldenJson(one) });

    expect(await main(['--file', 'tmp/smoke.json', '--threshold', '1'])).toBe(0);

    expect(askRulesAssistant).toHaveBeenCalledTimes(1);
    expect(writtenReport()).toMatchObject({ goldenFile: 'tmp/smoke.json', summary: { total: 1, threshold: 1 } });
  });

  it('fails an empty golden set, which never passes', async () => {
    files({ [DEFAULT_GOLDEN]: goldenJson([]) });

    expect(await main(['--threshold', '0'])).toBe(1);
    expect(writtenReport().summary).toMatchObject({ total: 0, ok: false });
  });

  it('fails before calling anything when there is no way to sign in to Claude', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', undefined);

    expect(await main([])).toBe(1);

    expect(error).toHaveBeenCalledWith(
      'ANTHROPIC_API_KEY (or the workload identity variables) not set. Export it or add it to .env.local at the repo root.',
    );
    expect(anthropicOptions).toEqual([]);
    expect(signIn).not.toHaveBeenCalled();
    expect(askRulesAssistant).not.toHaveBeenCalled();
    expect(writeFileSync).not.toHaveBeenCalled();
  });

  it('takes the key from .env.local when the environment has none', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', undefined);
    files({ [DEFAULT_GOLDEN]: goldenJson(ENTRIES) }, 'ANTHROPIC_API_KEY=key-from-file\n');

    await main([]);

    // The SDK reads the key from the environment the file filled in.
    expect(process.env.ANTHROPIC_API_KEY).toBe('key-from-file');
    expect(anthropicOptions).toEqual([{ maxRetries: 0 }]);
  });

  it("signs in before the first answer, by reading the judge's model, and stops with the reason when it can't", async () => {
    await main(['--threshold', '0']);
    expect(signIn).toHaveBeenCalledExactlyOnceWith('judge-model');
    expect(signIn.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(askRulesAssistant).mock.invocationCallOrder[0]);

    vi.mocked(askRulesAssistant).mockClear();
    vi.mocked(writeFileSync).mockReset();
    signIn.mockRejectedValueOnce(new Error('jti_reused'));
    expect(await main([])).toBe(1);
    expect(error).toHaveBeenCalledWith('Could not sign in to Claude (api key): jti_reused');
    expect(askRulesAssistant).not.toHaveBeenCalled();
    expect(writeFileSync).not.toHaveBeenCalled();
  });

  it('signs in by workload identity when there is no key, as in CI', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', undefined);
    vi.stubEnv('ANTHROPIC_FEDERATION_RULE_ID', 'fdrl_test');
    vi.stubEnv('ANTHROPIC_ORGANIZATION_ID', 'org-test');
    vi.stubEnv('ANTHROPIC_IDENTITY_TOKEN_FILE', '/tmp/identity.jwt');

    expect(await main(['--threshold', '0'])).toBe(0);

    expect(log).toHaveBeenCalledWith(expect.stringContaining('(signed in by workload identity)'));
    expect(anthropicOptions).toEqual([{ maxRetries: 0 }]);
    expect(judgeAnswer).toHaveBeenCalled();
  });

  it("never lets .env.local override the environment's own value", async () => {
    files({ [DEFAULT_GOLDEN]: goldenJson(ENTRIES) }, 'ANTHROPIC_API_KEY=key-from-file\n');

    await main([]);

    expect(process.env.ANTHROPIC_API_KEY).toBe('key-from-env');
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
      throwValue('disk full');
    });

    await run(['--threshold', '0']);

    expect(process.exitCode).toBe(1);
    expect(error).toHaveBeenCalledWith('disk full');
  });

  it("appends the run's tokens to the job summary when the runner names one", async () => {
    vi.stubEnv('GITHUB_STEP_SUMMARY', '/tmp/summary.md');
    expect(await main(['--threshold', '0.75'])).toBe(0);
    expect(appendFileSync).toHaveBeenCalledExactlyOnceWith('/tmp/summary.md', expect.stringContaining('tokens in all'));
  });
});

describe('main on the plan', () => {
  it('answers on the plan, signed in for when its limit is reached, and says what it spent', async () => {
    const plan = { run: vi.fn(), tally: newTally() };
    expect(await main(['--threshold', '0'], { plan })).toBe(0);
    expect(signIn).toHaveBeenCalledOnce();
    expect(vi.mocked(askRulesAssistant).mock.calls.every(([c]) => c !== anthropicClients[0])).toBe(true);
    expect(log).toHaveBeenCalledWith(`\n${formatTally(plan.tally)}`);
  });

  it('goes to the signed-in API once the plan is at its limit', async () => {
    const run = () => {
      return Promise.reject(new ClaudeFailed('claude ended with 1: usage limit', 'not json'));
    };
    const create = vi.fn(() => Promise.resolve({ content: [{ type: 'text', text: 'Five' }], stop_reason: 'end_turn' }));
    vi.mocked(askRulesAssistant).mockImplementation(async (client) => {
      Object.assign(anthropicClients[0] as object, { messages: { create } });
      await client.messages.create({ model: 'test-model', max_tokens: 1, messages: [] });
      return 'five';
    });
    expect(await main(['--threshold', '0'], { plan: { run, tally: newTally() } })).toBe(0);
    expect(create).toHaveBeenCalled();
  });

  it('runs on the plan alone with no API sign-in', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', undefined);
    expect(await main(['--threshold', '0'], { plan: { run: vi.fn(), tally: newTally() } })).toBe(0);
    expect(anthropicClients).toHaveLength(0);
  });
});
