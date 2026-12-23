// @vitest-environment node
import { formatTally, newTally, type Plan } from '../../eval/plan';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { RulesTextReader } from '../../api/_lib/rulesAssistant';
import { haveFor, SITE_TOOLS, type ToolSource } from '../../api/_lib/toolIdeas';
import {
  buildJudgePrompt,
  formatScorecard,
  passes,
  readVerdict,
  summarize,
  type GameResult,
  type Verdict,
} from '../../eval/tools/grading';
import { EVAL_GAMES, main } from '../../eval/tools/run';
import { JUDGE_MODEL } from '../../eval/judge';

const SOUND = { name: 'Factory counter', useful: true, buildable: true, repeats: false, reason: 'fine' };
const GOOD: Verdict = { tools: [SOUND], nothingRight: false, reason: 'fine' };
const IDEA = {
  name: 'Factory counter',
  does: 'Counts the tiles left in each factory.',
  how: 'A row of counters kept on the device.',
  why: 'Tracking what is left is the heart of the game.',
};
const result = (over: Partial<GameResult> = {}): GameResult => ({
  game: 'azul',
  ms: 1000,
  ideas: [IDEA],
  dropped: [],
  verdict: GOOD,
  error: null,
  ...over,
});
const none = (nothingRight: boolean) => result({ ideas: [], verdict: { tools: [], nothingRight, reason: 'x' } });
const SOURCE: ToolSource = {
  name: 'Azul',
  players: '2–4',
  dur: '30–45 min',
  description: 'Tile drafting.',
  rulebooks: ['Draft tiles.'],
  have: haveFor('azul', true),
  seen: [],
  issues: [],
};

describe('the games', () => {
  it('are ten collection games, three with a score pad the site already has', () => {
    expect(EVAL_GAMES).toHaveLength(10);
    for (const id of EVAL_GAMES) expect(seed.collection.some((g) => g.id === id)).toBe(true);
    expect(EVAL_GAMES.filter((id) => haveFor(id, true).length > 3)).toEqual([
      '7-wonders',
      'ticket-to-ride',
      'dominion',
    ]);
  });
});

describe('readVerdict', () => {
  it('reads a verdict, and nothing else', () => {
    expect(readVerdict(JSON.stringify(GOOD))).toEqual(GOOD);
    expect(readVerdict('{"tools":[{"name":"x"}],"nothingRight":false,"reason":""}')).toBeNull();
    expect(readVerdict('not json')).toBeNull();
  });
});

describe('buildJudgePrompt', () => {
  it('gives the request, what the site can do and has, and the tools suggested', () => {
    const prompt = buildJudgePrompt(SOURCE, [IDEA]);
    expect(prompt).toContain('<request>\nGame: Azul');
    expect(prompt).toContain(`<site>\n${SITE_TOOLS}`);
    expect(prompt).toContain('This game already has: a rules page; the rules chat, answering from its rulebook;');
    expect(prompt).toContain(
      '1. Factory counter\n   Does: Counts the tiles left in each factory.\n   How: A row of counters kept on the device.',
    );
  });

  it('says when nothing was suggested', () => {
    expect(buildJudgePrompt(SOURCE, [])).toContain('None: the suggester found nothing worth a tool.');
  });
});

describe('passes', () => {
  it('needs every tool useful, buildable and new, or none where none was right', () => {
    expect(passes(result())).toBe(true);
    for (const flaw of [{ useful: false }, { buildable: false }, { repeats: true }]) {
      expect(passes(result({ verdict: { ...GOOD, tools: [{ ...SOUND, ...flaw }] } }))).toBe(false);
    }
    expect(passes(none(true))).toBe(true);
    expect(passes(none(false))).toBe(false);
    expect(passes(result({ verdict: { ...GOOD, tools: [] } }))).toBe(false);
    expect(passes(result({ error: 'x' }))).toBe(false);
    expect(passes(result({ verdict: null }))).toBe(false);
  });
});

