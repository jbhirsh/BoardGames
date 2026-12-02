// Pure grading and scorecard logic for the rules-assistant eval harness.
// No I/O in this module — everything here is unit-tested from src/__tests__.

const MATCH_TYPES = ['exact', 'contains', 'regex', 'judge', 'citation'] as const;

type MatchType = (typeof MATCH_TYPES)[number];

export interface GoldenEntry {
  id: string;
  game: string;
  question: string;
  expected: string;
  matchType: MatchType;
  sourceQuote: string;
  notes?: string;
  /**
   * Extra rulebooks the assistant reads with the game's own, as the rules
   * page sends them: a question about Ticket to Ride - Europe asks about
   * ticket-to-ride with parts ["europe"].
   */
  parts?: string[];
}

export interface GoldenSet {
  status: string;
  entries: GoldenEntry[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMatchType(value: string): value is MatchType {
  return (MATCH_TYPES as readonly string[]).includes(value);
}

function requireString(entry: Record<string, unknown>, field: string, index: number): string {
  const value = entry[field];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`golden set entry ${index}: "${field}" must be a non-empty string`);
  }
  return value;
}

/** Validates parsed JSON against the golden-set schema; throws with a precise message. */
export function parseGoldenSet(data: unknown): GoldenSet {
  if (!isRecord(data)) {
    throw new Error('golden set must be a JSON object with "status" and "entries"');
  }
  if (typeof data.status !== 'string') {
    throw new Error('golden set "status" must be a string');
  }
  if (!Array.isArray(data.entries)) {
    throw new Error('golden set "entries" must be an array');
  }
  const entries = data.entries.map((raw: unknown, index): GoldenEntry => {
    if (!isRecord(raw)) {
      throw new Error(`golden set entry ${index} must be an object`);
    }
    const matchType = requireString(raw, 'matchType', index);
    if (!isMatchType(matchType)) {
      throw new Error(`golden set entry ${index}: matchType "${matchType}" is not one of ${MATCH_TYPES.join('|')}`);
    }
    const notes = raw.notes;
    if (notes !== undefined && typeof notes !== 'string') {
      throw new Error(`golden set entry ${index}: "notes" must be a string when present`);
    }
    // sourceQuote is human-verification metadata, never used for grading.
    // UNANSWERABLE entries intentionally carry an empty string (no quote can
    // prove an absence), so it only has to be a string — empty is allowed.
    const sourceQuote = raw.sourceQuote;
    if (typeof sourceQuote !== 'string') {
      throw new Error(`golden set entry ${index}: "sourceQuote" must be a string`);
    }
    const parts = raw.parts;
    if (
      parts !== undefined &&
      (!Array.isArray(parts) || !parts.every((p: unknown) => typeof p === 'string' && p.trim() !== ''))
    ) {
      throw new Error(`golden set entry ${index}: "parts" must be a list of rulebook names when present`);
    }
    const entry: GoldenEntry = {
      id: requireString(raw, 'id', index),
      game: requireString(raw, 'game', index),
      question: requireString(raw, 'question', index),
      expected: requireString(raw, 'expected', index),
      matchType,
      sourceQuote,
    };
    if (notes !== undefined) {
      entry.notes = notes;
    }
    if (parts !== undefined) {
      entry.parts = parts;
    }
    return entry;
  });
  return { status: data.status, entries };
}

/** Trims, collapses all whitespace runs to single spaces, and lowercases. */
export function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function gradeExact(expected: string, answer: string): boolean {
  return normalizeText(answer) === normalizeText(expected);
}

export function gradeContains(expected: string, answer: string): boolean {
  return normalizeText(answer).includes(normalizeText(expected));
}

// Case-insensitive to match the other graders — model output casing is not stable.
// The pattern is the golden set's own, never a user's. `search` takes it as a
// pattern string, wrapped in a case-insensitive group, and throws a SyntaxError
// for one that does not compile, as `new RegExp` did.
export function gradeRegex(pattern: string, answer: string): boolean {
  return answer.search(`(?i:${pattern})`) !== -1;
}

