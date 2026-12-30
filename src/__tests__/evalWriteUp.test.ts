// @vitest-environment node
import { formatTally, newTally, type Plan } from '../../eval/plan';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import seed from '../../test-fixtures/game-room.fixture.json';
import { HOUSE_STYLE } from '../../api/_lib/writeUp';
import type { RulesTextReader } from '../../api/_lib/rulesAssistant';
import {
  buildJudgePrompt,
  formatScorecard,
  readVerdict,
  summarize,
  contentBreaks,
  type GameResult,
  type Verdict,
} from '../../eval/write-up/grading';
import { EVAL_GAMES, main } from '../../eval/write-up/run';
import { JUDGE_MODEL } from '../../eval/judge';

const GOOD: Verdict = { unsupported: [], style: 'good', summary: true, repeats: false, reason: 'fine' };
const result = (over: Partial<GameResult> = {}): GameResult => ({
  game: 'azul',
  ms: 1000,
  sections: [{ heading: 'H', body: 'B' }],
  flagged: [],
  short: 'Draft coloured tiles to build a palace wall, scoring as you place them.',
  contentBreaks: [],
  sourceChars: { rulebooks: [5000, 0], description: 300 },
  verdict: GOOD,
  error: null,
  ...over,
});

describe('the games', () => {
  it('are five collection games with a write-up, none of them shown to the drafter as the house style', () => {
    expect(EVAL_GAMES).toHaveLength(5);
    const examples = HOUSE_STYLE.map((g) => g.name);
    for (const id of EVAL_GAMES) {
      const game = seed.collection.find((g) => g.id === id)!;
      expect(game.detail.length).toBeGreaterThan(0);
      expect(examples).not.toContain(game.name);
    }
  });
});

describe('readVerdict', () => {
  it('reads a verdict, and nothing else', () => {
    expect(readVerdict(JSON.stringify(GOOD))).toEqual(GOOD);
    expect(readVerdict('{"unsupported":[],"style":"great","summary":true,"reason":""}')).toBeNull();
    expect(readVerdict('not json')).toBeNull();
  });
});

describe('buildJudgePrompt', () => {
  it('gives the sources, the reference write-up and the draft, each fenced', () => {
    const prompt = buildJudgePrompt(
      'Game: Azul',
      [{ heading: 'Ref', body: 'Reference.' }],
      [{ heading: 'Draft', body: 'Drafted.' }],
    );
    expect(prompt).toContain('<sources>\nGame: Azul\n</sources>');
    expect(prompt).toContain('<reference>\n## Ref\nReference.\n</reference>');
    expect(prompt).toContain('<draft>\n## Draft\nDrafted.\n</draft>');
  });
});

describe('summarize', () => {
  it('passes when every draft was judged grounded, and reports the latency', () => {
    const summary = summarize([result({ ms: 300 }), result({ ms: 100 }), result({ ms: 200 })]);
    expect(summary).toMatchObject({ ok: true, errors: 0, ungrounded: 0, styleGood: 3, summaries: 3 });
    expect(summary.latency).toEqual({ p50: 200, p95: 300, max: 300 });
  });

  it('counts only the claims the judge calls real problems', () => {
    const doubted = result({
      verdict: { ...GOOD, unsupported: [{ claim: 'a pocket-sized box', evidence: '"fits in a pocket"', real: false }] },
    });
    expect(summarize([doubted])).toMatchObject({ ok: true, ungrounded: 0 });
    const card = formatScorecard(summarize([doubted]), [doubted]);
    expect(card).toContain('azul: grounded, doubted but fine ["a pocket-sized box (\\"fits in a pocket\\")"]');
  });

  it('prints the text and the reason only for a draft that repeats a point', () => {
    const twice = result({ verdict: { ...GOOD, repeats: true, reason: 'Says twice it is cooperative.' } });
    const card = formatScorecard(summarize([twice]), [twice]);
    expect(card).toContain('repeats a point: "Says twice it is cooperative."');
    expect(card).toContain(`draft: ${JSON.stringify({ short: twice.short, sections: twice.sections })}`);
    expect(formatScorecard(summarize([result()]), [result()])).not.toContain('draft:');
  });

  it('passes with 8 of 10 drafts grounded, and fails with 7, on an error, and on no games', () => {
    const flagged = result({
      verdict: { ...GOOD, unsupported: [{ claim: 'won an award', evidence: 'not in the sources', real: true }] },
    });
    const ten = (ungrounded: number) => [
      ...Array.from({ length: 10 - ungrounded }, () => result()),
      ...Array.from({ length: ungrounded }, () => flagged),
    ];
    expect(summarize(ten(2))).toMatchObject({ ok: true, ungrounded: 2 });
    expect(summarize(ten(3))).toMatchObject({ ok: false, ungrounded: 3 });
    expect(summarize([result(), flagged]).ok).toBe(false);
    expect(summarize([result(), result({ verdict: null, error: 'timed out' })]).ok).toBe(false);
    expect(summarize([])).toMatchObject({ ok: false, latency: { p50: 0, p95: 0, max: 0 } });
  });
});

