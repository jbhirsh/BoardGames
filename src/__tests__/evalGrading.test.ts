import { describe, it, expect } from 'vitest';
import {
  buildJudgePrompt,
  citations,
  combineRuns,
  formatScorecard,
  gradeAnswer,
  gradeContains,
  gradeExact,
  gradeRegex,
  normalizeText,
  parseGoldenSet,
  parseJudgeVerdict,
  readJudgeVerdict,
  summarize,
  truncate,
  withoutCitations,
  type EntryResult,
  type GoldenEntry,
} from '../../eval/grading';

function makeEntry(overrides: Partial<GoldenEntry> = {}): GoldenEntry {
  return {
    id: 'uno-draw-count',
    game: 'uno',
    question: 'How many cards are dealt to each player?',
    expected: '7 cards',
    matchType: 'contains',
    sourceQuote: 'Each player is dealt 7 cards.',
    ...overrides,
  };
}

function makeResult(overrides: Partial<EntryResult> = {}): EntryResult {
  return {
    id: 'uno-draw-count',
    game: 'uno',
    question: 'How many cards are dealt to each player?',
    expected: '7 cards',
    matchType: 'contains',
    answer: 'Each player is dealt 7 cards.',
    passed: true,
    passes: 3,
    runs: 3,
    errors: 0,
    reason: 'answer contains expected text',
    ...overrides,
  };
}

describe('normalizeText', () => {
  it('trims leading and trailing whitespace', () => {
    expect(normalizeText('  seven cards  ')).toBe('seven cards');
  });

  it('collapses internal whitespace runs, including newlines and tabs', () => {
    expect(normalizeText('seven\n\t  cards\r\n dealt')).toBe('seven cards dealt');
  });

  it('lowercases', () => {
    expect(normalizeText('Seven CARDS')).toBe('seven cards');
  });
});

describe('gradeExact', () => {
  it('passes when only case and whitespace differ', () => {
    expect(gradeExact('7 cards', '  7   CARDS\n')).toBe(true);
  });

  it('fails when the words differ', () => {
    expect(gradeExact('7 cards', '8 cards')).toBe(false);
  });

  it('fails when the answer merely contains the expected text', () => {
    expect(gradeExact('7 cards', 'Each player gets 7 cards.')).toBe(false);
  });
});

describe('gradeContains', () => {
  it('finds the expected text case-insensitively', () => {
    expect(gradeContains('7 Cards', 'each player is dealt 7 cards to start')).toBe(true);
  });

  it('matches across differing internal whitespace', () => {
    expect(gradeContains('7 cards', 'You get 7\n  cards at the start.')).toBe(true);
  });

  it('fails when the expected text is absent', () => {
    expect(gradeContains('7 cards', 'Each player receives five tokens.')).toBe(false);
  });
});

describe('gradeRegex', () => {
  it('matches the pattern against the answer', () => {
    expect(gradeRegex('\\b7 (cards|tiles)\\b', 'Deal 7 cards to each player')).toBe(true);
  });

  it('is case-insensitive', () => {
    expect(gradeRegex('seven cards', 'SEVEN CARDS each')).toBe(true);
  });

  it('fails when the pattern does not match', () => {
    expect(gradeRegex('\\b9 cards\\b', 'Deal 7 cards to each player')).toBe(false);
  });

  it('throws on an invalid pattern so the runner can report it', () => {
    expect(() => gradeRegex('(unclosed', 'anything')).toThrow();
  });
});

describe('parseJudgeVerdict', () => {
  it('reads the verdict and reason from the structured reply', () => {
    expect(parseJudgeVerdict('{"verdict":"PASS","reason":"states the 7-card deal."}')).toEqual({
      verdict: 'PASS',
      reason: 'states the 7-card deal.',
    });
    expect(parseJudgeVerdict('{"verdict":"FAIL","reason":" says 8 cards. "}')).toEqual({
      verdict: 'FAIL',
      reason: 'says 8 cards.',
    });
  });

  it('keeps a verdict whose reason is missing or blank', () => {
    expect(parseJudgeVerdict('{"verdict":"PASS","reason":""}')).toEqual({
      verdict: 'PASS',
      reason: '(no reason given)',
    });
    expect(parseJudgeVerdict('{"verdict":"PASS"}')).toEqual({ verdict: 'PASS', reason: '(no reason given)' });
  });

  it('fails closed on a reply that is not the verdict JSON, saying what it was', () => {
    for (const raw of ['PASS: looks right', '{"verdict":"pass","reason":"x"}', '[]', 'null', '{"reason":"x"}']) {
      const verdict = parseJudgeVerdict(raw);
      expect(verdict.verdict).toBe('FAIL');
      expect(verdict.reason).toContain("could not read the judge's verdict from");
    }
  });
});

