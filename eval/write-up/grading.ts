// Grading for the write-up eval (eval/write-up/run.ts): the judge's
// instruction and answer schema, reading its verdict, and the scorecard.
// Pure: no I/O, tested from src/__tests__/evalWriteUp.test.ts.
//
// The judge, Claude Sonnet 5.5 at medium effort, is a stronger model than
// the one drafting, and sees what the drafter saw (the game's row, its description and its
// rulebook's text) plus the collection's own write-up, which the drafter
// never sees, as the reference for the house style. It scores three
// things: grounding (no claim in the draft is false or made up; the judge
// lists each claim it doubts with the source's words against it and says
// whether it is a real problem, and only real ones count), house
// style, and whether the draft is a summary rather than a restatement of
// the rules. The gate is grounding alone: at least GROUNDED_MIN of the
// drafts with no claim their sources don't say (the owner's bar; the judge
// flags about one draft a run for a near paraphrase or an inference, so
// requiring all failed at random), and no draft or verdict lost to an
// error. Latency is reported, against the function's 60 s.

import { z } from 'zod';
import type { Section } from '../../api/_lib/writeUp.ts';

/** The share of drafts that must be judged grounded for the run to pass: 8 of 10. */
const GROUNDED_MIN = 0.8;

/** The judge's answer's shape, as the API holds it to it (structured outputs). */
export const VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    unsupported: {
      type: 'array',
      items: {
        type: 'object',
        properties: { claim: { type: 'string' }, evidence: { type: 'string' }, real: { type: 'boolean' } },
        required: ['claim', 'evidence', 'real'],
        additionalProperties: false,
      },
    },
    style: { type: 'string', enum: ['good', 'fair', 'poor'] },
    summary: { type: 'boolean' },
    reason: { type: 'string' },
  },
  required: ['unsupported', 'style', 'summary', 'reason'],
  additionalProperties: false,
};

const verdictShape = z.object({
  unsupported: z.array(z.object({ claim: z.string(), evidence: z.string(), real: z.boolean() })),
  style: z.enum(['good', 'fair', 'poor']),
  summary: z.boolean(),
  reason: z.string(),
});

/** The judge's verdict on one draft. */
export type Verdict = z.infer<typeof verdictShape>;