// A page citation, "(p. 4)", "(Europe p. 4)", "(pp. 6–9)", "(p. 2, and 4)"
// or "(Catan p. 5; Cities And Knights p. 2)", as the assistant is asked to
// write them and the chat links them. The grammar is src/utils/citations.ts's,
// written again here as the eval reads no app code: a bracket group, then
// the citations in it read one at a time from where the last ended (a sticky
// regex), so a long page list costs a pass, not a backtracking search; the
// grading tests hold the two to the same forms.
const GROUP = /\(([^()\n]{1,200})\)/g;
const PAGES = String.raw`\d{1,4}(?:\s*(?:[-–—]|to)\s*\d{1,4})?(?=\s*(?:$|[,;&]|\band\b))`;
const AND = String.raw`\s*(?:,\s*(?:and\b)?|&|\band\b)\s*`;
const CITE = new RegExp(
  String.raw`(?:(?:\s*(?:[,;&]|\band\b))?\s*)(?:(?:(?!\bpp?\.\s?\d)[^])*?)\bpp?\.\s?(?:${PAGES}(?:${AND}${PAGES})*)`,
  'y',
);

/** Whether a bracket group's inside is nothing but page citations. */
function isCitation(inner: string): boolean {
  let at = 0;
  let found = false;
  for (;;) {
    CITE.lastIndex = at;
    if (!CITE.exec(inner)) break;
    found = true;
    at = CITE.lastIndex;
  }
  return found && inner.slice(at).trim() === '';
}

/** The answer's page citations, brackets and all. */
export function citations(answer: string): string[] {
  return [...answer.matchAll(GROUP)].filter((m) => isCitation(m[1])).map((m) => m[0]);
}

/**
 * The answer without its page citations, for grading what it says: "unused
 * stations score 2 points (Europe p. 4)" must not pass a check for 4.
 */
export function withoutCitations(answer: string): string {
  return answer.replace(GROUP, (group, inner: string) => (isCitation(inner) ? '' : group));
}

export interface JudgeVerdict {
  verdict: 'PASS' | 'FAIL';
  reason: string;
}

/**
 * Strict rubric prompt for the judge (eval/judge.ts). The response is
 * graded against `reference` as a reference answer (factual agreement), not
 * as text it must recite. Optional `notes` are included as
 * accept-but-don't-require grading guidance.
 */
export function buildJudgePrompt(question: string, reference: string, answer: string, notes?: string): string {
  const lines = [
    "You are a strict grader for a board game rules assistant. Grade the assistant's " +
      'response against the reference answer below.',
    '',
    `Question asked to the assistant: ${question}`,
    '',
    'Reference answer:',
    '"""',
    reference,
    '"""',
    '',
    "Assistant's response:",
    '"""',
    answer,
    '"""',
  ];
  if (notes !== undefined && notes.trim() !== '') {
    lines.push(
      '',
      'Grading guidance (content mentioned here is acceptable in the response, but not required):',
      '"""',
      notes,
      '"""',
    );
  }
  lines.push(
    '',
    'Grading rules:',
    '- PASS if the response correctly answers the question and agrees with the reference ' +
      'answer on the facts it does state. The response does not need to repeat every detail ' +
      'of the reference answer. Phrasing like "The assistant should..." in the reference ' +
      'answer describes required behavior, not text the response must recite.',
    '- FAIL if the response contradicts the reference answer, asserts rules the reference ' +
      'answer does not support, or fails to answer the question.',
    '',
    'Give your verdict, PASS or FAIL, and a one-line reason.',
  );
  return lines.join('\n');
}

/**
 * The verdict in a judge reply, the JSON its structured output asks for
 * ({"verdict": "PASS" | "FAIL", "reason": "..."}); a reply that isn't that
 * fails, saying what it was.
 */
export function parseJudgeVerdict(raw: string): JudgeVerdict {
  return (
    readJudgeVerdict(raw) ?? {
      verdict: 'FAIL',
      reason: `could not read the judge's verdict from: "${truncate(raw.trim(), 120)}"`,
    }
  );
}

/** The verdict in a judge reply, or null when the reply isn't the verdict JSON (the eval counts that as an error). */
export function readJudgeVerdict(raw: string): JudgeVerdict | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || (parsed.verdict !== 'PASS' && parsed.verdict !== 'FAIL')) return null;
  const reason =
    typeof parsed.reason === 'string' && parsed.reason.trim() !== '' ? parsed.reason.trim() : '(no reason given)';
  return { verdict: parsed.verdict, reason };
}

/**
 * How many times each entry is asked. The models take no temperature
 * (#339), so one answer can differ from the next; an entry passes on most
 * of its runs.
 */
export const RUNS_PER_ENTRY = 3;

/** One run of one entry: its answer and grade, or the error that stopped it. */
export interface RunResult {
  answer: string;
  passed: boolean;
  reason: string;
  /** The run failed to produce a grade (the call or the judge failed), rather than being graded a fail. */
  error: boolean;
}

