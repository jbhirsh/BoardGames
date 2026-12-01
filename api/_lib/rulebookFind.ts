// What the fill-in run's rulebook search (scripts/find-rulebook.ts, #391)
// takes from Claude and keeps: the candidates it reports through its one
// tool, each read as outside input (a model's answer, built from web pages),
// and ranked by what our code, not the model, decides: the publisher's own
// site first, then a site Claude names as the publisher's, then anywhere
// else. Pure: no network, no clock. Imports nothing of the app's own but
// zod, as the script loads it under plain Node.
//
// A candidate's text fields are Claude's words about a page: kept short,
// plain and free of links, markup and @names, because the review shows them
// to the owner and nothing a web page said reaches the page verbatim.

import { z } from 'zod';

/** Where a copy came from, best first; the review marks the last two. */
export const SOURCES = ['publisher-list', 'named-publisher', 'elsewhere'] as const;
export type Source = (typeof SOURCES)[number];

/** What the owner is told about a copy's source, in the review. */
export const SOURCE_WORDS: Record<Source, string> = {
  'publisher-list': "The publisher's own site",
  'named-publisher': "Said to be the publisher's site, not on our list",
  elsewhere: "Not the publisher's: a copy from another site",
};

/** The most candidates kept: the pick and two runners-up. */
export const CANDIDATES_MAX = 3;
const FIELD_MAX = 240;

/** One yes/no judgement and its reason, in Claude's own words. */
const judged = z.object({ ok: z.boolean(), note: z.string() });

/** The shape the model reports each candidate in (its tool's input schema holds the same). */
export const candidateShape = z.object({
  url: z.string(),
  publisher: z.string(),
  /** Whether the site hosting it is the publisher's. */
  publisherSite: z.boolean(),
  game: judged,
  edition: judged,
  english: judged,
  complete: judged,
  /** Whether Claude could not open the PDF to read it, so what it judged of the edition, language and completeness is a guess. */
  unreadable: z.boolean(),
  pages: z.number().int().min(0).max(2000).nullable(),
});
export type ReportedCandidate = z.infer<typeof candidateShape>;

/** What the tool is given: the candidates, best first by Claude's reckoning. */
export const reportShape = z.object({ candidates: z.array(candidateShape).max(10) });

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

// What a field of Claude's never holds, as a page could plant it, each removed whole: a Markdown link (its text stays), a tag or the start of one, an entity, a link, an address, an @name, a backtick.
const PLANTED: Array<[RegExp, string]> = [
  [/\[([^\]]*)\]\([^)]*\)/g, '$1'],
  [/<[^>]*>?/g, ' '],
  [/&#?[a-z0-9]+;/gi, ' '],
  [/\S*:\/\/\S*/g, ' '],
  [/\bwww\.\S*/gi, ' '],
  [/\S+@\S+/g, ' '],
  [/@\S*/g, ' '],
  [/`/g, ' '],
];

/** A field as shown to the owner: its line broken to one, planted markup or links removed, its space tidied, cut short. */
export function plain(text: string): string {
  let t = text;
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
export const onDomain = (host: string, domain: string): boolean => host === domain || host.endsWith(`.${domain}`);

/** Whether the host is one the search may never return. */
export const isBlocked = (host: string, blocked: readonly string[]): boolean => blocked.some((d) => onDomain(host, d));

/** Where a copy at `host` ranks, for the publisher Claude named. */
export function sourceOf(host: string, publisher: string, claimsOwn: boolean, sources: Sources): Source {
  const listed = sources.publishers[publisher.trim().toLowerCase()] ?? [];
  if (listed.some((d) => onDomain(host, d))) return 'publisher-list';
  return claimsOwn ? 'named-publisher' : 'elsewhere';
}

/**
 * Whether a candidate may be put up for approval. One Claude couldn't open
 * can't have its edition, language or completeness judged, so it stands on
 * the game alone and the owner judges the rest from its pages; it ranks
 * below any copy Claude did read and pass.
 */
const passes = (c: ReportedCandidate): boolean =>
  c.unreadable ? c.game.ok : c.game.ok && c.edition.ok && c.english.ok && c.complete.ok;

const judgement = (j: { ok: boolean; note: string }) => ({ ok: j.ok, note: plain(j.note) });

/**
 * What Claude reported, kept: each candidate https, not on a blocked host,
 * its text plain; ranked publisher list, named publisher, elsewhere, and
 * within a rank those whose every judgement held first; at most CANDIDATES_MAX.
 * A lower-ranked copy leads only because every higher-ranked one failed a
 * judgement (a copy that passes outranks a better-sourced one that fails). Never throws.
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

/** A judgement as read back from `review.json`: its note plain again, as the page shows it. */
const readJudged = z.object({ ok: z.boolean(), note: z.string().transform(plain) });

/**
 * What the preview writes to `review.json`, as the site reads it back. The file is an
 * artifact of the job that opens a stranger's PDF, so it is outside input: the link must
 * be https, the host the link's own, and every text plain, however the file came to be.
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
    pages: z.number().int(),
  })
  .refine((r) => httpsHost(r.pick.url) === r.pick.host, "the host is not the link's");
export type Review = z.infer<typeof reviewFile> & { runnersUp: Candidate[] };
