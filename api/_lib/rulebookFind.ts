// What the rulebook search (#391) keeps: Claude's candidates, read as outside input. Our code
// ranks them: publisher's own site, a site Claude names, then others. Imports only zod.
//
// Candidate text is short and free of links, markup and @names: nothing a page said reaches
// the page verbatim.

import { replaceLinks } from '../../shared/markup.ts';
import { z } from 'zod';

/** Where a copy came from, best first; the review marks the last two. */
const SOURCES = ['publisher-list', 'named-publisher', 'elsewhere'] as const;
type Source = (typeof SOURCES)[number];

/** What the owner is told about a copy's source, in the review. */
export const SOURCE_WORDS: Record<Source, string> = {
  'publisher-list': "The publisher's own site",
  'named-publisher': "Said to be the publisher's site, not on our list",
  elsewhere: "Not the publisher's: a copy from another site",
};

/** The most candidates kept: the pick and two runners-up. */
const CANDIDATES_MAX = 3;
const FIELD_MAX = 240;

/** One yes/no judgement and its reason, in Claude's own words. */
const judged = z.object({ ok: z.boolean(), note: z.string() });

/** The shape the model reports each candidate in (its tool's input schema holds the same). */
const candidateShape = z.object({
  url: z.string(),
  publisher: z.string(),
  /** Whether the site hosting it is the publisher's. */
  publisherSite: z.boolean(),
  game: judged,
  edition: judged,
  english: judged,
  complete: judged,
  /** Claude couldn't open the PDF, so its edition, language and completeness judgments are guesses. */
  unreadable: z.boolean(),
  pages: z.number().int().min(0).max(2000).nullable(),
});
type ReportedCandidate = z.infer<typeof candidateShape>;

/** What the tool is given: the candidates, best first by Claude's reckoning. */
const reportShape = z.object({ candidates: z.array(candidateShape).max(10) });

/** The JSON Schema of the report tool, as the API takes it. */
export const REPORT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['candidates'],
  properties: {
    candidates: {
      // No maxItems: a strict tool's schema can't carry it (the API answers 400); reportShape caps at 10.
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'url',
          'publisher',
          'publisherSite',
          'game',
          'edition',
          'english',
          'complete',
          'unreadable',
          'pages',
        ],
        properties: {
          url: { type: 'string' },
          publisher: { type: 'string' },
          publisherSite: { type: 'boolean' },
          game: {
            type: 'object',
            additionalProperties: false,
            required: ['ok', 'note'],
            properties: { ok: { type: 'boolean' }, note: { type: 'string' } },
          },
          edition: {
            type: 'object',
            additionalProperties: false,
            required: ['ok', 'note'],
            properties: { ok: { type: 'boolean' }, note: { type: 'string' } },
          },
          english: {
            type: 'object',
            additionalProperties: false,
            required: ['ok', 'note'],
            properties: { ok: { type: 'boolean' }, note: { type: 'string' } },
          },
          complete: {
            type: 'object',
            additionalProperties: false,
            required: ['ok', 'note'],
            properties: { ok: { type: 'boolean' }, note: { type: 'string' } },
          },
          unreadable: { type: 'boolean' },
          pages: { type: ['integer', 'null'] },
        },
      },
    },
  },
} as const;

/** The publisher list and blocked hosts (scripts/rulebook-sources.json). */
export interface Sources {
  publishers: Record<string, string[]>;
  blocked: string[];
}

/** A candidate as kept: sanitised, ranked, its link whole. */
export interface Candidate extends Omit<ReportedCandidate, 'url'> {
  url: string;
  host: string;
  source: Source;
  /** Whether every judgement held. */
  allOk: boolean;
}

