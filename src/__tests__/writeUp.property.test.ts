// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { writeUpRuleProblems } from '../../api/_db/collectionRules';
import {
  parseDraft,
  plainRulesText,
  sectionsProblem,
  ungrounded,
  type Section,
  type WriteUpSource,
  SHORT_LINE_MAX,
  SHORT_LINE_MIN,
  shortProblem,
} from '../../api/_lib/writeUp';

// Model answers (writeUp.ts) are outside input: any string or near-schema
// JSON.

/** A heading or body as a model might write one: any text, markup, blanks and line breaks included. */
const text = fc.oneof(
  fc.string({ unit: 'grapheme', maxLength: 80 }),
  fc.constantFrom('', '   ', '<b>bold</b>', 'Fish &amp; chips', 'Line one\nline two', 'Same'),
  fc.string({ minLength: 990, maxLength: 1100 }),
);
const sectionLike = fc.record({ heading: text, body: text });

/** What parseDraft may be handed: any string, any JSON, or JSON shaped like a draft. */
const answers = fc.oneof(
  fc.string(),
  fc.json(),
  fc.array(sectionLike, { maxLength: 7 }).map((sections) => JSON.stringify({ sections })),
);

/** Plain words around a planted link, address or `@name`, spaced off from them. */
const plain = fc.stringMatching(/^[A-Za-z ,.]{0,40}$/);
const planted = fc.oneof(
  fc.webUrl(),
  fc.emailAddress(),
  fc.stringMatching(/^@[A-Za-z0-9_]{1,15}$/),
  fc.tuple(fc.stringMatching(/^[a-z ]{0,10}$/), fc.webUrl()).map(([label, url]) => `[${label}](${url})`),
  fc.domain().map((domain) => `www.${domain}`),
  fc.stringMatching(/^[a-z][a-z0-9-]{0,10}$/).map((name) => `${name}.com`),
);

describe('parseDraft, for any answer', () => {
  it('never throws, and returns only sections the section rules accept', async () => {
    await fc.assert(
      fc.property(answers, (answer) => {
        const parsed = parseDraft(answer);
        if ('refused' in parsed) {
          expect(parsed.refused).not.toBe('');
          return;
        }
        // collectionRules.ts's rules, which every game's write-up keeps, and the caps.
        expect(writeUpRuleProblems(parsed.sections)).toEqual([]);
        expect(sectionsProblem(parsed.sections)).toBeNull();
      }),
      { numRuns: 500 },
    );
  });

  it('reads back any write-up that keeps the rules, as it was written', async () => {
    const plain = fc
      // No dot but at the end, as "a.us" is a domain, which a write-up never holds.
      .stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ,!?'-]{0,40}\.?$/)
      .map((s) => s.trim())
      // "www." reads as the start of an address, which a write-up never holds either.
      .filter((s) => s !== '' && !/\bwww\./i.test(s));
    const writeUps = fc.uniqueArray(fc.record({ heading: plain, body: plain }), {
      minLength: 1,
      maxLength: 5,
      selector: (s) => s.heading,
    });
    await fc.assert(
      fc.property(writeUps, (sections) => {
        expect(parseDraft(JSON.stringify({ sections }))).toMatchObject({ sections });
      }),
    );
  });
});

/** Source text: words, some capitalised, numbers and punctuation, over several lines. */
const sourceText = fc
  .array(
    fc.oneof(
      fc.stringMatching(/^[A-Za-zÀ-ÿ][a-zà-ÿ'-]{0,10}$/),
      fc.stringMatching(/^[A-Z][a-z]{1,8}('s)?[.,:!?]?$/),
      fc.stringMatching(/^\d{1,4}([.,]\d{1,3})?[.,]?$/),
      fc.constantFrom(
        '—',
        '(',
        ')',
        '"',
        '2–4',
        '30–45',
        '5×5',
        'players',
        'minutes',
        'hours',
        '-minute',
        'to',
        '1,000',
      ),
    ),
    { minLength: 1, maxLength: 60 },
  )
  .chain((words) =>
    fc
      .array(fc.constantFrom(' ', '\n', '  '), { minLength: words.length, maxLength: words.length })
      .map((gaps) => words.map((w, i) => w + gaps[i]).join('')),
  );

describe('parseDraft, for a draft a source has planted something in', () => {
  it('refuses any link, address or @name, in a heading or a body', async () => {
    await fc.assert(
      fc.property(plain, planted, plain, fc.boolean(), (before, thing, after, inHeading) => {
        const text = `${before} ${thing} ${after}`.trim();
        const section = inHeading
          ? { heading: text.slice(0, 60).trim() || thing, body: 'Body.' }
          : { heading: 'H', body: text };
        fc.pre(section.heading.includes(thing) || section.body.includes(thing));
        const parsed = parseDraft(JSON.stringify({ sections: [section] }));
        expect('refused' in parsed && /link|markup|longer/.test(parsed.refused)).toBe(true);
      }),
    );
  });
});

/** Sources as a game holds them; `players` names every number, since counts must match. */
const sourceOf = (texts: string[]): WriteUpSource => ({
  name: texts[0],
  players:
    texts
      .join(' ')
      .match(/\d+(?:[.,]\d+)*/g)
      ?.join('–') ?? null,
  dur: null,
  description: texts[1] ?? '',
  rulebooks: texts.slice(2),
});

describe('ungrounded', () => {
  it('finds nothing in a draft built only from the sources’ own words', async () => {
    await fc.assert(
      fc.property(
        fc.array(sourceText, { minLength: 1, maxLength: 3 }),
        fc.array(fc.tuple(fc.nat(), fc.nat(), fc.array(fc.nat(), { minLength: 1, maxLength: 30 })), {
          minLength: 1,
          maxLength: 4,
        }),
        (sources, picks) => {
          // The words as the model reads them: the rulebooks as plain prose.
          const seen = sources.map((s, i) => (i < 2 ? s : plainRulesText(s)));
          const words = seen.flatMap((s) => s.split(/\s+/)).filter((w) => w !== '');
          fc.pre(words.length > 0);
          const pick = (n: number) => words[n % words.length];
          const sections: Section[] = picks.map(([h, , body]) => ({
            heading: pick(h),
            body: body.map(pick).join(' '),
          }));
          expect(ungrounded(sections, sourceOf(sources))).toEqual(sections.map(() => []));
        },
      ),
      // The run that failed in CI (seed -1772775857): "À-" and "ß" across a line break were once fused into "Àß".
      { examples: [[['0 ', 'Aa ', '0 À-\nß Aa '], [[0, 0, [0, 154978851, 0]]]]] },
    );
  });

  it('flags any count of players whose numbers the row lacks, whatever the rulebook says', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 5, max: 99 }), sourceText, (n, text) => {
        const game = { ...sourceOf(['Game', text, `Up to ${n} players.`]), players: '1–4' };
        expect(ungrounded([{ heading: 'Game', body: `${n} players` }], game)[0]).toContain(`${n} players`);
      }),
    );
  });

  it('never throws, and flags each word at most once a section', async () => {
    await fc.assert(
      fc.property(
        fc.array(sectionLike, { maxLength: 4 }),
        fc.array(fc.string(), { maxLength: 3 }),
        (sections, sources) => {
          const flagged = ungrounded(sections, sourceOf(sources.length ? sources : ['']));
          expect(flagged).toHaveLength(sections.length);
          for (const words of flagged) expect(new Set(words).size).toBe(words.length);
        },
      ),
    );
  });
});