describe('readJudgeVerdict', () => {
  it('reads the verdict JSON, and answers null for anything else', () => {
    expect(readJudgeVerdict('{"verdict":"FAIL","reason":"x"}')).toEqual({ verdict: 'FAIL', reason: 'x' });
    expect(readJudgeVerdict('')).toBeNull();
    expect(readJudgeVerdict('FAIL: x')).toBeNull();
    expect(readJudgeVerdict('{"verdict":"MAYBE"}')).toBeNull();
  });
});

describe('buildJudgePrompt', () => {
  it('frames expected as a reference answer and embeds question, reference, and response', () => {
    const prompt = buildJudgePrompt('How many cards?', 'Each player is dealt 7 cards.', 'You are dealt 7 cards.');
    expect(prompt).toContain('Question asked to the assistant: How many cards?');
    expect(prompt).toContain('Reference answer:');
    expect(prompt).toContain('Each player is dealt 7 cards.');
    expect(prompt).toContain('You are dealt 7 cards.');
    expect(prompt).toContain('does not need to repeat every detail');
    expect(prompt).toContain('contradicts the reference answer');
    expect(prompt).not.toContain('Expected fact');
  });

  it('asks for a verdict and a one-line reason', () => {
    expect(buildJudgePrompt('q', 'ref', 'ans')).toContain('Give your verdict, PASS or FAIL, and a one-line reason.');
  });

  it('includes notes as accept-but-not-require guidance when present', () => {
    const prompt = buildJudgePrompt('q', 'ref', 'ans', 'Mentioning house-rule variants is fine.');
    expect(prompt).toContain('Grading guidance');
    expect(prompt).toContain('Mentioning house-rule variants is fine.');
    expect(prompt).toContain('but not required');
  });

  it('omits the guidance section when notes is absent, empty, or blank', () => {
    expect(buildJudgePrompt('q', 'ref', 'ans')).not.toContain('Grading guidance');
    expect(buildJudgePrompt('q', 'ref', 'ans', '')).not.toContain('Grading guidance');
    expect(buildJudgePrompt('q', 'ref', 'ans', '   ')).not.toContain('Grading guidance');
  });
});

