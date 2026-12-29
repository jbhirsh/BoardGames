// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { DOES_MAX, HOW_MAX, IDEAS_MAX, NAME_MAX, parseIdeas, plainField, WHY_MAX } from '../../api/_lib/toolIdeas';
import { ideaIssueUrl, ISSUES_NEW } from '../utils/toolIdeaIssue';

// Model answers (toolIdeas.ts) are outside input: planted links, mentions or
// markup never reach the sheet or issue.

/** A field as a model might write one: any text, a planted link, address, at-name or markup among plain words. */
const planted = fc.oneof(
  fc.webUrl(),
  fc.emailAddress(),
  fc.stringMatching(/^@[A-Za-z0-9_]{1,15}$/),
  fc.constantFrom(
    '<b>x</b>',
    '<img src=x onerror=y>',
    '```js\nalert(1)\n```',
    '`code`',
    '[a](http://b.test)',
    '&amp;',
    '<a',
    '</b',
    '<!--',
  ),
);
const field = fc.oneof(
  fc.string({ unit: 'grapheme', maxLength: 90 }),
  fc
    .tuple(fc.stringMatching(/^[A-Za-z ,.]{0,30}$/), planted, fc.stringMatching(/^[A-Za-z ,.]{0,30}$/))
    .map((parts) => parts.join(' ')),
);
const idea = fc.record({
  name: field,
  does: field,
  how: field,
  why: field,
});
const answers = fc.oneof(
  fc.string(),
  fc.json(),
  fc.array(idea, { maxLength: 8 }).map((ideas) => JSON.stringify({ ideas })),
);

/** What no saved field holds. */
const CLEAN = [/[a-z][a-z0-9+.-]*:\/\//i, /\bwww\./i, /@/, /<\/?[a-z!]/i, /`/, /\]\(/];

describe('parseIdeas, for any answer', () => {
  it.each([1, 2])('never throws, keeps at most three ideas, each plain and within its caps (part %i)', async () => {
    await fc.assert(
      fc.property(answers, fc.array(fc.string({ maxLength: 20 }), { maxLength: 4 }), (answer, seen) => {
        const parsed = parseIdeas(answer, seen);
        if ('refused' in parsed) {
          expect(parsed.refused).not.toBe('');
          return;
        }
        expect(parsed.ideas.length).toBeLessThanOrEqual(IDEAS_MAX);
        for (const kept of parsed.ideas) {
          expect(kept.name.length).toBeLessThanOrEqual(NAME_MAX);
          expect(kept.does.length).toBeLessThanOrEqual(DOES_MAX);
          expect(kept.how.length).toBeLessThanOrEqual(HOW_MAX);
          expect(kept.why.length).toBeLessThanOrEqual(WHY_MAX);
          for (const text of [kept.name, kept.does, kept.how, kept.why]) {
            expect(text).not.toBe('');
            expect(text).toBe(text.trim());
            for (const bad of CLEAN) expect(text).not.toMatch(bad);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  it('keeps no two ideas of one name', async () => {
    await fc.assert(
      fc.property(fc.array(idea, { maxLength: 8 }), (ideas) => {
        const parsed = parseIdeas(JSON.stringify({ ideas }));
        if ('refused' in parsed) return;
        const names = parsed.ideas.map((i) => i.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''));
        expect(new Set(names).size).toBe(names.length);
      }),
      { numRuns: 200 },
    );
  });
});

describe('plainField', () => {
  it('never throws, and what it leaves it leaves alone', async () => {
    await fc.assert(
      fc.property(field, (text) => {
        const once = plainField(text);
        expect(plainField(once)).toBe(once);
        for (const bad of CLEAN) expect(once).not.toMatch(bad);
      }),
      { numRuns: 500 },
    );
  });
});

describe('ideaIssueUrl, for any idea', () => {
  it('is GitHub’s new-issue page, and reads back the title and body it was given', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 40 }), field, field, field, (game, name, does, why) => {
        const link = new URL(ideaIssueUrl(game, { name, does, why }));
        expect(`${link.origin}${link.pathname}`).toBe(ISSUES_NEW);
        expect([...link.searchParams.keys()]).toEqual(['title', 'body']);
        expect(link.searchParams.get('title')).toBe(`${game}: ${name}`);
        expect(link.searchParams.get('body')!.length).toBeLessThanOrEqual(1500);
        expect(link.href.length).toBeLessThan(8000);
      }),
      { numRuns: 300 },
    );
  });
});