// A rulebook's text is what a PDF gave up: any text, its pages marked.
const rulesLike = fc.oneof(
  fc.string({ unit: 'grapheme', maxLength: 300 }),
  fc
    .array(
      fc.oneof(
        fc.stringMatching(/^[A-Za-z]{1,12}$/),
        fc.constantFrom(' ', '  ', '\n', '\n\n', '\r\n', '-\n', '- \n ', '\t', '[Page 3]', '\n[Page 12]\n', 'é', '7'),
      ),
      { maxLength: 60 },
    )
    .map((parts) => parts.join('')),
);
const lettersDigitsHyphens = (text: string) => text.replace(/[^\p{L}\p{N}-]/gu, '');
const withoutMarkers = (text: string) => text.replace(/^[ \t]*\[Page \d+\][ \t]*$/gm, '');

describe('plainRulesText', () => {
  it('never throws, and tidying twice changes nothing more', async () => {
    await fc.assert(
      fc.property(rulesLike, (text) => {
        const once = plainRulesText(text);
        expect(plainRulesText(once)).toBe(once);
      }),
    );
  });

  it('keeps every letter, digit and hyphen but the page markers, in order', async () => {
    await fc.assert(
      fc.property(rulesLike, (text) => {
        expect(lettersDigitsHyphens(plainRulesText(text))).toBe(
          lettersDigitsHyphens(withoutMarkers(text.replace(/\r\n?/g, '\n'))),
        );
      }),
    );
  });

  it('leaves no line break inside a paragraph and no blank paragraph', async () => {
    await fc.assert(
      fc.property(rulesLike, (text) => {
        const plain = plainRulesText(text);
        if (plain === '') return;
        for (const paragraph of plain.split('\n\n')) {
          expect(paragraph).not.toMatch(/\n|^\s|\s$/);
          expect(paragraph).not.toBe('');
        }
      }),
    );
  });
});
describe('shortProblem, for any line', () => {
  it('never throws, and a line it keeps is in the band, one line, with no quote, markup or link', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (text) => {
        const judge = () => shortProblem(text.trim());
        expect(judge).not.toThrow();
        if (judge() !== null) return;
        const line = text.trim();
        expect(line.length).toBeGreaterThanOrEqual(SHORT_LINE_MIN);
        expect(line.length).toBeLessThanOrEqual(SHORT_LINE_MAX);
        expect(line).not.toMatch(/[\r\n"<>@*`]|:\/\//);
      }),
      { numRuns: 500 },
    );
  });

  it('keeps any plain sentence in the band', async () => {
    const word = fc.stringMatching(/^[A-Za-z]{2,9}$/);
    await fc.assert(
      fc.property(fc.array(word, { minLength: 9, maxLength: 12 }), (words) => {
        const line = `${words.join(' ')}.`.slice(0, SHORT_LINE_MAX);
        fc.pre(line.length >= SHORT_LINE_MIN && line.endsWith('.') && !line.endsWith(' .'));
        fc.pre(!/\.[a-z]/i.test(line));
        // A sentence ending in the word "www" reads as the start of an address, and is refused.
        fc.pre(!/\bwww\./i.test(line));
        expect(shortProblem(line)).toBeNull();
      }),
    );
  });

  it('refuses a sentence whose last word starts an address', () => {
    expect(shortProblem('Trade sheep and brick to build roads across the island of www.')).toBe(
      'the one-line description holds a link, an address or an @name',
    );
  });
});
