// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SETUP_CARDS } from '../../test-fixtures/setupCards';
import { SCORE_PAD_CARDS } from '../../test-fixtures/scorePadCards';
import { RULE_PIECES } from '../data/rulePieces';
import { setupToText } from '../data/lineMarks';
import { RULE_WORDS } from '../data/ruleWords';
import { markPieces, phrasesOf } from '../utils/markPieces';

type LineText = string | Parameters<typeof setupToText>[0];

/** What a game's rules mark in a line: the words, with the pieces they open. */
function opened(game: string, line: string): [string, readonly string[]][] {
  const list = RULE_WORDS[game];
  return [...markPieces(line, phrasesOf(list), new Set()).matchAll(/\{piece (\d+): ([^}]+)\}/g)].map(
    ([, entry, words]) => [words, list[Number(entry)].pieces],
  );
}

describe("the games' words for their pieces", () => {
  it('open every picture there is', () => {
    const used = new Set(Object.values(RULE_WORDS).flatMap((list) => list.flatMap((entry) => entry.pieces)));
    expect(Object.keys(RULE_PIECES).filter((piece) => !used.has(piece as keyof typeof RULE_PIECES))).toEqual([]);
  });

  it('never say the same thing twice in a game', () => {
    const twice = Object.entries(RULE_WORDS).flatMap(([game, list]) => {
      const texts = phrasesOf(list).map((p) => p.text);
      return texts.filter((t, i) => texts.indexOf(t) !== i).map((t) => `${game}: ${t}`);
    });
    expect(twice).toEqual([]);
  });

  it("mark only these words in the fixture's rules", () => {
    const marks: Record<string, Set<string>> = {};
    for (const { gameId, kind, body } of [...SETUP_CARDS, ...SCORE_PAD_CARDS]) {
      const [slug = '', part = ''] = gameId.split('.');
      const game = [`${slug}/${part}`, slug].find((key) => key in RULE_WORDS);
      if (!game || kind === 'calculator') continue;
      const { lines = [], rules = [] } = JSON.parse(body) as Partial<Record<'lines' | 'rules', { text: LineText }[]>>;
      for (const { text } of [...lines, ...rules])
        for (const [words, pieces] of opened(game, typeof text === 'string' ? text : setupToText(text)))
          (marks[game] ??= new Set()).add(`${words}: ${pieces.join(', ')}`);
    }
    expect(marks).toMatchSnapshot();
  });

  it.each([
    [
      'catan',
      'Move the robber off the desert.',
      [
        ['robber', ['catan/robber']],
        ['desert', ['catan/desert']],
      ],
    ],
    ['catan', 'Longest Road and Largest Army are worth 2 points.', []],
    ['catan/cities-and-knights', 'City walls protect a city.', [['city', ['catan/city']]]],
    [
      '7-wonders/7-wonders-duel',
      'Buy raw materials.',
      [['raw materials', ['7-wonders/wood', '7-wonders/stone', '7-wonders/clay']]],
    ],
    ['one-night-werewolf', 'The Werewolf veteran goes first.', []],
    ['pandemic', 'Remove 3 blue disease cubes.', []],
    [
      'monikers',
      '- Two players: alternate words.\n- Head: use your head.',
      [
        ['Two players', ['monikers/die-3']],
        ['Head', ['monikers/die-5']],
      ],
    ],
    ['monikers', 'Deal cards to two players.', []],
  ])('in %s mark "%s"', (game, line, expected) => {
    expect(opened(game, line)).toEqual(expected);
  });
});
