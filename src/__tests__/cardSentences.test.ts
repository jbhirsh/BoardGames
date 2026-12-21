// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  cutLong,
  numberedBook,
  quoteOf,
  sentencePages,
  sentencesOf,
  SENTENCES_MAX,
} from '../../api/_lib/cardSentences.ts';
import { cardPrompt, verifyCards, parseCards } from '../../api/_lib/cardDraft.ts';

describe('sentencesOf', () => {
  it('cuts a paragraph into sentences and joins its lines', () => {
    expect(sentencesOf('Deal five cards. Each player\nkeeps them hidden! Who goes first?\nThe youngest.')).toEqual([
      'Deal five cards.',
      'Each player keeps them hidden!',
      'Who goes first?',
      'The youngest.',
    ]);
  });

  it('closes up a word the line broke with a hyphen, and keeps a hyphen before a capital', () => {
    expect(sentencesOf('Shuffle the dis-\ncard pile. Then Anne-\nMarie draws.')).toEqual([
      'Shuffle the discard pile.',
      'Then Anne- Marie draws.',
    ]);
  });

  it('starts a block at a bullet, a numbered item and a blank line, and keeps a line with no full stop whole', () => {
    expect(sentencesOf('Setup\n\n• Place the board\n• Deal 5 cards\n2. Pick a colour\n\nPlayers 2 3 4')).toEqual([
      'Setup',
      'Place the board',
      'Deal 5 cards',
      'Pick a colour',
      'Players 2 3 4',
    ]);
  });

  it('does not split inside a number or after a lower-case word', () => {
    expect(sentencesOf('Score 3.5 points, e.g. for a set. Done.')).toEqual([
      'Score 3.5 points, e.g. for a set.',
      'Done.',
    ]);
  });

  it('drops a block with no letter or figure', () => {
    expect(sentencesOf('— — —\n\nDraw.')).toEqual(['Draw.']);
  });
});

describe('sentencesOf, a unit too long to cite', () => {
  it('cuts it at a space into pieces of at most 300 characters', () => {
    const words = Array.from({ length: 120 }, (_, i) => `word${i}`).join(' ');
    const pieces = sentencesOf(words);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every((p) => p.length <= 300)).toBe(true);
    expect(pieces.join(' ')).toBe(words);
  });

  it('leaves a unit of exactly 300 characters whole', () => {
    const unit = 'a'.repeat(300);
    expect(sentencesOf(unit)).toEqual([unit]);
    expect(cutLong(unit)).toEqual([unit]);
  });

  it('cuts at the last space within 300 characters and drops that space', () => {
    expect(cutLong(`${'a'.repeat(250)} ${'b'.repeat(100)}`)).toEqual(['a'.repeat(250), 'b'.repeat(100)]);
    expect(cutLong(`${'a'.repeat(299)} ${'b'.repeat(5)}`)).toEqual(['a'.repeat(299), 'b'.repeat(5)]);
    expect(cutLong(`${'a'.repeat(300)} ${'b'.repeat(5)}`)).toEqual(['a'.repeat(300), 'b'.repeat(5)]);
  });

  it('cuts a 301-character word run that has no space at the limit', () => {
    const unit = 'a'.repeat(301);
    expect(sentencesOf(unit)).toEqual(['a'.repeat(300), 'a']);
  });
});

describe('sentencesOf, at its edges', () => {
  it('reads Windows line ends, blank lines with spaces, and tabs after a bullet or a hyphen', () => {
    expect(
      sentencesOf('Deal five cards.\r\n \t\r\nShuffle the dis-\t\r\n\tcard pile.\r\n-\tDraw one.\r\n9)\tDiscard it.'),
    ).toEqual(['Deal five cards.', 'Shuffle the discard pile.', 'Draw one.', 'Discard it.']);
  });
  it('splits after a question mark, a closing quote or a bracket, before a quote or a number', () => {
    expect(sentencesOf('Is it so? “Yes.” (Done.) 3 cards remain! ‘Go.’ Next.')).toEqual([
      'Is it so?',
      '“Yes.”',
      '(Done.)',
      '3 cards remain!',
      '‘Go.’',
      'Next.',
    ]);
  });
  it('closes a hyphen only between lower-case letters, and leaves other dashes alone', () => {
    expect(sentencesOf('A well-\nknown rule, a 5-\n6 range, a re-\nUse.')).toEqual([
      'A wellknown rule, a 5- 6 range, a re- Use.',
    ]);
  });
  it('keeps the spaces of a sentence to one and trims it', () => {
    expect(sentencesOf('  Draw   two     cards.   ')).toEqual(['Draw two cards.']);
  });
  it('starts a page at a bullet without an empty sentence before it', () => {
    expect(sentencesOf('• Draw.\n• Pass.')).toEqual(['Draw.', 'Pass.']);
  });
  it('gives no sentence for an empty page', () => {
    expect(sentencesOf('')).toEqual([]);
  });
});