export interface EntryResult {
  id: string;
  game: string;
  question: string;
  expected: string;
  matchType: MatchType;
  /** The first answer its runs got, the one the scorecard shows. */
  answer: string;
  passed: boolean;
  /** How many of its runs passed, and how many there were. */
  passes: number;
  runs: number;
  /** How many runs ended in an error rather than a grade. */
  errors: number;
  reason: string;
}

/** An entry's runs as one result: it passes when more than half of them do, and an error never passes. */
export function combineRuns(
  runs: RunResult[],
): Pick<EntryResult, 'answer' | 'passed' | 'passes' | 'runs' | 'errors' | 'reason'> {
  const passes = runs.filter((run) => run.passed).length;
  return {
    answer: runs.find((run) => run.answer !== '')?.answer ?? '',
    passed: passes * 2 > runs.length,
    passes,
    runs: runs.length,
    errors: runs.filter((run) => run.error).length,
    reason: runs.map((run, i) => `run ${i + 1}: ${run.reason}`).join('; '),
  };
}

/** Grades one answer. Judge entries need the judge's raw reply (eval/judge.ts). */
export function gradeAnswer(
  entry: GoldenEntry,
  answer: string,
  judgeReply?: string,
): { passed: boolean; reason: string } {
  switch (entry.matchType) {
    case 'exact': {
      const passed = gradeExact(entry.expected, withoutCitations(answer));
      return {
        passed,
        reason: passed ? 'normalized answer equals expected' : 'normalized answer does not equal expected',
      };
    }
    case 'contains': {
      const passed = gradeContains(entry.expected, withoutCitations(answer));
      return {
        passed,
        reason: passed ? 'answer contains expected text' : 'answer does not contain expected text',
      };
    }
    case 'regex': {
      const passed = gradeRegex(entry.expected, withoutCitations(answer));
      return {
        passed,
        reason: passed ? 'answer matches expected pattern' : 'answer does not match expected pattern',
      };
    }
    case 'citation': {
      // The pattern is matched against each citation on its own, so an
      // anchored pattern can pin the whole of one.
      const passed = citations(answer).some((c) => gradeRegex(entry.expected, c));
      return {
        passed,
        reason: passed ? 'a citation matches the expected pattern' : 'no citation matches the expected pattern',
      };
    }
    case 'judge': {
      if (judgeReply === undefined) {
        return { passed: false, reason: 'no judge reply was provided' };
      }
      const { verdict, reason } = parseJudgeVerdict(judgeReply);
      return { passed: verdict === 'PASS', reason: `judge: ${reason}` };
    }
  }
}

export interface EvalSummary {
  total: number;
  passed: number;
  failed: number;
  /** Entries with at least one run that ended in an error. */
  errored: number;
  passRate: number;
  threshold: number;
  ok: boolean;
}

/** Aggregates results against the pass threshold; an empty run never passes. */
export function summarize(results: EntryResult[], threshold: number): EvalSummary {
  const total = results.length;
  const passed = results.filter((result) => result.passed).length;
  const passRate = total === 0 ? 0 : passed / total;
  return {
    total,
    passed,
    failed: total - passed,
    errored: results.filter((result) => result.errors > 0).length,
    passRate,
    threshold,
    ok: total > 0 && passRate >= threshold,
  };
}

export function truncate(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1)}…`;
}

/** Human-readable scorecard: headline plus a detail block per failure. */
export function formatScorecard(summary: EvalSummary, results: EntryResult[]): string {
  const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
  const lines = [
    `${summary.passed}/${summary.total} passed (${pct(summary.passRate)}) — ` +
      `threshold ${pct(summary.threshold)} — ${summary.ok ? 'PASS' : 'FAIL'}` +
      (summary.errored > 0 ? ` — ${summary.errored} with errors` : ''),
  ];
  const failures = results.filter((result) => !result.passed);
  if (failures.length > 0) {
    lines.push('', 'Failures:');
    for (const failure of failures) {
      lines.push(
        `  FAIL ${failure.id} (${failure.matchType}, ${failure.game}, ${failure.passes}/${failure.runs} runs passed)`,
        `    question: ${failure.question}`,
        `    expected: ${failure.expected}`,
        `    got:      ${truncate(normalizeSingleLine(failure.answer), 400)}`,
        `    reason:   ${failure.reason}`,
      );
    }
  }
  // Passed, but not on every run: where a change in wording would show first.
  const shaky = results.filter((result) => result.passed && result.passes < result.runs);
  if (shaky.length > 0) {
    lines.push('', 'Passed, not on every run:');
    for (const result of shaky) lines.push(`  ${result.id}: ${result.passes}/${result.runs} (${result.reason})`);
  }
  return lines.join('\n');
}

function normalizeSingleLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