describe('the one-line description and content rules', () => {
  it('finds a count of players, a playing time or an award, and nothing in a plain draft', () => {
    expect(contentBreaks('Draft tiles and build a wall.')).toEqual([]);
    expect(contentBreaks('A game for 2–4 players.')).toEqual(['2–4 players']);
    expect(contentBreaks('Plays in 45 minutes. A Spiel des Jahres pick.')).toEqual([
      'Plays in 45 minutes',
      'Spiel des Jahres',
    ]);
    // Ordinary prose that only mentions players, time or winning is no break.
    expect(
      contentBreaks(
        'Award a point to the winner of the trick. Players have 2 minutes to think; the prize cards go in the pool.',
      ),
    ).toEqual([]);
    expect(contentBreaks('')).toEqual([]);
  });

  it('fails the run when fewer than 8 of 10 drafts keep their one-line description or the content rules', () => {
    const ten = (bad: number, over: Partial<GameResult>) => [
      ...Array.from({ length: 10 - bad }, () => result()),
      ...Array.from({ length: bad }, () => result(over)),
    ];
    expect(summarize(ten(2, { short: null }))).toMatchObject({ ok: true, noShort: 2 });
    expect(summarize(ten(3, { short: null }))).toMatchObject({ ok: false, noShort: 3 });
    expect(summarize(ten(2, { contentBreaks: ['2–4 players'] }))).toMatchObject({ ok: true, breaks: 2 });
    expect(summarize(ten(3, { contentBreaks: ['2–4 players'] }))).toMatchObject({ ok: false, breaks: 3 });
    expect(summarize(ten(3, { verdict: { ...GOOD, repeats: true } }))).toMatchObject({ ok: false, repeating: 3 });
    expect(summarize(ten(2, { verdict: { ...GOOD, repeats: true } }))).toMatchObject({ ok: true, repeating: 2 });
    expect(formatScorecard(summarize(ten(1, { short: null })), ten(1, { short: null }))).toContain(
      'One-line description kept: 9/10; no player counts, times or awards: 10/10; no repeated points: 10/10',
    );
  });
});

describe('formatScorecard', () => {
  it('says how each game went, then the totals', () => {
    const results = [
      result({ flagged: ['1995'] }),
      result({
        game: 'catan',
        verdict: { ...GOOD, unsupported: [{ claim: 'x', evidence: 'y', real: true }], style: 'fair', summary: false },
      }),
      result({ game: 'risk', verdict: null, error: 'boom' }),
    ];
    const card = formatScorecard(summarize(results), results);
    expect(card).toContain(
      'azul: grounded, style good, a summary, flagged ["1995"], 1000 ms, from rulebooks of [5000, 0] and a description of 300 characters',
    );
    expect(card).toContain('catan: UNGROUNDED ["x (y)"], style fair, restates the rules');
    expect(card).toContain('risk: ERROR boom');
    expect(card).toContain('Grounded: 1/2 judged (1 errors)');
    expect(card.endsWith('FAIL')).toBe(true);
  });
});