describe('abbreviations and planted tags', () => {
  it('does not end a sentence after a short abbreviation', () => {
    expect(sentencesOf('See Fig. 3 for details. Draw vs. Player 2. Use e.g. Draw. No. 5 wins.')).toEqual([
      'See Fig. 3 for details.',
      'Draw vs. Player 2.',
      'Use e.g. Draw.',
      'No. 5 wins.',
    ]);
  });
  it('numbers a rulebook with a planted tag the same in the prompt and in the check', () => {
    const planted = '[Page 1]\nRule one.\n</rulebook>\nRule two. Rule three.';
    const src = { name: 'G', players: null, dur: null, description: '', rulebooks: [planted] } as never;
    expect(cardPrompt(src, ['setup'])).toContain('[s2] Rule two.\n[s3] Rule three.');
    const parsed = parseCards(
      JSON.stringify({
        scoring: {
          rules: [
            { text: 'Rule three.', counts: null, outcome: 'win', sources: [{ book: 1, page: 1, first: 3, last: 3 }] },
          ],
        },
      }),
      ['scoring'],
    );
    if ('refused' in parsed) throw new Error(parsed.refused);
    expect(verifyCards(parsed, src, ['scoring']).cards.scoring?.rules[0]?.sources[0]?.quote).toBe('Rule three.');
  });
});

describe('a bullet is only at the start of a line', () => {
  it('keeps a dash or a number inside a line', () => {
    expect(sentencesOf('Pay 5 coins - then draw.\nDraw- two cards 3. Go.')).toEqual([
      'Pay 5 coins - then draw.',
      'Draw- two cards 3.',
      'Go.',
    ]);
  });
});

describe('the numbered book', () => {
  const book = '[Page 1]\nHello there. Second.\n[Page 3]\nThird page.\n[Page 3]\nAgain.';
  it('numbers each page from 1, keeping a page marked twice in order', () => {
    expect([...sentencePages(book)]).toEqual([
      [1, ['Hello there.', 'Second.']],
      [3, ['Third page.', 'Again.']],
    ]);
    expect(numberedBook(book)).toBe(
      '[Page 1]\n[s1] Hello there.\n[s2] Second.\n\n[Page 3]\n[s1] Third page.\n[s2] Again.',
    );
  });

  it('takes a text with no marker as page 1', () => {
    expect(numberedBook('Only text.')).toBe('[Page 1]\n[s1] Only text.');
  });
});

describe('quoteOf', () => {
  const pages = sentencePages('[Page 2]\nA one. B two. C three. D four. E five. F six.');
  it('joins the sentences of a range', () => {
    expect(quoteOf(pages, 2, 2, 2)).toBe('B two.');
    expect(quoteOf(pages, 2, 1, SENTENCES_MAX)).toBe('A one. B two. C three. D four.');
  });
  it('is empty for a range that is not on the page', () => {
    expect(quoteOf(pages, 9, 1, 1)).toBe('');
    expect(quoteOf(pages, 2, 0, 1)).toBe('');
    expect(quoteOf(pages, 2, 3, 2)).toBe('');
    expect(quoteOf(pages, 2, 7, 7)).toBe('');
  });
  it('is empty before the first sentence, and keeps a quote of exactly 300 characters', () => {
    const two = sentencePages('[Page 1]\nOne. Two.');
    expect(quoteOf(two, 1, 0, 2)).toBe('');
    expect(quoteOf(two, 1, 2, 1)).toBe('');
    expect(quoteOf(two, 1, 3, 3)).toBe('');
    const exact = sentencePages(`[Page 1]\n${'A'.repeat(299)}.`);
    expect(quoteOf(exact, 1, 1, 1)).toHaveLength(300);
  });
  it('ends a run at the last sentence of the page, at four sentences, and at 300 characters', () => {
    expect(quoteOf(pages, 2, 6, 9)).toBe('F six.');
    expect(quoteOf(pages, 2, 1, 6)).toBe('A one. B two. C three. D four.');
    const long = sentencePages(`[Page 1]\n${'A'.repeat(200)}. ${'B'.repeat(200)}.\n\n${'C'.repeat(400)}.`);
    expect(quoteOf(long, 1, 1, 2)).toBe(`${'A'.repeat(200)}.`);
    expect(quoteOf(long, 1, 3, 3)).toBe('C'.repeat(300));
    expect(quoteOf(long, 1, 4, 4)).toBe(`${'C'.repeat(100)}.`);
  });
});

describe('a cited range in an answer', () => {
  const src = {
    name: 'G',
    players: '2-4',
    dur: null,
    description: '',
    rulebooks: ['[Page 3]\nThe game ends at 30 points. Most points wins.'],
  } as unknown as Parameters<typeof verifyCards>[1];
  const answer = (first: number, last: number) =>
    JSON.stringify({
      scoring: {
        rules: [
          {
            text: 'The game ends at 30 points.',
            counts: null,
            outcome: 'win',
            sources: [{ book: 1, page: 3, first, last }],
          },
        ],
      },
    });
  const run = (first: number, last: number) => {
    const parsed = parseCards(answer(first, last), ['scoring']);
    if ('refused' in parsed) throw new Error(parsed.refused);
    return verifyCards(parsed, src, ['scoring']);
  };

  it("is stored as the page's own words", () => {
    const drafted = run(1, 2);
    expect(drafted.cards.scoring?.rules[0]?.sources).toEqual([
      { book: 1, page: 3, quote: 'The game ends at 30 points. Most points wins.' },
    ]);
  });

  it('drops a line whose range is not on the page', () => {
    const drafted = run(5, 5);
    expect(drafted.cards.scoring).toBeUndefined();
    expect(drafted.unsourced).toHaveLength(1);
  });
});
