// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { HowtoJson, ScoringJson, SetupCardJson } from '../data/gameCards';
import {
  addRow,
  cardOf,
  dropIndex,
  isChanged,
  moveRow,
  newId,
  notesOf,
  removeRow,
  rowsOf,
  setRowText,
  setupToText,
  textToSetup,
} from '../utils/cardEdit';

const SRC = { book: 1, page: 4, quote: 'Deal five tiles' };
const SETUP: SetupCardJson = {
  counts: [2, 3],
  levels: true,
  lines: [
    { id: 's1', text: ['Deal ', { n: '5' }, ' tiles.'], counts: [2], level: null, starts: false, ...SRC },
    { id: 's2', text: ['Skip the variants.'], counts: null, level: 'new', starts: true, ...SRC },
  ],
};
const SCORING: ScoringJson = {
  rules: [
    { id: 'r1', text: 'A row is **2** points', counts: null, end: false, ...SRC },
    { id: 'r3', text: 'The game ends with a full row.', counts: [3], end: true, ...SRC },
  ],
};

describe('setup text', () => {
  it('writes a number between braces and reads it back', () => {
    expect(setupToText(SETUP.lines[0]!.text)).toBe('Deal {5} tiles.');
    expect(textToSetup('Deal {5} tiles.')).toEqual(SETUP.lines[0]!.text);
    expect(textToSetup('{ 7 }{8}')).toEqual([{ n: '7' }, { n: '8' }]);
    expect(textToSetup('no tokens')).toEqual(['no tokens']);
    expect(textToSetup('Take {12} or {3-4} tokens')).toEqual(['Take ', { n: '12' }, ' or ', { n: '3-4' }, ' tokens']);
    expect(textToSetup('a { b } {} c')).toEqual(['a ', { n: 'b' }, ' {} c']);
  });
});

describe('rows', () => {
  it('start as the stored lines, and an untouched part is unchanged', () => {
    expect(rowsOf('setup', SETUP).map((r) => [r.key, r.text])).toEqual([
      ['s1', 'Deal {5} tiles.'],
      ['s2', 'Skip the variants.'],
    ]);
    expect(isChanged('setup', SETUP, rowsOf('setup', SETUP))).toBe(false);
    expect(isChanged('scoring', SCORING, rowsOf('scoring', SCORING))).toBe(false);
    expect(cardOf('scoring', SCORING, rowsOf('scoring', SCORING))).toEqual({ card: SCORING });
  });

  it('numbers a new line above every id the part has had, even a deleted one', () => {
    expect(newId('setup', ['s1', 's2', 'other', 's10x'])).toBe('s3');
    expect(newId('scoring', [])).toBe('r1');
    expect(newId('setup', ['s10', 's9'])).toBe('s11');
    expect(newId('setup', ['sx5'])).toBe('s1');
    const rows = removeRow(rowsOf('scoring', SCORING), 1);
    expect(addRow('scoring', rows, SCORING).map((r) => r.key)).toEqual(['r1', 'r4']);
  });

  it('moves, removes and rewrites one line at a time', () => {
    const rows = rowsOf('scoring', SCORING);
    expect(moveRow(rows, 0, 1).map((r) => r.key)).toEqual(['r3', 'r1']);
    expect(moveRow(rows, 1, -4).map((r) => r.key)).toEqual(['r3', 'r1']);
    expect(moveRow(rows, 0, 9).map((r) => r.key)).toEqual(['r3', 'r1']);
    expect(removeRow(rows, 0).map((r) => r.key)).toEqual(['r3']);
    expect(setRowText(rows, 1, 'x')[1]!.text).toBe('x');
    expect(setRowText(rows, 1, 'x')[0]).toBe(rows[0]);
  });

  it('lands a dragged row after every other row whose centre is above the pointer', () => {
    const centers = [10, 30, 50];
    expect(dropIndex(centers, 0, 0)).toBe(0);
    expect(dropIndex(centers, 0, 35)).toBe(1);
    expect(dropIndex(centers, 0, 99)).toBe(2);
    expect(dropIndex(centers, 2, 0)).toBe(0);
    expect(dropIndex(centers, 2, 20)).toBe(1);
    expect(dropIndex(centers, 0, 30)).toBe(0);
  });
});