describe('summarize', () => {
  it('passes when every game passes, and reports the tools, the empty games and the latency', () => {
    const results = [result(), result({ ms: 3000 }), none(true)];
    expect(summarize(results)).toEqual({
      games: 3,
      errors: 0,
      passed: 3,
      items: 3,
      soundItems: 3,
      tools: 2,
      soundTools: 2,
      empty: 1,
      rightlyEmpty: 1,
      latency: { p50: 1000, p95: 3000, max: 3000 },
      ok: true,
    });
  });

  it('passes with 8 of 10 games passing, and fails with 7, on an error, and on no games', () => {
    const bad = result({ verdict: { ...GOOD, tools: [{ ...SOUND, useful: false }] } });
    const run = (fails: number) => Array.from({ length: 10 }, (_, i) => (i < fails ? bad : result()));
    expect(summarize(run(2)).ok).toBe(true);
    expect(summarize(run(3)).ok).toBe(false);
    expect(summarize([...run(0).slice(1), result({ error: 'boom', verdict: null })])).toMatchObject({
      errors: 1,
      ok: false,
    });
    expect(summarize([])).toMatchObject({ games: 0, ok: false });
  });
});

describe('the gate', () => {
  const twoTools = (badIndex: number | null, game = 'azul') => {
    const tools = [SOUND, SOUND].map((t, i) => (i === badIndex ? { ...t, useful: false } : t));
    return result({ game, ideas: [IDEA, IDEA], verdict: { ...GOOD, tools } });
  };

  it('counts tools, not games: one unsound tool in ten games of two is 19 of 20 sound', () => {
    const results = [twoTools(1), ...Array.from({ length: 9 }, () => twoTools(null))];
    expect(summarize(results)).toMatchObject({ passed: 9, items: 20, soundItems: 19, ok: true });
  });

  it('passes at 16 of 20 sound tools, fails at 15', () => {
    const run = (bad: number) => Array.from({ length: 10 }, (_, i) => twoTools(i < bad ? 0 : null));
    expect(summarize(run(4)).ok).toBe(true);
    expect(summarize(run(5)).ok).toBe(false);
  });

  it('counts a game with no tool as one item, and a tool the judge skipped as unsound', () => {
    const skipped = result({ ideas: [IDEA, IDEA], verdict: GOOD });
    expect(summarize([skipped, none(true), none(false)])).toMatchObject({ items: 4, soundItems: 2, ok: false });
  });
});

describe('formatScorecard', () => {
  it('says how each game went, then the totals', () => {
    const bad = result({
      game: '7-wonders',
      verdict: { ...GOOD, tools: [{ ...SOUND, repeats: true, reason: 'the site has a score pad' }] },
    });
    const results = [result(), bad, none(false), result({ game: 'catan', error: 'boom', verdict: null })];
    const card = formatScorecard(summarize(results), results);
    expect(card).toContain('azul: pass, "Factory counter" sound');
    expect(card).toContain('7-wonders: FAIL, "Factory counter" UNSOUND "the site has a score pad"');
    expect(card).toContain('azul: FAIL, no tools (WRONGLY)');
    expect(card).toContain('catan: ERROR boom');
    expect(card).toContain('Items sound: 1/3 (the gate: 80%); games passing: 1/4 (1 errors)');
    expect(card.endsWith('FAIL')).toBe(true);
  });
});

