// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FEW_WORDS_OK,
  MAX_SHARED,
  NOISE_OK,
  failures,
  loadDictionary,
  pageProblems,
  qualityProblems,
  shared,
  SHARED_OK,
  shingles,
  textProblems,
} from './rules-text-quality.ts';
import { prose } from '../src/__tests__/helpers/rulesProse.ts';

// The check on the rulebooks' text, run by the indexing run. Its two failure
// fixtures are the texts it was written for; the real rulebooks' text is in
// the database and is checked when it is indexed, so the good text here is
// made up, from a few sentences of the word checker's own vocabulary.

const FIXTURES = join(import.meta.dirname, '..', 'src', '__tests__', 'fixtures', 'rules-text');
const fixture = (name: string) => readFileSync(join(FIXTURES, name), 'utf8');
const dictionary = loadDictionary(join(import.meta.dirname, '..', 'public', 'words'));

describe('the guard on the texts it was written for', () => {
  it("fails Cranium's OCR", () => {
    expect(failures(fixture('cranium-ocr.txt'), dictionary)).toEqual(['words per page', 'stray letters']);
  });

  it('fails the two compendium extracts as one text', () => {
    // Three pages of each: two of the core rules both carried, and the
    // first card-reference page, which differed.
    const share = shared(
      shingles(fixture('dominion-compendium.txt')),
      shingles(fixture('dominion-intrigue-compendium.txt')),
    );
    expect(share).toBeGreaterThan(MAX_SHARED);
    expect(
      qualityProblems(
        new Map([
          ['dominion', fixture('dominion-compendium.txt')],
          ['dominion.intrigue', fixture('dominion-intrigue-compendium.txt')],
        ]),
        dictionary,
      ).join('\n'),
    ).toMatch(/rulebooks dominion and dominion\.intrigue share \d+% of their text/);
  });
});

describe('textProblems', () => {
  it('passes a text of real words, marked page by page', () => {
    expect(textProblems('azul', prose(3), dictionary)).toEqual([]);
  });

  it('names a text that is empty, or whose pages are not marked in order', () => {
    expect(textProblems('azul', '  \n', dictionary)).toEqual(['rulebook azul: its text is empty']);
    const marks = "rulebook azul: its pages aren't marked [Page 1], [Page 2], … in order from its start";
    expect(textProblems('azul', 'no markers at all', dictionary)).toEqual([marks]);
    expect(textProblems('azul', '[Page 1]\nA.\n[Page 3]\nB.\n', dictionary)).toEqual([marks]);
    expect(pageProblems('azul', '[Page 1]\nA.\n[Page 2]\nB.\n')).toEqual([]);
  });

  it('names the measures a text falls short on, with its numbers', () => {
    const lines = textProblems('cranium', fixture('cranium-ocr.txt'), dictionary);
    expect(lines).toEqual([
      expect.stringMatching(/^rulebook cranium: \d+ words a page, under 80$/),
      expect.stringMatching(/^rulebook cranium: [\d.]+% stray letters, over 6%$/),
    ]);
    const noise = '[Page 1]\n' + 'zq xv '.repeat(200);
    expect(textProblems('azul', noise, dictionary).join('\n')).toMatch(/% dictionary words, under 75%/);
  });

  it('lets a listed rulebook fall short, and says when it no longer does', () => {
    const thin = '[Page 1]\n' + 'each player takes a card '.repeat(10);
    expect(textProblems('taco-vs-burrito', thin, dictionary)).toEqual([]);
    expect(textProblems('taco-vs-burrito', prose(2), dictionary)).toEqual([
      'rulebook taco-vs-burrito now passes: take it off FEW_WORDS_OK',
    ]);
    // The noise list, which is empty now, is checked with one of its own.
    const allowed = { fewWords: FEW_WORDS_OK, noise: { 'noisy-scan': 'OCR of a heavily illustrated scan' } };
    const garbled = '[Page 1]\n' + 'zq xv '.repeat(200);
    expect(textProblems('noisy-scan', garbled, dictionary, allowed).join('\n')).not.toMatch(/dictionary/);
    expect(textProblems('noisy-scan', prose(2), dictionary, allowed)).toEqual([
      'rulebook noisy-scan now passes: take it off NOISE_OK',
    ]);
    expect(Object.keys(FEW_WORDS_OK)).toEqual(['taco-vs-burrito']);
    expect(Object.keys(NOISE_OK)).toEqual(['catan.5-6-player-extension']);
  });
});

describe('qualityProblems', () => {
  it('passes texts that share nothing, and has one line for a pair that share most of theirs', () => {
    const a = prose(3);
    const b = prose(3, 120, 2);
    expect(
      qualityProblems(
        new Map([
          ['a', a],
          ['b', b],
        ]),
        dictionary,
      ).join('\n'),
    ).not.toMatch(/share/);
    expect(
      qualityProblems(
        new Map([
          ['a', a],
          ['b', a],
        ]),
        dictionary,
      ),
    ).toEqual(['rulebooks a and b share 100% of their text']);
  });

  it('compares each text with the stored ones too, and holds only the texts themselves to the other checks', () => {
    const a = prose(3);
    const garbled = '[Page 1]\n' + 'zq xv '.repeat(200);
    expect(qualityProblems([['a', a]], dictionary, [['old', prose(3, 120, 2)]])).toEqual([]);
    expect(
      qualityProblems([['a', a]], dictionary, [
        ['old', a],
        ['noise', garbled],
      ]),
    ).toEqual(['rulebooks a and old share 100% of their text']);
  });
});

describe('a pair allowed to share text', () => {
  const a = prose(3);
  const b = prose(3, 120, 2);
  const ok = { 'a|b': 'a campaign book that restates the base rules' };

  it('passes a pair that shares most of its text, whichever order the keys come in', () => {
    expect(
      qualityProblems(
        new Map([
          ['b', a],
          ['a', a],
        ]),
        dictionary,
        [],
        ok,
      ),
    ).toEqual([]);
  });

  it('still refuses another pair that shares', () => {
    expect(
      qualityProblems(
        new Map([
          ['a', a],
          ['c', a],
        ]),
        dictionary,
        [],
        ok,
      ),
    ).toEqual(['rulebooks a and c share 100% of their text']);
  });

  it('fails a pair that no longer shares, so it comes off the list', () => {
    expect(
      qualityProblems(
        new Map([
          ['a', a],
          ['b', b],
        ]),
        dictionary,
        [],
        ok,
      ),
    ).toEqual(['rulebooks a|b now pass: take the pair off SHARED_OK']);
  });

  it('holds the real list to two different books', () => {
    expect(Object.keys(SHARED_OK)).toEqual(['pandemic|pandemic-legacy-season-1']);
  });
});

describe('shared', () => {
  it('is 0 for an empty text and 1 for one inside another', () => {
    expect(shared(new Set(), new Set(['a b c d e']))).toBe(0);
    expect(shared(new Set(['a']), new Set(['a', 'b']))).toBe(1);
  });
});
