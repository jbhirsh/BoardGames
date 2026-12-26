// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { longLines } from '../../api/_lib/cardWriting';
import { writingProblems } from '../../api/_lib/writingCheck';

// The writing check of a card's lines (#696): what is over a limit, layout marks aside.

/** A sentence of `n` words. */
const words = (n: number) => `${Array.from({ length: n - 1 }, () => 'go').join(' ')} go.`.replace('go', 'Go');
const over = (n: number) => `${n} words, over 20: cut words first, then split it or use a list`;

describe('writingProblems', () => {
  it('lets a sentence have 20 words and says how many a longer one has', () => {
    expect(writingProblems(words(20))).toEqual([]);
    expect(writingProblems(words(21))).toEqual([over(21)]);
    expect(writingProblems(`${words(20)} ${words(20)}`)).toEqual([]);
  });
  it('reads each step, bullet and table cell on its own, without its mark', () => {
    for (const rows of [
      ['1. ', '12) '],
      ['- ', '• '],
    ]) {
      expect(writingProblems([words(20), ...rows.map((mark) => mark + words(20))].join('\n'))).toEqual([]);
      expect(writingProblems([words(20), ...rows.map((mark) => ` ${mark}${words(21)}`)].join('\n'))).toEqual([
        over(21),
        over(21),
      ]);
    }
    expect(writingProblems(`| ${words(20)} | ${words(22)} |`)).toEqual([over(22)]);
    // Cells with no full stop, in a row left open at its end.
    const cell = words(20).slice(0, -1);
    expect(writingProblems(`| ${cell} | ${cell}`)).toEqual([]);
  });
  it('takes a mark off the start of a row only', () => {
    expect(writingProblems(`${words(15).slice(0, -1)} 3. ${words(15)}`)).toEqual([]);
  });
  it('counts a bold, blue or braced word as the word it is', () => {
    expect(writingProblems(`**${words(19)}** {5}`)).toEqual([]);
    expect(writingProblems(`Take **5** or {6} cards (${'so '.repeat(9)}) now.`)).toEqual([
      'an aside of 9 words, over 8, interrupts it: give the aside its own sentence',
    ]);
  });
  it('holds a card to no rule of a document', () => {
    expect(writingProblems(`${'It is very good. '.repeat(7)}`)).toEqual([]);
  });
  it('never throws, and finds nothing in a line of at most 8 words', async () => {
    await fc.assert(fc.property(fc.string({ unit: 'binary' }), (text) => Array.isArray(writingProblems(text))));
    await fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z]{1,9}$/), { maxLength: 8 }), (list) => {
        expect(writingProblems(list.join(' '))).toEqual([]);
      }),
    );
  });
});

describe('longLines', () => {
  it('names each long line by its id and what is over, in the card’s order', () => {
    const lines = [
      { id: 's1', text: ['Take ', { n: '5' }, ' cards.'] },
      { id: 's2', text: [`${words(20).slice(0, -1)} `, { n: '5' }] },
      { id: 's3', text: [{ pick: 'Pick a player' }, `, ${words(20)}`] },
    ];
    expect(longLines('setup', { lines })).toEqual([
      { line: 's2', note: '21 words, over 20' },
      { line: 's3', note: '23 words, over 20' },
    ]);
    expect(longLines('howto', { lines: [{ id: 'h1', text: words(30) }] })).toEqual([
      { line: 'h1', note: '30 words, over 20' },
    ]);
    const aside = `Go (${'so '.repeat(9)}) now.`;
    expect(longLines('scoring', { rules: [{ id: 'r1', text: aside }] })).toEqual([
      { line: 'r1', note: 'An aside of 9 words, over 8, interrupts it' },
    ]);
  });
  it('says the same thing of a line once', () => {
    const text = `${words(21)} ${words(21)} ${words(22)}`;
    expect(longLines('howto', { lines: [{ id: 'h1', text }] }).map((l) => l.note)).toEqual([
      '21 words, over 20',
      '22 words, over 20',
    ]);
  });
  it('finds none in a card that does not read as one', () => {
    for (const card of [null, 3, { lines: null }, { rules: {} }, { lines: [{ id: 'a' }] }, { lines: [null] }])
      expect(longLines('setup', card), JSON.stringify(card)).toEqual([]);
    expect(longLines('setup', { lines: [{ id: 'a', text: [null, words(30)] }] })).toEqual([]);
    expect(longLines('setup', { lines: [{ id: 'a', text: words(30) }], starter: {} })).toEqual([]);
  });
  it('reads the setup facts, and nothing of a calculator', () => {
    const card = { lines: [], starter: { text: words(21) }, startingTeam: { text: words(22) } };
    expect(longLines('setup', card).map((l) => l.line)).toEqual(['starter', 'startingTeam']);
    expect(longLines('setup', { lines: [], starter: { text: 'You.' } })).toEqual([]);
    expect(longLines('calculator', { rules: [{ id: 'r1', text: words(30) }] })).toEqual([]);
  });
});