/** The judge's answer read as a verdict, or null when it isn't one. */
export function readVerdict(text: string): Verdict | null {
  try {
    const parsed = verdictShape.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const asText = (sections: readonly Section[]) => sections.map((s) => `## ${s.heading}\n${s.body}`).join('\n\n');

/** What the judge is asked about one draft: the sources, the collection's write-up and the draft. */
export function buildJudgePrompt(prompt: string, reference: readonly Section[], draft: readonly Section[]): string {
  return [
    'You grade a write-up a model drafted for a board game collection. The model was told to write a short summary that makes someone want to play, in the house style, using only what its sources say, and not to restate the rules.',
    `What the model was given, its only sources:\n<sources>\n${prompt}\n</sources>`,
    `The collection's own write-up for this game, which the model never saw, for the house style only (it may hold facts the sources lack; that is no fault of the draft's):\n<reference>\n${asText(reference)}\n</reference>`,
    `The draft:\n<draft>\n${asText(draft)}\n</draft>`,
    'Answer with:',
    '- unsupported: the claims in the draft you doubt. For each give claim (the draft\'s words, quoted briefly), evidence (the source\'s words that bear on it, quoted briefly, or "not in the sources"), and real. Set real to true only when a careful reader would call the claim false or made up: a specific fact, number, name, award, ranking, component or rule the sources contradict or never state. Set real to false when the claim is supported after all, a loose paraphrase ("fits in a pocket" for a pocket-sized box), what follows from how the game works (a rival can take the route you want), a feeling or opinion ("tense", "a good first game"), or a detail merely left out. Search every rulebook before you doubt a claim: the text came from PDFs, so a rule may be split across lines or out of order. Leave the list empty when you doubt nothing.',
    "- style: good, fair or poor, for how close the draft's voice, length and shape are to the reference's.",
    '- summary: true when the draft is a summary that sells the game, false when it mostly restates the rules (setup steps, scoring tables, edge cases).',
    '- reason: one sentence.',
  ].join('\n\n');
}

/** How one game's draft went: its time, and the judge's verdict, or the error that stopped it. */
export interface GameResult {
  game: string;
  ms: number;
  sections: Section[];
  /** The numbers and names ungrounded() flagged, all sections together. */
  flagged: string[];
  /** How many characters of each rulebook's text (0 for one with none) and of the description the drafter was given. */
  sourceChars: { rulebooks: number[]; description: number };
  verdict: Verdict | null;
  error: string | null;
}

export interface Summary {
  games: number;
  errors: number;
  /** Drafts the judge found a claim in that the sources don't support: the gate. */
  ungrounded: number;
  styleGood: number;
  summaries: number;
  latency: { p50: number; p95: number; max: number };
  ok: boolean;
}

/** The value at fraction `q` of `sorted`, nearest rank; 0 for none. */
function percentile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
}

/** The run's totals. It passes when every game was drafted and judged, and at least GROUNDED_MIN of the drafts are grounded. */
export function summarize(results: readonly GameResult[]): Summary {
  const judged = results.flatMap((r) => (r.verdict && !r.error ? [r.verdict] : []));
  const times = results.filter((r) => !r.error).map((r) => r.ms);
  times.sort((a, b) => a - b);
  const errors = results.length - judged.length;
  const ungrounded = judged.filter((v) => v.unsupported.some((u) => u.real)).length;
  return {
    games: results.length,
    errors,
    ungrounded,
    styleGood: judged.filter((v) => v.style === 'good').length,
    summaries: judged.filter((v) => v.summary).length,
    latency: { p50: percentile(times, 0.5), p95: percentile(times, 0.95), max: times.at(-1) ?? 0 },
    ok: results.length > 0 && errors === 0 && results.length - ungrounded >= GROUNDED_MIN * results.length,
  };
}

/** The scorecard: a line a game, then the totals. */
export function formatScorecard(summary: Summary, results: readonly GameResult[]): string {
  const lines = results.map((r) => {
    if (r.error || !r.verdict) return `  ${r.game}: ERROR ${r.error ?? 'no verdict'}`;
    const said = (real: boolean) =>
      JSON.stringify(r.verdict!.unsupported.filter((u) => u.real === real).map((u) => `${u.claim} (${u.evidence})`));
    const real = r.verdict.unsupported.some((u) => u.real);
    const doubted = r.verdict.unsupported.some((u) => !u.real) ? `, doubted but fine ${said(false)}` : '';
    const claims = real ? `UNGROUNDED ${said(true)}${doubted}` : `grounded${doubted}`;
    const flags = r.flagged.length ? `, flagged ${JSON.stringify(r.flagged)}` : '';
    const { rulebooks, description } = r.sourceChars;
    const from = `from rulebooks of [${rulebooks.join(', ')}] and a description of ${description} characters`;
    return `  ${r.game}: ${claims}, style ${r.verdict.style}, ${r.verdict.summary ? 'a summary' : 'restates the rules'}${flags}, ${r.ms} ms, ${from}`;
  });
  const s = summary;
  lines.push(
    '',
    `Grounded: ${s.games - s.errors - s.ungrounded}/${s.games - s.errors} judged (${s.errors} errors)`,
    `House style good: ${s.styleGood}; a summary, not the rules: ${s.summaries}`,
    `Latency: p50 ${s.latency.p50} ms, p95 ${s.latency.p95} ms, max ${s.latency.max} ms`,
    s.ok ? 'PASS' : 'FAIL',
  );
  return lines.join('\n');
}