describe('the part saved from its rows', () => {
  it('keeps what an edit left alone: counts, level, who starts, the page and the quote', () => {
    const rows = setRowText(rowsOf('setup', SETUP), 0, ' Deal {6} tiles. ');
    const next = cardOf('setup', SETUP, rows);
    expect(next).toEqual({
      card: { ...SETUP, lines: [{ ...SETUP.lines[0], text: ['Deal ', { n: '6' }, ' tiles.'] }, SETUP.lines[1]] },
    });
    expect(isChanged('setup', SETUP, rows)).toBe(true);
  });

  it('writes a new line with no source, for every count, and the part’s levels from its lines', () => {
    const added = setRowText(addRow('setup', rowsOf('setup', SETUP), SETUP), 2, 'Shuffle {3} times.');
    const { card } = cardOf('setup', SETUP, added) as { card: SetupCardJson };
    expect(card.lines[2]).toEqual({
      id: 's3',
      text: ['Shuffle ', { n: '3' }, ' times.'],
      counts: null,
      level: null,
      starts: false,
      book: null,
      page: null,
      quote: null,
    });
    expect(card.levels).toBe(true);
    expect((cardOf('setup', SETUP, removeRow(added, 1)) as { card: SetupCardJson }).card.levels).toBe(false);
    const rule = cardOf(
      'scoring',
      SCORING,
      setRowText(addRow('scoring', rowsOf('scoring', SCORING), SCORING), 2, 'A coin is **1**.'),
    );
    expect((rule as { card: ScoringJson }).card.rules[2]).toEqual({
      id: 'r4',
      text: 'A coin is **1**.',
      counts: null,
      end: false,
      book: null,
      page: null,
      quote: null,
    });
  });

  it('hands back an untouched line as it was, and keeps an edited rule’s counts and source', () => {
    const scoring = rowsOf('scoring', SCORING);
    const same = cardOf('scoring', SCORING, setRowText(scoring, 1, '  The game ends with a full row.  ')) as {
      card: ScoringJson;
    };
    expect(same.card.rules[1]).toBe(SCORING.rules[1]);
    const edited = cardOf('scoring', SCORING, setRowText(scoring, 1, 'The game ends at once.')) as {
      card: ScoringJson;
    };
    expect(edited.card.rules[1]).toEqual({ ...SCORING.rules[1], text: 'The game ends at once.' });
    expect(edited.card.rules[0]).toBe(SCORING.rules[0]);
    const setup = cardOf('setup', SETUP, setRowText(rowsOf('setup', SETUP), 0, 'Deal {5} tiles. ')) as {
      card: SetupCardJson;
    };
    expect(setup.card.lines[0]).toBe(SETUP.lines[0]);
    expect(setup.card.lines[1]).toBe(SETUP.lines[1]);
  });

  it('drops blank lines, counts a reorder as a change, and refuses a part with nothing left', () => {
    const rows = rowsOf('scoring', SCORING);
    expect(isChanged('scoring', SCORING, addRow('scoring', rows, SCORING))).toBe(false);
    expect(isChanged('scoring', SCORING, moveRow(rows, 0, 1))).toBe(true);
    expect(isChanged('scoring', SCORING, removeRow(rows, 0))).toBe(true);
    const blank = rows.map((r) => ({ ...r, text: '  ' }));
    expect(cardOf('scoring', SCORING, blank)).toEqual({ problem: 'Add at least one rule, or discard the part.' });
    expect(cardOf('setup', SETUP, [])).toEqual({ problem: 'Add at least one step, or discard the part.' });
    expect(isChanged('setup', SETUP, [])).toBe(true);
  });
});