describe('gradeAnswer', () => {
  it('dispatches exact grading', () => {
    const entry = makeEntry({ matchType: 'exact', expected: '7 cards' });
    expect(gradeAnswer(entry, ' 7 CARDS ').passed).toBe(true);
    expect(gradeAnswer(entry, 'You get 7 cards.').passed).toBe(false);
  });

  it('dispatches contains grading', () => {
    const entry = makeEntry({ matchType: 'contains', expected: '7 cards' });
    expect(gradeAnswer(entry, 'Each player is dealt 7 cards.').passed).toBe(true);
    expect(gradeAnswer(entry, 'Each player is dealt tiles.').passed).toBe(false);
  });

  it('dispatches regex grading', () => {
    const entry = makeEntry({ matchType: 'regex', expected: '\\b7 cards\\b' });
    expect(gradeAnswer(entry, 'deal 7 cards each').passed).toBe(true);
    expect(gradeAnswer(entry, 'deal 17 cardstock sheets').passed).toBe(false);
  });

  it('grades what an answer says without its page citations', () => {
    const four = makeEntry({ matchType: 'regex', expected: '\\b(4|four)\\b' });
    expect(gradeAnswer(four, 'Unused stations score 2 points (Europe p. 4).').passed).toBe(false);
    expect(gradeAnswer(four, 'Unused stations score 4 points (Europe p. 4).').passed).toBe(true);
    expect(gradeAnswer(makeEntry({ matchType: 'exact', expected: '7 cards' }), '7 cards (p. 2)').passed).toBe(true);
    expect(gradeAnswer(makeEntry({ matchType: 'contains', expected: 'p. 2' }), 'Deal 7 (p. 2).')).toEqual({
      passed: false,
      reason: 'answer does not contain expected text',
    });
  });

  it('grades citation entries against each citation on its own', () => {
    const entry = makeEntry({ matchType: 'citation', expected: '^\\((Europe,?\\s+)p\\.\\s?4\\)$' });
    const passed = gradeAnswer(entry, 'Three (p. 3), then (Europe p. 4).');
    expect(passed).toEqual({ passed: true, reason: 'a citation matches the expected pattern' });
    expect(gradeAnswer(entry, 'Three stations (p. 4). Europe adds them.')).toEqual({
      passed: false,
      reason: 'no citation matches the expected pattern',
    });
    expect(gradeAnswer(entry, 'Europe, page 4.').passed).toBe(false);
  });

  it('grades judge entries from the judge reply', () => {
    const entry = makeEntry({ matchType: 'judge' });
    const passed = gradeAnswer(entry, 'whatever', '{"verdict":"PASS","reason":"states the rule."}');
    expect(passed.passed).toBe(true);
    expect(passed.reason).toBe('judge: states the rule.');
    expect(gradeAnswer(entry, 'whatever', '{"verdict":"FAIL","reason":"wrong count."}').passed).toBe(false);
  });

  it('fails a judge entry when no judge reply is provided', () => {
    const graded = gradeAnswer(makeEntry({ matchType: 'judge' }), 'whatever');
    expect(graded.passed).toBe(false);
    expect(graded.reason).toBe('no judge reply was provided');
  });
});

describe('parseGoldenSet', () => {
  const validEntry = {
    id: 'uno-draw-count',
    game: 'uno',
    question: 'How many cards are dealt?',
    expected: '7 cards',
    matchType: 'contains',
    sourceQuote: 'Each player is dealt 7 cards.',
  };

  it('accepts a valid golden set and preserves fields', () => {
    const parsed = parseGoldenSet({
      status: 'ready',
      entries: [{ ...validEntry, notes: 'boundary case' }],
    });
    expect(parsed.status).toBe('ready');
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0]).toEqual({ ...validEntry, notes: 'boundary case' });
  });

  it('keeps the rulebook parts an entry reads, and leaves them off when absent', () => {
    const parsed = parseGoldenSet({ status: 'ready', entries: [{ ...validEntry, parts: ['europe'] }, validEntry] });
    expect(parsed.entries[0].parts).toEqual(['europe']);
    expect(parsed.entries[1]).not.toHaveProperty('parts');
  });

  it('rejects parts that are not a list of names', () => {
    for (const parts of ['europe', [3], [''], ['  ']]) {
      expect(
        () => parseGoldenSet({ status: 'ready', entries: [{ ...validEntry, parts }] }),
        JSON.stringify(parts),
      ).toThrow('golden set entry 0: "parts" must be a list of rulebook names when present');
    }
  });

  it('accepts entries without the optional notes field', () => {
    const parsed = parseGoldenSet({ status: 'ready', entries: [validEntry] });
    expect(parsed.entries[0].notes).toBeUndefined();
  });

  it('accepts an empty sourceQuote (UNANSWERABLE entries have no quote to cite)', () => {
    const unanswerable = {
      ...validEntry,
      id: 'uno-unanswerable',
      question: 'What is the tournament ruling on misdeals?',
      expected: 'The rules do not cover this.',
      matchType: 'judge',
      sourceQuote: '',
      notes: 'Searched the rules text for misdeal/tournament; absent.',
    };
    const parsed = parseGoldenSet({ status: 'ready', entries: [unanswerable] });
    expect(parsed.entries[0].sourceQuote).toBe('');
  });

  it('rejects a missing or non-string sourceQuote', () => {
    expect(() => parseGoldenSet({ status: 'ready', entries: [{ ...validEntry, sourceQuote: undefined }] })).toThrow(
      '"sourceQuote" must be a string',
    );
    expect(() => parseGoldenSet({ status: 'ready', entries: [{ ...validEntry, sourceQuote: 7 }] })).toThrow(
      '"sourceQuote" must be a string',
    );
  });

  it('rejects non-object roots', () => {
    expect(() => parseGoldenSet([])).toThrow('must be a JSON object');
    expect(() => parseGoldenSet('nope')).toThrow('must be a JSON object');
  });

  it('rejects a missing or non-string status', () => {
    expect(() => parseGoldenSet({ entries: [] })).toThrow('"status" must be a string');
  });

  it('rejects a missing entries array', () => {
    expect(() => parseGoldenSet({ status: 'ready' })).toThrow('"entries" must be an array');
  });

  it('rejects non-object entries', () => {
    expect(() => parseGoldenSet({ status: 'ready', entries: ['x'] })).toThrow('entry 0 must be an object');
  });

  it('rejects an unknown matchType', () => {
    expect(() => parseGoldenSet({ status: 'ready', entries: [{ ...validEntry, matchType: 'fuzzy' }] })).toThrow(
      'matchType "fuzzy"',
    );
  });

  it('rejects a missing required string field, naming it', () => {
    const withoutQuestion = { ...validEntry, question: undefined };
    expect(() => parseGoldenSet({ status: 'ready', entries: [withoutQuestion] })).toThrow(
      '"question" must be a non-empty string',
    );
  });

  it('rejects an empty string in a required field', () => {
    expect(() => parseGoldenSet({ status: 'ready', entries: [{ ...validEntry, id: '  ' }] })).toThrow(
      '"id" must be a non-empty string',
    );
  });

  it('rejects non-string notes', () => {
    expect(() => parseGoldenSet({ status: 'ready', entries: [{ ...validEntry, notes: 42 }] })).toThrow(
      '"notes" must be a string',
    );
  });
});

