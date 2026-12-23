// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  cutLong,
  numberedBook,
  pageChunks,
  quoteAcross,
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

describe('page furniture', () => {
  const book = (pages: string[]) => pages.map((text, i) => `[Page ${i + 8}]\n${text}`).join('\n\n');

  it('takes off the header, footer and number that three pages share, and nothing else', () => {
    const chunks = pageChunks(
      book([
        'CITIES RULES\nBuild a road. A knight can\nCities & Knights\n8',
        'CITIES RULES\nact again.\nCities & Knights\n9\n',
        'CITIES RULES\nThe end.\nCities & Knights\n10',
      ]),
    );
    expect(chunks).toEqual([
      [8, 'Build a road. A knight can'],
      [9, 'act again.'],
      [10, 'The end.'],
    ]);
  });

  it('keeps a line that only two pages share', () => {
    expect(pageChunks(book(['Setup\nDeal.', 'Setup\nPlay.'])).map(([, text]) => text.trim())).toEqual([
      'Setup\nDeal.',
      'Setup\nPlay.',
    ]);
  });
});

describe('quoteAcross, a sentence a page break cuts', () => {
  const pages = sentencePages(
    '[Page 9]\nDraw two cards. When the deck\n[Page 10]\nruns out, shuffle the discards. Then draw.',
  );

  it('joins the end of one page to the start of the next', () => {
    expect(quoteAcross(pages, 9, 2, 10, 1)).toBe('When the deck runs out, shuffle the discards.');
    expect(quoteAcross(pages, 9, 1, 10, 1)).toBe('Draw two cards. When the deck runs out, shuffle the discards.');
    expect(quoteAcross(pages, 9, 2, 10, 9)).toBe('When the deck runs out, shuffle the discards. Then draw.');
  });

  it('closes up a word the break hyphenated', () => {
    const split = sentencePages('[Page 1]\nA knight can per-\n[Page 2]\nform an action.');
    expect(quoteAcross(split, 1, 1, 2, 1)).toBe('A knight can perform an action.');
  });

  it('is empty when the pages are not one after the other, or a side of the break is not there', () => {
    expect(quoteAcross(pages, 9, 2, 9, 1)).toBe('');
    expect(quoteAcross(pages, 9, 2, 11, 1)).toBe('');
    expect(quoteAcross(pages, 10, 1, 11, 1)).toBe('');
    expect(quoteAcross(pages, 8, 1, 9, 1)).toBe('');
    expect(quoteAcross(pages, 9, 0, 10, 1)).toBe('');
    expect(quoteAcross(pages, 9, 3, 10, 1)).toBe('');
    expect(quoteAcross(pages, 9, 2, 10, 0)).toBe('');
    expect(quoteAcross(pages, 9, 2, 10, -1)).toBe('');
  });

  it('counts the sentences and characters of both pages together, and is empty when none of the next page fits', () => {
    const many = sentencePages('[Page 1]\nOne a. Two b. Three c. Four d\n[Page 2]\ne. Five f.');
    expect(quoteAcross(many, 1, 2, 2, 2)).toBe('Two b. Three c. Four d e.');
    expect(quoteAcross(many, 1, 1, 2, 2)).toBe('');
    const long = sentencePages(`[Page 1]\n${'A'.repeat(200)}\n[Page 2]\n${'B'.repeat(48)}. ${'C'.repeat(48)}. Dee.`);
    expect(quoteAcross(long, 1, 1, 2, 3)).toBe(`${'A'.repeat(200)} ${'B'.repeat(48)}. ${'C'.repeat(48)}.`);
    const over = sentencePages(`[Page 1]\n${'A'.repeat(250)}\n[Page 2]\n${'B'.repeat(99)}.`);
    expect(quoteAcross(over, 1, 1, 2, 1)).toBe('');
  });
});

describe('a sentence cited across a page break in an answer', () => {
  const src = {
    name: 'G',
    players: '2-4',
    dur: null,
    description: '',
    rulebooks: [
      [
        '[Page 8]\nBuild a road.\n8',
        '[Page 9]\nDraw two cards. The game ends when a player\n9',
        '[Page 10]\nreaches 30 points. Most points wins.\n10',
      ].join('\n\n'),
    ],
  } as unknown as Parameters<typeof verifyCards>[1];
  const run = (source: Record<string, number>) => {
    const rule = { text: 'The game ends at 30 points.', counts: null, outcome: 'win', sources: [source] };
    const parsed = parseCards(JSON.stringify({ scoring: { rules: [rule] } }), ['scoring']);
    if ('refused' in parsed) throw new Error(parsed.refused);
    return verifyCards(parsed, src, ['scoring']);
  };

  it('is stored once, without the printed page number, with both pages and the whole sentence', () => {
    const drafted = run({ book: 1, page: 9, first: 2, endPage: 10, last: 1 });
    expect(drafted.cards.scoring?.rules[0]?.sources).toEqual([
      { book: 1, page: 9, endPage: 10, quote: 'The game ends when a player reaches 30 points.' },
    ]);
  });

  it('reads an end page that is its own page as a one-page source', () => {
    const drafted = run({ book: 1, page: 10, first: 1, endPage: 10, last: 1 });
    expect(drafted.cards.scoring?.rules[0]?.sources).toEqual([{ book: 1, page: 10, quote: 'reaches 30 points.' }]);
  });

  it('drops a line that names one page only for a figure that is on the next', () => {
    expect(run({ book: 1, page: 9, first: 2, last: 2 }).cards.scoring).toBeUndefined();
  });

  it('drops a line whose second half is not there', () => {
    expect(run({ book: 1, page: 9, first: 2, endPage: 11, last: 1 }).unsourced).toHaveLength(1);
  });
});

describe('page furniture, at its edges', () => {
  const pages = (texts: string[]) =>
    pageChunks(texts.map((text, i) => `[Page ${i + 1}]\n${text}`).join('\n')).map(([, text]) => text);

  it('looks past blank lines, spaces included, for the lines at the edges', () => {
    expect(pages(['  \nOne.\n7\n   ', '\t\nTwo.\n8\n ', ' \nSix.\n9\n  '])).toEqual(['One.', 'Two.', 'Six.']);
  });

  it('leaves a line that is third from both edges, and a page of nothing but furniture empty', () => {
    const three = ['a\nb\nShared\nc\nd', 'e\nf\nShared\ng\nh', 'i\nj\nShared\nk\nl'];
    expect(pages(three)).toEqual(three);
    expect(pages(['7', '8', '9'])).toEqual(['', '', '']);
  });
});

describe('quoteAcross, what is and is not a hyphenated word', () => {
  const quote = (a: string, b: string) => quoteAcross(sentencePages(`[Page 1]\n${a}\n[Page 2]\n${b}`), 1, 1, 2, 1);

  it('keeps a hyphen inside the last word group, and one before a capital', () => {
    expect(quote('A two-player game ends when', 'a player wins.')).toBe('A two-player game ends when a player wins.');
    expect(quote('Draw from the Anne-', 'Marie deck.')).toBe('Draw from the Anne- Marie deck.');
  });
});