describe('notes under a line', () => {
  it('say what the editor leaves alone', () => {
    expect(notesOf('setup', SETUP.lines[0]!)).toEqual(['For 2 players']);
    expect(notesOf('setup', SETUP.lines[1]!)).toEqual(['New players only', 'Says who starts']);
    expect(notesOf('setup', { ...SETUP.lines[1]!, level: 'experienced', starts: false })).toEqual([
      'Experienced players only',
    ]);
    expect(notesOf('scoring', SCORING.rules[1]!)).toEqual(['For 3 players', 'When the game ends']);
    expect(notesOf('scoring', SCORING.rules[0]!)).toEqual([]);
    expect(notesOf('setup', { ...SETUP.lines[0]!, counts: null })).toEqual([]);
    expect(notesOf('scoring', null)).toEqual([]);
  });
});

describe('How to play rows', () => {
  const HOWTO: HowtoJson = {
    lines: [
      { id: 'h1', section: 'goal', text: 'Win.', counts: null, level: null, ...SRC },
      { id: 'h2', section: 'turn', text: 'Roll.', counts: [4], level: 'new', ...SRC },
    ],
  };

  it('start as the stored lines, and an untouched card is unchanged', () => {
    expect(rowsOf('howto', HOWTO).map((r) => [r.key, r.text])).toEqual([
      ['h1', 'Win.'],
      ['h2', 'Roll.'],
    ]);
    expect(cardOf('howto', HOWTO, rowsOf('howto', HOWTO))).toEqual({ card: HOWTO });
    expect(newId('howto', ['h1', 'h7'])).toBe('h8');
  });

  it('puts a new line in the section of the line above it, with no count or level', () => {
    const rows = addRow('howto', rowsOf('howto', HOWTO), HOWTO);
    const edited = rows.map((r) => (r.was ? r : { ...r, text: ' Trade. ' }));
    expect(cardOf('howto', HOWTO, edited)).toMatchObject({
      card: {
        lines: [{ id: 'h1' }, { id: 'h2' }, { id: 'h3', section: 'turn', text: 'Trade.', counts: null, level: null }],
      },
    });
  });

  it('says where a line is and who it is for', () => {
    expect(notesOf('howto', HOWTO.lines[1]!)).toEqual(expect.arrayContaining(['A turn', 'New players only']));
    expect(cardOf('howto', HOWTO, [])).toEqual({ problem: 'Add at least one line, or discard the part.' });
  });

  it('keeps an untouched line as it was, and changes the text of an edited one', () => {
    const rows = rowsOf('howto', HOWTO);
    const same = cardOf('howto', HOWTO, rows) as { card: HowtoJson };
    expect(same.card.lines[0]).toBe(HOWTO.lines[0]);
    const edited = cardOf(
      'howto',
      HOWTO,
      rows.map((r, i) => (i === 0 ? { ...r, text: 'Win quickly.' } : r)),
    ) as { card: HowtoJson };
    expect(edited.card.lines[0]).toEqual({ ...HOWTO.lines[0], text: 'Win quickly.' });
    expect(edited.card.lines[1]).toBe(HOWTO.lines[1]);
  });

  it('notes a level only for the one it is for, and an end rule only on a scoring rule', () => {
    expect(notesOf('howto', { ...HOWTO.lines[1]!, level: 'experienced' })).toContain('Experienced players only');
    expect(notesOf('howto', { ...HOWTO.lines[1]!, level: 'new' })).toContain('New players only');
    expect(notesOf('howto', HOWTO.lines[0]!)).toEqual(['Goal']);
    expect(notesOf('scoring', SCORING.rules[1]!)).toContain('When the game ends');
    expect(notesOf('scoring', SCORING.rules[0]!)).toEqual([]);
    expect(notesOf('setup', SETUP.lines[1]!)).toEqual(['New players only', 'Says who starts']);
  });
});
