// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { GameCards } from '../data/gameCards';
import { gameOfPart, partOfGame } from '../utils/campaignGames';
import { crewCards, crewLine, floorCards, floorStatus, hiddenLines } from '../utils/campaignPicker';

const line = (id: string) => ({ id, text: [id], counts: null, level: null, starts: false, sources: [] });
const cards: GameCards = {
  setup: { counts: [1, 2], levels: false, lines: ['s4', 's7', 's11', 'floor-mat', 'gold'].map(line) },
  howto: { lines: ['h1', 'h36', 'h69', 'h71'].map((id) => ({ ...line(id), section: 'goal', text: id, phase: null })) },
  scoring: { rules: ['r6', 'r8'].map((id) => ({ ...line(id), text: id })) },
};
const ids = (lines: readonly { id: string }[] | undefined) => lines?.map((l) => l.id);

describe('the floor picked', () => {
  it('starts a campaign on Floor 1', () => {
    const cut = floorCards(cards, { mode: 'campaign', floor: 1, fresh: true });
    expect(ids(cut.setup?.lines)).toEqual(['s7', 'floor-mat', 'gold']);
    expect(cut.setup?.lines[1]?.text).toEqual([
      "Find Floor 1's setup mat, labeled for Arcade/Campaign Mode, and place it on the table.",
    ]);
    expect(ids(cut.howto?.lines)).toEqual(['h1', 'h71']);
    expect(ids(cut.scoring?.rules)).toEqual(['r8']);
  });

  it('packs up before a later floor, and cuts Arcade its own lines', () => {
    expect(ids(floorCards(cards, { mode: 'campaign', floor: 3, fresh: false }).setup?.lines)).toEqual([
      's4',
      'floor-mat',
    ]);
    const arcade = floorCards(cards, { mode: 'arcade', floor: 1, fresh: false });
    expect(ids(arcade.setup?.lines)).toEqual(['s11', 'floor-mat']);
    expect(ids(arcade.howto?.lines)).toEqual(['h1', 'h36']);
    expect(ids(arcade.scoring?.rules)).toEqual(['r6']);
    expect(hiddenLines({ mode: 'arcade', floor: 3, fresh: false }, 'howto').has('h69')).toBe(false);
  });

  it('leaves a game with no cards alone', () => {
    expect(floorCards({}, { mode: 'campaign', floor: 2, fresh: false })).toEqual({});
  });

  it('says how each floor stands', () => {
    const at = { mode: 'campaign', cleared: 1, next: 2, tries: 0 } as const;
    expect([1, 2, 3].map((n) => floorStatus(at, n))).toEqual(['Cleared', 'Next', 'Later']);
    expect(floorStatus({ ...at, tries: 1 }, 2)).toBe('Try again');
    expect(floorStatus({ ...at, mode: 'arcade' }, 2)).toBe('');
  });
});

describe('the heroes picked', () => {
  it('names them in the setup lines', () => {
    expect(crewLine('Choose a Hero to go first.', ['ron', 'harry'])).toBe('Choose who goes first: Harry or Ron.');
    expect(crewLine("Choose a Hero and take that Hero's deck of 10 starting cards.", ['harry', 'ron', 'neville'])).toBe(
      'Take Harry’s, Ron’s, and Neville’s decks of 10 starting cards.',
    );
  });

  it('changes only the setup card', () => {
    const crewed = crewCards(
      { setup: { counts: [2], levels: false, lines: [{ ...line('a'), text: ['Choose a Hero to go first.'] }] } },
      ['harry', 'ron'],
    );
    expect(crewed.setup?.lines[0]?.text).toEqual(['Choose who goes first: Harry or Ron.']);
    expect(crewCards({}, ['harry'])).toEqual({});
  });

  it('matches each game to its rulebook', () => {
    expect([undefined, 'game-7', 'game-9', 'monster-box-2'].map(gameOfPart)).toEqual([1, 7, null, null]);
    expect([1, 4].map(partOfGame)).toEqual([undefined, 'game-4']);
  });
});

