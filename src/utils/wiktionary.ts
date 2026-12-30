/**
 * Reads Wiktionary's definition API (/page/definition/<word>), `en` senses only. A word is playable
 * if some sense:
 * - is English, not Translingual;
 * - isn't a proper noun, abbreviation, symbol, letter, contraction, affix or phrase;
 * - has a definition that isn't empty, a misspelling, abbreviation, initialism, acronym,
 *   contraction or case variant.
 *
 * Inflections, variants, archaic, dialect and interjection senses count. Lookups are case-sensitive
 * ("london" 404s). The checker rejects single letters first.
 */

/** One part of speech's definitions, as plain text, for the checker to show. */
import { trimEndOf } from '../../shared/trim';
import { must } from '../../shared/must.ts';

export interface Meaning {
  partOfSpeech: string;
  definitions: { definition: string; example?: string }[];
}

/** Wiktionary's verdict: playable with meanings (by part of speech, in order), or not. */
export type Reading = { playable: true; meanings: Meaning[] } | { playable: false };

// A title of letters filed as a phrase is one written without dots ("etc").
const EXCLUDED_POS = new Set([
  'proper noun',
  'abbreviation',
  'initialism',
  'acronym',
  'symbol',
  'letter',
  'contraction',
  'prefix',
  'suffix',
  'infix',
  'interfix',
  'circumfix',
  'phrase',
]);

// A short form ("govt") fails; a clipping ("info") still counts.
const NOT_A_WORD = /^(?:\w+ )?(?:misspelling|abbreviation|initialism|acronym|contraction) of\b/i;
// Case variants ("asap", "tv") are names or abbreviations.
const LETTER_CASE = /^alternative letter-case form of\b/i;
const ALTERNATIVE = /^alternative (?:form|spelling) of (\S+)/i;

/** The page a word's definitions come from, for the attribution link. */
export function wiktionaryPage(word: string): string {
  return `https://en.wiktionary.org/wiki/${encodeURIComponent(word)}`;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Decodes the HTML entities a definition can hold. */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = must(name[1]).toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/**
 * A definition's HTML as one text line, without sub-senses, stylesheets or tags, entities decoded.
 */
export function htmlToText(html: string): string {
  const own = must(html.split(/<(?:ol|ul|dl)\b/i)[0]);
  return decodeEntities(stripTags(own)).replace(/\s+/g, ' ').trim();
}

/**
 * Text between tags in one pass, skipping `<style>` blocks; unclosed tags end it. A scan, since
 * regex can be fooled by `<scr<script>ipt>`; rendered as text anyway.
 */
function stripTags(html: string): string {
  const lower = html.toLowerCase();
  let text = '';
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf('<', at);
    if (open === -1) return text + html.slice(at);
    text += html.slice(at, open);
    const from = lower.startsWith('<style', open) ? lower.indexOf('</style', open) : open;
    const close = from === -1 ? -1 : html.indexOf('>', from);
    if (close === -1) return text;
    at = close + 1;
  }
  return text;
}

/** Whether a definition, as text, makes the word playable. */
function isPlayableDefinition(text: string, word: string): boolean {
  if (!text || NOT_A_WORD.test(text) || LETTER_CASE.test(text)) return false;
  const found = ALTERNATIVE.exec(text)?.[1];
  const target = found === undefined ? undefined : trimEndOf(found, /[.,;:]/);
  return !(target && target !== word && target.toLowerCase() === word);
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function firstExample(v: Record<string, unknown>): string | undefined {
  const examples = v.parsedExamples;
  const parsed: unknown = Array.isArray(examples) ? examples[0] : undefined;
  const html = isObject(parsed) && typeof parsed.example === 'string' ? parsed.example : undefined;
  const text = html === undefined ? '' : htmlToText(html);
  return text || undefined;
}

function parseSense(v: unknown): Meaning | null {
  if (!isObject(v) || typeof v.partOfSpeech !== 'string' || !Array.isArray(v.definitions)) return null;
  const definitions = [];
  const senses: unknown[] = v.definitions;
  for (const d of senses) {
    if (!isObject(d) || typeof d.definition !== 'string') return null;
    definitions.push({ definition: htmlToText(d.definition), example: firstExample(d) });
  }
  return { partOfSpeech: v.partOfSpeech, definitions };
}

/**
 * Whether a 404's body is the definition API saying it has no such page,
 * `{ status: 404, type: ... }`. A route Wikimedia has retired or moved
 * answers `{ httpCode: 404, httpReason: 'Not Found' }` instead, which says
 * nothing about the word.
 */
export function isMissingPage(data: unknown): boolean {
  return isObject(data) && data.status === 404;
}

/**
 * Reads a 200 body from the definition API for `word` (lowercase, as looked
 * up). Null when the body isn't shaped as expected, which says nothing about
 * the word. A body without English senses reads as not playable.
 */
export function readDefinitions(data: unknown, word: string): Reading | null {
  if (!isObject(data)) return null;
  if (data.en === undefined) return { playable: false };
  if (!Array.isArray(data.en)) return null;

  const byPos = new Map<string, Meaning['definitions']>();
  const entries: unknown[] = data.en;
  for (const raw of entries) {
    // Another language's sense is skipped before it's read, so its shape
    // can't spoil the English ones. One with no language field sits under
    // `en`, so it is taken as English.
    if (isObject(raw) && typeof raw.language === 'string' && raw.language !== 'English') continue;
    const sense = parseSense(raw);
    if (!sense) return null;
    const pos = sense.partOfSpeech.toLowerCase();
    if (EXCLUDED_POS.has(pos)) continue;
    const kept = sense.definitions.filter((d) => isPlayableDefinition(d.definition, word));
    if (kept.length === 0) continue;
    byPos.set(pos, [...(byPos.get(pos) ?? []), ...kept]);
  }
  if (byPos.size === 0) return { playable: false };
  return {
    playable: true,
    meanings: [...byPos].map(([partOfSpeech, definitions]) => ({ partOfSpeech, definitions })),
  };
}