describe('main', () => {
  const reader: RulesTextReader = {
    texts: (keys) => Promise.resolve(new Map(keys.map((k) => [k, `rules of ${k}`]))),
    partsOf: () => Promise.resolve([]),
  };
  const close = vi.fn();
  const draftText = JSON.stringify({
    short: 'A fine old game of trading and building, played over many rounds.',
    sections: [{ heading: 'Rules', body: 'A fine game from 1995.' }],
  });

  let drafts: Mock<(params: { messages: { content: string }[] }) => Promise<unknown>>;
  let judged: Mock<(params: unknown) => Promise<unknown>>;
  let retrieve: Mock<(model: string) => Promise<unknown>>;
  let written: string[];
  const run = (argv: string[] = [], plan?: Plan) =>
    main(argv, {
      plan,
      openRulesText: () => Promise.resolve({ reader, close }),
      claude: () =>
        ({
          models: { retrieve },
          messages: { create: drafts },
          beta: { messages: { create: judged } },
        }) as unknown as Anthropic,
      writeResults: (json) => written.push(json),
    });

  beforeEach(() => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    drafts = vi.fn(() =>
      Promise.resolve({
        content: [{ type: 'text', text: draftText }],
        stop_reason: 'end_turn',
        stop_details: null,
      }),
    );
    judged = vi.fn(() =>
      Promise.resolve({ content: [{ type: 'text', text: JSON.stringify(GOOD) }], stop_reason: 'end_turn' }),
    );
    retrieve = vi.fn(() => Promise.resolve({}));
    written = [];
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('drafts and judges every game, writes the results and passes', async () => {
    expect(await run()).toBe(0);
    expect(retrieve).toHaveBeenCalledWith(JUDGE_MODEL);
    expect(drafts).toHaveBeenCalledTimes(5);
    expect(judged).toHaveBeenCalledTimes(5);
    expect(close).toHaveBeenCalled();
    const report = JSON.parse(written[0]) as { summary: { ok: boolean }; results: GameResult[] };
    expect(report.summary.ok).toBe(true);
    expect(report.results[0].flagged).toEqual(['1995']);
  });

  it("gives the drafter each game's rulebooks and description, never its write-up", async () => {
    await run();
    const dominion = drafts.mock.calls.find(([params]) => JSON.stringify(params).includes('Game: Dominion'))!;
    const content = dominion[0].messages[0].content as string | { text: string }[];
    const prompt = [content]
      .flat()
      .map((block) => (typeof block === 'string' ? block : block.text))
      .join('\n\n');
    // As the site sends them: the game's own rulebooks only, never Intrigue's.
    expect(prompt).toContain('<rulebook n="1" of="1">\nrules of dominion\n</rulebook>');
    expect(prompt).not.toContain('dominion.intrigue');
    // The scorecard says how much of each it had.
    const report = JSON.parse(written[0]) as { results: GameResult[] };
    const dominionGame = seed.collection.find((g) => g.id === 'dominion')!;
    expect(report.results.find((r) => r.game === 'dominion')!.sourceChars).toEqual({
      rulebooks: ['rules of dominion'.length],
      description: dominionGame.description.length,
    });
    const human = dominionGame.detail[0].body;
    expect(JSON.stringify(drafts.mock.calls)).not.toContain(human);
    expect(JSON.stringify(judged.mock.calls)).toContain(JSON.stringify(human).slice(1, 40));
  });

  it('fails on two ungrounded drafts, a refusal, an unusable draft or a judge with no verdict', async () => {
    const ungroundedVerdict = {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            ...GOOD,
            unsupported: [{ claim: 'won the Spiel', evidence: 'not in the sources', real: true }],
          }),
        },
      ],
      stop_reason: 'end_turn',
    };
    judged.mockResolvedValueOnce(ungroundedVerdict);
    expect(await run()).toBe(0);
    judged.mockResolvedValueOnce(ungroundedVerdict).mockResolvedValueOnce(ungroundedVerdict);
    expect(await run()).toBe(1);

    drafts.mockResolvedValueOnce({ content: [], stop_reason: 'refusal', stop_details: null });
    drafts.mockResolvedValueOnce({ content: [{ type: 'text', text: '{}' }], stop_reason: 'end_turn' });
    judged.mockResolvedValueOnce({ content: [{ type: 'text', text: 'PASS' }], stop_reason: 'end_turn' });
    judged.mockResolvedValueOnce({ content: [], stop_reason: 'max_tokens' });
    expect(await run()).toBe(1);
    const errors = (JSON.parse(written[2]) as { results: GameResult[] }).results.map((r) => r.error);
    expect(errors.slice(0, 4)).toEqual([
      'the drafter stopped (refusal)',
      "the draft can't be used: the answer is not a list of sections",
      `the judge's answer isn't a verdict: "PASS"`,
      'the judge stopped early (max_tokens)',
    ]);
  });

  it('says what it spent when run on the plan', async () => {
    const plan = { run: () => Promise.resolve(JSON.stringify({ structured_output: {} })), tally: newTally() };
    await run([], plan);
    expect(console.log).toHaveBeenCalledWith(`\n${formatTally(plan.tally)}`);
    expect(drafts).not.toHaveBeenCalled();
  });

  it('refuses arguments, a missing sign-in, and a sign-in Claude turns down, before any draft', async () => {
    expect(await run(['--file', 'x'])).toBe(1);
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    expect(await run()).toBe(1);
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    retrieve.mockRejectedValueOnce(new Error('401'));
    expect(await run()).toBe(1);
    expect(drafts).not.toHaveBeenCalled();
  });
});
