// Grading for the write-up eval (run.ts): judge prompt, schema, verdict and scorecard. Pure; tested in
// src/__tests__/evalWriteUp.test.ts.
//
// The judge compares drafts with the collection's own write-up, unseen by the drafter. It scores grounding, house
// style, and summary versus rule restatement. Only grounding gates: at least GROUNDED_MIN drafts clean, none lost to
// errors. Latency is reported.

import { z } from 'zod';
import { latencyOf, readJson } from '../shared.ts';
import type { Section } from '../../api/_lib/writeUp.ts';
import { present } from '../../shared/must.ts';

// The judge quotes the source for each doubted claim; only real ones count. The bar is the owner's, as
// requiring all drafts clean failed at random.
/** The share of drafts that must be judged grounded for the run to pass: 4 of 5 games. */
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
    repeats: { type: 'boolean' },
    reason: { type: 'string' },
  },
  required: ['unsupported', 'style', 'summary', 'repeats', 'reason'],
  additionalProperties: false,
};

const verdictShape = z.object({
  unsupported: z.array(z.object({ claim: z.string(), evidence: z.string(), real: z.boolean() })),
  style: z.enum(['good', 'fair', 'poor']),
  summary: z.boolean(),
  repeats: z.boolean(),
  reason: z.string(),
});

/** The judge's verdict on one draft. */
export type Verdict = z.infer<typeof verdictShape>;

/** The judge's answer read as a verdict, or null when it isn't one. */
export const readVerdict = (text: string): Verdict | null => readJson(verdictShape, text);

const asText = (sections: readonly Section[]) => sections.map((s) => `## ${s.heading}\n${s.body}`).join('\n\n');

/** What the judge is asked about one draft: the sources, the collection's write-up and the draft. */
export function buildJudgePrompt(
  prompt: string,
  reference: readonly Section[],
  draft: readonly Section[],
  short: string | null = null,
): string {
  return [
    'You grade a write-up a model drafted for a board game collection. The model was told to write a short summary that makes someone want to play, in the house style, using only what its sources say, and not to restate the rules.',
    `What the model was given, its only sources:\n<sources>\n${prompt}\n</sources>`,
    `The collection's own write-up for this game, which the model never saw, for the house style only (it may hold facts the sources lack; that is no fault of the draft's):\n<reference>\n${asText(reference)}\n</reference>`,
    `The draft:\n<draft>\n${short ? `One-line description: ${short}\n\n` : ''}${asText(draft)}\n</draft>`,
    'Answer with:',
    '- unsupported: the claims in the draft you doubt. For each give claim (the draft\'s words, quoted briefly), evidence (the source\'s words that bear on it, quoted briefly, or "not in the sources"), and real. Set real to true only when a careful reader would call the claim false or made up: a specific fact, number, name, award, ranking, component or rule the sources contradict or never state. Set real to false when the claim is supported after all, a loose paraphrase ("fits in a pocket" for a pocket-sized box), what follows from how the game works (a rival can take the route you want), a feeling or opinion ("tense", "a good first game"), or a detail merely left out. Search every rulebook before you doubt a claim: the text came from PDFs, so a rule may be split across lines or out of order. Leave the list empty when you doubt nothing.',
    "- style: good, fair or poor, for how close the draft's voice, length and shape are to the reference's.",
    '- summary: true when the draft is a summary that sells the game, false when it mostly restates the rules (setup steps, scoring tables, edge cases).',
    '- repeats: true when two sections of the draft, or a section and the one-line description, make the same point (for instance one section says the game is cooperative and another says it is fully cooperative); false when each makes its own.',
    '- reason: one sentence; when repeats is true, name the point made twice.',
  ].join('\n\n');
}

// What the owner's description rules ban (#516): players, playing time and awards, which the page shows. Narrow and
// judge-free: tripping on "winner of the trick" would fail paid runs at random.
const COUNT_BREAK_RE =
  /\b\d+\s*[–-]\s*\d+\s*(?:players?|minutes?|mins?)\b|\b(?:for|with|of)\s+\d+\+?\s+players\b|\bplays? in \d+\s*(?:minutes?|mins?)\b/i;
const AWARD_BREAK_RE = /\b(?:award-winning|award winner|spiel des jahres|kennerspiel|golden geek)\b/i;

/** What in `text` breaks the content rules: a count of players or a playing time, or an award. */
export function contentBreaks(text: string): string[] {
  return [COUNT_BREAK_RE, AWARD_BREAK_RE].flatMap((re) => text.match(re)?.[0] ?? []);
}