// Planted content removed whole from Claude's fields (a Markdown link keeps its text).
const PLANTED: Array<[RegExp, (found: string) => string]> = [
  [/<[^>]*>?/g, () => ' '],
  [/&#?[a-z0-9]+;/gi, () => ' '],
  [/\S+/g, (token) => (token.includes('://') ? ' ' : token)],
  [/\bwww\.\S*/gi, () => ' '],
  // An `@` with something on each side.
  [/\S+/g, (token) => (token.slice(1, -1).includes('@') ? ' ' : token)],
  [/@\S*/g, () => ' '],
  [/`/g, () => ' '],
];

/** A field for the owner: one line, planted markup and links removed, tidied, cut short. */
export function plain(text: string): string {
  let t = replaceLinks(text, (label) => label);
  for (const [re, by] of PLANTED) t = t.replace(re, by);
  return t.replace(/\s+/g, ' ').trim().slice(0, FIELD_MAX).trimEnd();
}

/** The host of an https link with no credentials or port, lower case; null for anything else. */
export function httpsHost(link: string): string | null {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username !== '' || u.password !== '' || u.port !== '') return null;
  return u.hostname.toLowerCase();
}

/** Whether `host` is `domain` or one of its subdomains. */
const onDomain = (host: string, domain: string): boolean => host === domain || host.endsWith(`.${domain}`);

/** Whether the host is one the search may never return. */
const isBlocked = (host: string, blocked: readonly string[]): boolean => blocked.some((d) => onDomain(host, d));

/** Where a copy at `host` ranks, for the publisher Claude named. */
function sourceOf(host: string, publisher: string, claimsOwn: boolean, sources: Sources): Source {
  const listed = sources.publishers[publisher.trim().toLowerCase()] ?? [];
  if (listed.some((d) => onDomain(host, d))) return 'publisher-list';
  return claimsOwn ? 'named-publisher' : 'elsewhere';
}

/**
 * Whether a candidate may be offered. An unopenable one stands on the game alone, for the owner
 * to judge, ranked below any Claude read and passed.
 */
const passes = (c: ReportedCandidate): boolean =>
  c.unreadable ? c.game.ok : c.game.ok && c.edition.ok && c.english.ok && c.complete.ok;

const judgement = (j: { ok: boolean; note: string }) => ({ ok: j.ok, note: plain(j.note) });

/**
 * Claude's report, kept: https, unblocked, plain text; publisher list, named publisher,
 * elsewhere, passing ones first per rank, at most CANDIDATES_MAX. A passing copy beats a
 * better-sourced failing one. Never throws.
 */
export function rank(reported: unknown, sources: Sources): Candidate[] {
  const shaped = reportShape.safeParse(reported);
  if (!shaped.success) return [];
  const seen = new Set<string>();
  const kept: Candidate[] = [];
  for (const c of shaped.data.candidates) {
    const host = httpsHost(c.url);
    if (host === null || isBlocked(host, sources.blocked) || seen.has(c.url)) continue;
    seen.add(c.url);
    const publisher = plain(c.publisher);
    kept.push({
      url: new URL(c.url).href,
      host,
      publisher,
      publisherSite: c.publisherSite,
      source: sourceOf(host, c.publisher, c.publisherSite, sources),
      game: judgement(c.game),
      edition: judgement(c.edition),
      english: judgement(c.english),
      complete: judgement(c.complete),
      unreadable: c.unreadable,
      pages: c.pages,
      allOk: passes(c),
    });
  }
  const order = (c: Candidate) => (c.allOk ? (c.unreadable ? 3 : 0) : 6) + SOURCES.indexOf(c.source);
  return kept.sort((a, b) => order(a) - order(b)).slice(0, CANDIDATES_MAX);
}

/** The pick: the first candidate, only if every judgement held; otherwise nothing was right. */
export const pick = (ranked: readonly Candidate[]): Candidate | null => (ranked[0]?.allOk ? ranked[0] : null);

/** A judgement as read back from a stored review: its note plain again, as the page shows it. */
const readJudged = z.object({ ok: z.boolean(), note: z.string().transform(plain) });

/**
 * A stored review as the site reads it. It holds a model's words from web pages, so: https link,
 * host matching, plain text.
 */
export const reviewFile = z
  .object({
    game: z.string(),
    pick: z.object({
      url: z.string().refine((u) => httpsHost(u) !== null, 'not an https link'),
      host: z.string(),
      publisher: z.string().transform(plain),
      source: z.enum(SOURCES),
      game: readJudged,
      edition: readJudged,
      english: readJudged,
      complete: readJudged,
      unreadable: z.boolean().default(false),
      pages: z.number().int().nullable(),
    }),
    sourceWords: z.string().transform(plain),
    size: z.number().int(),
    hash: z.string(),
  })
  .refine((r) => httpsHost(r.pick.url) === r.pick.host, "the host is not the link's");
export type Review = z.infer<typeof reviewFile> & { runnersUp: Candidate[] };