describe('summarize', () => {
  const passing = makeResult({ passed: true });
  const failing = makeResult({ id: 'uno-uno-penalty', passed: false });

  it('counts totals, passes, and failures', () => {
    const summary = summarize([passing, passing, failing], 0.9);
    expect(summary).toMatchObject({ total: 3, passed: 2, failed: 1, errored: 0 });
    expect(summary.passRate).toBeCloseTo(2 / 3);
  });

  it('counts the entries that had an error apart', () => {
    const errored = makeResult({ id: 'x', passed: false, passes: 1, errors: 2 });
    expect(summarize([passing, errored], 0.9)).toMatchObject({ failed: 1, errored: 1 });
  });

  it('passes when the pass rate meets the threshold exactly', () => {
    const results = [passing, passing, passing, passing, passing, passing, passing, passing, passing, failing];
    expect(summarize(results, 0.9).ok).toBe(true);
  });

  it('fails when the pass rate is below the threshold', () => {
    expect(summarize([passing, failing], 0.9).ok).toBe(false);
  });

  it('never passes an empty run', () => {
    const summary = summarize([], 0);
    expect(summary.ok).toBe(false);
    expect(summary.passRate).toBe(0);
  });
});

describe('truncate', () => {
  it('returns short text unchanged', () => {
    expect(truncate('short', 10)).toBe('short');
  });

  it('cuts long text to the limit with an ellipsis', () => {
    const cut = truncate('a'.repeat(50), 10);
    expect(cut).toHaveLength(10);
    expect(cut.endsWith('…')).toBe(true);
  });
});