describe('main', () => {
  const reader: RulesTextReader = {
    texts: async (keys) => new Map(keys.map((k) => [k, `rules of ${k}`])),
    partsOf: async () => [],
  };
  const close = vi.fn();
  const answerText = JSON.stringify({ ideas: [IDEA] });

  let asked: Mock<(params: { messages: { content: string }[] }) => Promise<unknown>>;
  let judged: Mock<(params: unknown) => Promise<unknown>>;
  let retrieve: Mock<(model: string) => Promise<unknown>>;
  let written: string[];
  const run = (argv: string[] = [], plan?: Plan) =>
    main(argv, {
      plan,
      openRulesText: async () => ({ reader, close }),
      claude: () =>
        ({
          models: { retrieve },
          messages: { create: asked },
          beta: { messages: { create: judged } },
        }) as unknown as Anthropic,
      writeResults: (json) => written.push(json),
    });

  beforeEach(() => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    asked = vi.fn(async () => ({
      content: [{ type: 'text', text: answerText }],
      stop_reason: 'end_turn',
      stop_details: null,
    }));
    judged = vi.fn(async () => ({ content: [{ type: 'text', text: JSON.stringify(GOOD) }], stop_reason: 'end_turn' }));
    retrieve = vi.fn(async () => ({}));
    written = [];
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('asks about and judges every game, writes the results and passes', async () => {
    expect(await run()).toBe(0);
    expect(retrieve).toHaveBeenCalledWith(JUDGE_MODEL);
    expect(asked).toHaveBeenCalledTimes(10);
    expect(judged).toHaveBeenCalledTimes(10);
    expect(close).toHaveBeenCalled();
    const report = JSON.parse(written[0]) as { summary: { ok: boolean }; results: GameResult[] };
    expect(report.summary.ok).toBe(true);
    expect(report.results[0].ideas).toEqual([IDEA]);
  });

  it("gives the model each game's rulebooks, description and tools the site has, as the job does", async () => {
    await run();
    const wonders = asked.mock.calls.find(([params]) => params.messages[0].content.includes('Game: 7 Wonders'))!;
    const prompt = wonders[0].messages[0].content;
    expect(prompt).toContain('<rulebook n="1" of="');
    expect(prompt).toContain('- a score pad (a player at a time, then a sheet)');
    expect(prompt).toContain('<issues>\nNone mention this game.\n</issues>');
    expect(prompt).toContain('<seen>\nNone yet.\n</seen>');
  });

  it('fails on three games with an unsound tool, a refusal, an unusable answer or a judge with no verdict', async () => {
    const unsound = {
      content: [{ type: 'text', text: JSON.stringify({ ...GOOD, tools: [{ ...SOUND, useful: false }] }) }],
      stop_reason: 'end_turn',
    };
    judged.mockResolvedValueOnce(unsound).mockResolvedValueOnce(unsound);
    expect(await run()).toBe(0);
    judged.mockResolvedValueOnce(unsound).mockResolvedValueOnce(unsound).mockResolvedValueOnce(unsound);
    expect(await run()).toBe(1);

    asked.mockResolvedValueOnce({ content: [], stop_reason: 'refusal', stop_details: null });
    asked.mockResolvedValueOnce({ content: [{ type: 'text', text: '{}' }], stop_reason: 'end_turn' });
    judged.mockResolvedValueOnce({ content: [{ type: 'text', text: 'PASS' }], stop_reason: 'end_turn' });
    judged.mockResolvedValueOnce({ content: [], stop_reason: 'max_tokens' });
    expect(await run()).toBe(1);
    const errors = (JSON.parse(written[2]) as { results: GameResult[] }).results.map((r) => r.error);
    expect(errors.slice(0, 4)).toEqual([
      'the suggester stopped (refusal)',
      "the answer can't be used: the answer is not a list of ideas",
      `the judge's answer isn't a verdict: "PASS"`,
      'the judge stopped early (max_tokens)',
    ]);
  });

  it('asks the judge again, once, when its verdict skips a tool', async () => {
    const skipping = {
      content: [{ type: 'text', text: JSON.stringify({ ...GOOD, tools: [] }) }],
      stop_reason: 'end_turn',
    };
    judged.mockResolvedValueOnce(skipping);
    expect(await run()).toBe(0);
    expect(judged).toHaveBeenCalledTimes(11);
    const report = JSON.parse(written[0]) as { results: GameResult[] };
    expect(report.results[0].verdict?.tools).toHaveLength(1);
    judged.mockClear();
    judged.mockResolvedValueOnce(skipping).mockResolvedValueOnce(skipping);
    await run();
    // Two skips in a row on one game: one more ask, not a loop; the game stays not judged.
    expect(judged).toHaveBeenCalledTimes(11);
    expect((JSON.parse(written[1]) as { results: GameResult[] }).results[0].verdict?.tools).toHaveLength(0);
  });

  it('says what it spent when run on the plan', async () => {
    const plan = { run: async () => JSON.stringify({ structured_output: {} }), tally: newTally() };
    await run([], plan);
    expect(console.log).toHaveBeenCalledWith(`\n${formatTally(plan.tally)}`);
    expect(asked).not.toHaveBeenCalled();
  });

  it('refuses arguments, a missing sign-in, and a sign-in Claude turns down, before any request', async () => {
    expect(await run(['--file', 'x'])).toBe(1);
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    expect(await run()).toBe(1);
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    retrieve.mockRejectedValueOnce(new Error('401'));
    expect(await run()).toBe(1);
    expect(asked).not.toHaveBeenCalled();
  });
});
