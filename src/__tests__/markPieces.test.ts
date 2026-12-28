// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { PieceWords } from '../data/ruleWords';
import { markPieces, phrasesOf } from '../utils/markPieces';

const LIST: readonly PieceWords[] = [
  { pieces: [], words: ['Longest Road'] },
  { pieces: ['catan/road'], words: ['roads', 'road'] },
  { pieces: ['catan/ore'], words: ['ore'] },
  { pieces: ['catan/development-card'], words: ['Knight card'] },
  { pieces: ['catan/wood', 'catan/brick'], words: ['the [resource cards] by type'] },
  { pieces: ['catan/robber'], words: ['x'] },
];
const marked = (text: string, seen = new Set<number>()) => markPieces(text, phrasesOf(LIST), seen);

describe('markPieces', () => {
  it.each([
    ['a piece, whatever its capitals', 'Roads and ore.', '{piece 1: Roads} and {piece 2: ore}.'],
    ['a piece at the start and the end', 'road ore', '{piece 1: road} {piece 2: ore}'],
    [
      'only where a line first names it',
      'A road by a road, or two roads.',
      'A {piece 1: road} by a road, or two roads.',
    ],
    [
      'nothing in a longer name for something else',
      'Longest Road needs a road.',
      'Longest Road needs a {piece 1: road}.',
    ],
    [
      'nothing inside a word',
      'More, store, ore-rich, railroad, oregano, ore_a.',
      'More, store, ore-rich, railroad, oregano, ore_a.',
    ],
    [
      'a name with capitals only as it is written',
      'A knight card is a Knight card.',
      'A knight card is a {piece 3: Knight card}.',
    ],
    [
      'the words in brackets, where the rest says which rule',
      'Sort the resource cards by type.',
      'Sort the {piece 4: resource cards} by type.',
    ],
    ['not those words elsewhere', 'Take resource cards.', 'Take resource cards.'],
    ['nothing in a mark that is there already', 'See {pick: ore}, then ore.', 'See {pick: ore}, then {piece 2: ore}.'],
    ['nothing in a mark up to its last letter', '{pick: x} x', '{pick: x} {piece 5: x}'],
    ['words after a brace that never closes', '{ ore', '{ {piece 2: ore}'],
    ['words in bold', '**Ore.** Trade it.', '**{piece 2: Ore}.** Trade it.'],
    ['nothing in no words', '', ''],
  ])('marks %s', (_, text, expected) => {
    expect(marked(text)).toBe(expected);
  });

  it('marks a piece once over all the cells of a line', () => {
    const seen = new Set<number>();
    expect(['A road', 'Two roads', 'Ore'].map((cell) => marked(cell, seen))).toEqual([
      'A {piece 1: road}',
      'Two roads',
      '{piece 2: Ore}',
    ]);
  });
});