describe('formatScorecard', () => {
  it('prints the "passed" headline with percentages and overall verdict', () => {
    const results = [
      ...Array.from({ length: 23 }, (_, i) => makeResult({ id: `q-${i}` })),
      makeResult({ id: 'f-1', passed: false }),
      makeResult({ id: 'f-2', passed: false }),
    ];
    const card = formatScorecard(summarize(results, 0.9), results);
    expect(card).toContain('23/25 passed (92.0%)');
    expect(card).toContain('threshold 90.0%');
    expect(card.split('\n')[0]).toContain('PASS');
  });

  it('lists each failure with id, question, expected, got, and reason', () => {
    const failure = makeResult({
      id: 'uno-uno-penalty',
      passed: false,
      question: 'What is the penalty for not saying UNO?',
      expected: 'draw 4 cards',
      answer: 'You must\ndraw two cards.',
      reason: 'answer does not contain expected text',
    });
    const results = [makeResult(), failure];
    const card = formatScorecard(summarize(results, 0.9), results);
    expect(card).toContain('FAIL uno-uno-penalty (contains, uno, 3/3 runs passed)');
    expect(card).toContain('question: What is the penalty for not saying UNO?');
    expect(card).toContain('expected: draw 4 cards');
    expect(card).toContain('got:      You must draw two cards.');
    expect(card).toContain('reason:   answer does not contain expected text');
    expect(card).not.toContain('FAIL uno-draw-count');
  });

  it('omits the failures section when everything passes', () => {
    const results = [makeResult()];
    const card = formatScorecard(summarize(results, 0.9), results);
    expect(card).not.toContain('Failures:');
    expect(card).not.toContain('Passed, not on every run:');
    expect(card).toContain('1/1 passed (100.0%)');
  });

  it('names the entries that passed on most runs but not all, and counts errors in the headline', () => {
    const results = [
      makeResult({ id: 'shaky', passes: 2, reason: 'run 1: ok; run 2: ok; run 3: no' }),
      makeResult({ id: 'broke', passed: false, passes: 0, errors: 3 }),
    ];
    const card = formatScorecard(summarize(results, 0.5), results);
    expect(card.split('\n')[0]).toContain('1 with errors');
    expect(card).toContain('Passed, not on every run:');
    expect(card).toContain('  shaky: 2/3 (run 1: ok; run 2: ok; run 3: no)');
  });
});

describe('citations', () => {
  it('finds each page citation, named or bare, and nothing else in brackets', () => {
    const answer = 'Deal 7 (p. 2) and draw (Europe, p. 14); see the setup (page 3) (pp. 4).';
    expect(citations(answer)).toEqual(['(p. 2)', '(Europe, p. 14)', '(pp. 4)']);
    expect(withoutCitations(answer)).toBe('Deal 7  and draw ; see the setup (page 3) .');
    expect(citations('No pages here.')).toEqual([]);
    expect(citations('Draw two (p.4).')).toEqual(['(p.4)']);
  });

  it('reads the citations the chat links: page runs, lists and several rulebooks', () => {
    // The forms src/utils/citations.ts links, so an answer the page shows as
    // cited is graded as cited, and its page numbers leave the graded text.
    const forms = [
      '(pp. 6–9)',
      '(pp. 6-9)',
      '(p. 2, 4)',
      '(p. 2 and 4)',
      '(p. 2 & 4)',
      '(p. 2, and 4)',
      '(p. 2, 4, and 6)',
      '(see p. 3)',
      '(Cities And Knights p. 5)',
      '(Catan p. 5, Catan p. 11)',
      '(Catan p. 5; Cities And Knights p. 2)',
    ];
    for (const form of forms) {
      expect(citations(`Rule ${form}.`)).toEqual([form]);
      expect(withoutCitations(`Rule ${form}.`)).toBe('Rule .');
    }
    expect(citations('Roll (2 dice) and score (5 points).')).toEqual([]);
  });
});

describe('combineRuns', () => {
  const run = (passed: boolean, reason: string, error = false) => ({
    answer: `${reason} answer`,
    passed,
    reason,
    error,
  });

  it('passes an entry on more than half its runs, and shows the first answer', () => {
    expect(combineRuns([run(true, 'a'), run(false, 'b'), run(true, 'c')])).toEqual({
      answer: 'a answer',
      passed: true,
      passes: 2,
      runs: 3,
      errors: 0,
      reason: 'run 1: a; run 2: b; run 3: c',
    });
    expect(combineRuns([run(true, 'a'), run(false, 'b'), run(false, 'c')]).passed).toBe(false);
    expect(combineRuns([run(true, 'a'), run(false, 'b')]).passed).toBe(false);
  });

  it('never passes on errors, and counts them', () => {
    expect(combineRuns([run(true, 'a'), run(false, 'x', true), run(false, 'y', true)])).toMatchObject({
      passed: false,
      passes: 1,
      errors: 2,
    });
  });

  it('shows the first answer its runs got, past a run that errored', () => {
    expect(combineRuns([{ answer: '', passed: false, reason: 'x', error: true }, run(true, 'b')]).answer).toBe(
      'b answer',
    );
  });

  it('fails an entry with no runs', () => {
    expect(combineRuns([])).toMatchObject({ answer: '', passed: false, passes: 0, runs: 0 });
  });
});