describe('every line each floor leaves out', () => {
  const hidden = (mode: 'campaign' | 'arcade', floor: number, fresh: boolean, kind: 'setup' | 'howto' | 'scoring') =>
    [...hiddenLines({ mode, floor, fresh }, kind)].join(' ');

  it.each([
    ['campaign', 1, true, 'setup', 's11 s12 s13 s24 s3 s4 s5 s6 race-class s35'],
    ['campaign', 2, false, 'setup', 's11 s12 s13 s24 s3 s7 s8 s9 s10 race-class s35'],
    ['campaign', 3, false, 'setup', 's11 s12 s13 s24 s3 s7 s8 s9 s10 achievements player-mat gold'],
    ['arcade', 1, false, 'setup', 's3 s4 s5 s6 s7 s8 s9 s10 achievements s23 s37 player-mat gold'],
    ['campaign', 1, false, 'howto', 'h36 h69'],
    ['campaign', 2, false, 'howto', 'h36 h36 h69'],
    ['arcade', 1, false, 'howto', 'h71 h69'],
    ['arcade', 2, false, 'howto', 'h71 h36 h69'],
    ['arcade', 3, false, 'howto', 'h71 h36'],
    ['campaign', 2, false, 'scoring', 'r6 r7 r18 r21 r25 r26 r27'],
    ['arcade', 2, false, 'scoring', 'r8 r9 r10 r13 r14 r15'],
  ] as const)('%s, Floor %i, fresh %s, %s', (mode, floor, fresh, kind, ids) => {
    expect(hidden(mode, floor, fresh, kind)).toBe([...new Set(ids.split(' '))].join(' '));
  });

  it.each([
    [1, "Set Floor 1's boss cards next to the floor mat."],
    [2, "Set Floor 2's boss cards next to the floor mat."],
    [3, "Set Floor 3's quest cards next to the floor mat."],
  ])('lays out the deck of Floor %i', (floor, words) => {
    const one = { setup: { counts: [1], levels: false, lines: [line('dungeon-deck')] } };
    expect(floorCards(one, { mode: 'campaign', floor, fresh: false }).setup?.lines[0]?.text).toEqual([words]);
  });
});

describe('each setup line about choosing Heroes', () => {
  const who = 'Harry and Ron';
  const own = 'Harry’s and Ron’s';
  it.each([
    [
      'Separate the 4 starting Hero decks by the Hero names on the bottom of the cards.',
      `Find ${own} starting decks. The Hero’s name is at the bottom of each card.`,
    ],
    [
      "Choose your Hero and place that Hero's oversized Turn Order and Hero cards face up above your Player Board.",
      `Place the oversized Turn Order and Hero cards for ${who} face up, each above its Player Board.`,
    ],
    ["Choose a Hero and take that Hero's deck of 10 starting cards.", `Take ${own} decks of 10 starting cards.`],
    [
      "Place your Hero's oversized Turn Order card and Hero card face up above your Player Board.",
      `Place the oversized Turn Order and Hero cards for ${who} face up, each above its Player Board.`,
    ],
    [
      'Each player chooses a Hero. Place these face up above your Player Board:',
      `For ${who}, place these face up above each Player Board:`,
    ],
    [
      "Choose your Hero, and take your Game 3 Hero card and your Hero's deck of starting Hogwarts cards.",
      `Take the Game 3 Hero cards and starting Hogwarts decks for ${who}.`,
    ],
    [
      'Choose your Hero. Place your Turn Order card and your Game 3 Hero card face up above your Player Board.',
      `For ${who}, place the Turn Order card and Game 3 Hero card face up above each Player Board.`,
    ],
    [
      'Choose your Hero and place the Hero card face up above your Player Board.',
      `Place the Hero cards for ${who} face up, each above its Player Board.`,
    ],
    [
      "Choose a Hero and place that Hero's new Expert Hero card above your Player Board.",
      `Place the new Expert Hero cards for ${who} above their Player Boards.`,
    ],
    ['Choose a Hero to go first.', 'Choose who goes first: Harry or Ron.'],
  ])('%s', (from, to) => {
    expect(crewLine(from, ['harry', 'ron'])).toBe(to);
    // Only a line that opens with the words is rewritten.
    expect(crewLine(`Then: ${from}`, ['harry', 'ron'])).toBe(`Then: ${from}`);
  });

  it('names one Hero on their own', () => {
    expect(crewLine('Choose a Hero to go first.', ['neville'])).toBe('Choose who goes first: Neville.');
  });

  it('rewrites only the first piece of a line', () => {
    const text = ['Choose a Hero to go first.', 'Choose a Hero to go first.'];
    const crewed = crewCards({ setup: { counts: [2], levels: false, lines: [{ ...line('a'), text }] } }, [
      'harry',
      'ron',
    ]);
    expect(crewed.setup?.lines[0]?.text).toEqual(['Choose who goes first: Harry or Ron.', text[1]]);
  });

  it('reads a campaign game from the whole of a part’s name', () => {
    expect(['xgame-3', 'game-3x', 'game-1', 'game-2'].map(gameOfPart)).toEqual([null, null, null, 2]);
  });
});