/** How one game's draft went: its time, and the judge's verdict, or the error that stopped it. */
export interface GameResult {
  game: string;
  ms: number;
  sections: Section[];
  /** The numbers and names ungrounded() flagged, all sections together. */
  flagged: string[];
  /** The one-line description, when the draft's kept the rules (shortProblem's); null when dropped. */
  short: string | null;
  /** What in the sections or the one-line description breaks the content rules (contentBreaks). */
  contentBreaks: string[];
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
  /** Drafts the judge found repeating a point across sections or the one-line description. */
  repeating: number;
  /** Drafts whose one-line description was dropped (outside the band, or breaking the rules). */
  noShort: number;
  /** Drafts that give a count of players, a playing time or an award. */
  breaks: number;
  latency: { p50: number; p95: number; max: number };
  ok: boolean;
}

/** The run's totals. It passes when every game was drafted and judged, and at least GROUNDED_MIN of the drafts are grounded. */
export function summarize(results: readonly GameResult[]): Summary {
  const judged = results.flatMap((r) => (r.verdict && !r.error ? [r.verdict] : []));
  const times = results.filter((r) => !r.error).map((r) => r.ms);
  const errors = results.length - judged.length;
  const ungrounded = judged.filter((v) => v.unsupported.some((u) => u.real)).length;
  const repeating = judged.filter((v) => v.repeats).length;
  const drafted = results.filter((r) => !r.error);
  const noShort = drafted.filter((r) => r.short === null).length;
  const breaks = drafted.filter((r) => r.contentBreaks.length > 0).length;
  return {
    games: results.length,
    errors,
    ungrounded,
    styleGood: judged.filter((v) => v.style === 'good').length,
    summaries: judged.filter((v) => v.summary).length,
    repeating,
    noShort,
    breaks,
    latency: latencyOf(times),
    ok:
      results.length > 0 &&
      errors === 0 &&
      results.length - ungrounded >= GROUNDED_MIN * results.length &&
      results.length - noShort >= GROUNDED_MIN * results.length &&
      results.length - breaks >= GROUNDED_MIN * results.length &&
      results.length - repeating >= GROUNDED_MIN * results.length,
  };
}

/** The scorecard: a line a game, a repeating draft's reason and text under its line, then the totals. */
export function formatScorecard(summary: Summary, results: readonly GameResult[]): string {
  const lines = results.map((r) => {
    if (r.error || !r.verdict) return `  ${r.game}: ERROR ${r.error ?? 'no verdict'}`;
    const said = (real: boolean) =>
      JSON.stringify(
        present(r.verdict)
          .unsupported.filter((u) => u.real === real)
          .map((u) => `${u.claim} (${u.evidence})`),
      );
    const real = r.verdict.unsupported.some((u) => u.real);
    const doubted = r.verdict.unsupported.some((u) => !u.real) ? `, doubted but fine ${said(false)}` : '';
    const claims = real ? `UNGROUNDED ${said(true)}${doubted}` : `grounded${doubted}`;
    const flags = r.flagged.length ? `, flagged ${JSON.stringify(r.flagged)}` : '';
    const { rulebooks, description } = r.sourceChars;
    const from = `from rulebooks of [${rulebooks.join(', ')}] and a description of ${description} characters`;
    const line = `  ${r.game}: ${claims}, style ${r.verdict.style}, ${r.verdict.summary ? 'a summary' : 'restates the rules'}${flags}, ${r.ms} ms, ${from}`;
    if (!r.verdict.repeats) return line;
    // The text behind a repeated point, so a failed run can be read without paying for another.
    const draft = JSON.stringify({ short: r.short, sections: r.sections });
    return `${line}\n    repeats a point: ${JSON.stringify(r.verdict.reason)}\n    draft: ${draft}`;
  });
  const s = summary;
  lines.push(
    '',
    `Grounded: ${s.games - s.errors - s.ungrounded}/${s.games - s.errors} judged (${s.errors} errors)`,
    `One-line description kept: ${s.games - s.errors - s.noShort}/${s.games - s.errors}; no player counts, times or awards: ${s.games - s.errors - s.breaks}/${s.games - s.errors}; no repeated points: ${s.games - s.errors - s.repeating}/${s.games - s.errors}`,
    `House style good: ${s.styleGood}; a summary, not the rules: ${s.summaries}`,
    `Latency: p50 ${s.latency.p50} ms, p95 ${s.latency.p95} ms, max ${s.latency.max} ms`,
    s.ok ? 'PASS' : 'FAIL',
  );
  return lines.join('\n');
}
