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
  outcomeNote,
  removeRow,
  rowsOf,
  insertPick,
  setRowCounts,
  setRowText,
  textToSetup,
  toggleCount,
} from '../utils/cardEdit';
import { ruleToText, setupToText, textToRule } from '../data/lineMarks';

const SRC = { sources: [{ book: 1, page: 4, quote: 'Deal five tiles' }] };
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
    { id: 'r1', text: 'A row is **2** points', counts: null, outcome: null, ...SRC },
    { id: 'r3', text: 'The game ends with a full row.', counts: [3], outcome: 'win', ...SRC },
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
      sources: [],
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
      outcome: null,
      sources: [],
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
    expect(notesOf('setup', SETUP.lines[0]!)).toEqual([]);
    expect(notesOf('setup', SETUP.lines[1]!)).toEqual(['New players only', 'Says who starts']);
    expect(notesOf('setup', { ...SETUP.lines[1]!, level: 'experienced', starts: false })).toEqual([
      'Experienced players only',
    ]);
    expect(notesOf('scoring', SCORING.rules[1]!)).toEqual(['You win']);
    expect(notesOf('scoring', { ...SCORING.rules[1]!, outcome: 'lose' })).toEqual(['You lose']);
    expect(notesOf('scoring', { ...SCORING.rules[1]!, outcome: 'neither' })).toEqual(['When the game ends']);
    expect(notesOf('scoring', SCORING.rules[0]!)).toEqual([]);
    expect(notesOf('scoring', null)).toEqual([]);
    // Only a scoring rule carries an outcome note.
    expect(notesOf('setup', { ...SETUP.lines[0]!, outcome: 'win' } as never)).toEqual([]);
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

  it('keeps a line its phase, gives a new line the phase of the line above it, and names the phase', () => {
    const phased: HowtoJson = {
      lines: [HOWTO.lines[0]!, { ...HOWTO.lines[1]!, phase: 'Upkeep' }],
    };
    const rows = addRow('howto', rowsOf('howto', phased), phased);
    const edited = rows.map((r) =>
      r.key === 'h2' ? { ...r, text: 'Roll twice.' } : r.was ? r : { ...r, text: 'Ready.' },
    );
    const card = (cardOf('howto', phased, edited) as { card: HowtoJson }).card;
    expect(card.lines.map((l) => [l.id, l.phase])).toEqual([
      ['h1', undefined],
      ['h2', 'Upkeep'],
      ['h3', 'Upkeep'],
    ]);
    expect(notesOf('howto', phased.lines[1]!)).toEqual(['A turn', 'Upkeep', 'New players only']);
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
    expect(notesOf('scoring', SCORING.rules[1]!)).toContain('You win');
    expect(notesOf('scoring', SCORING.rules[0]!)).toEqual([]);
    expect(notesOf('setup', SETUP.lines[1]!)).toEqual(['New players only', 'Says who starts']);
  });
});

describe('the pick link', () => {
  it('is written {pick} and stored with its words', () => {
    expect(textToSetup('{pick} to go first.')).toEqual([{ pick: 'Pick a player' }, ' to go first.']);
    expect(textToSetup('{ Pick }')).toEqual([{ pick: 'Pick a player' }]);
    expect(setupToText([{ pick: 'Pick a player' }, ' to go first.'])).toBe('{pick} to go first.');
    expect(textToSetup(setupToText([{ n: '5' }, { pick: 'Pick a player' }]))).toEqual([
      { n: '5' },
      { pick: 'Pick a player' },
    ]);
  });

  it('goes in at the cursor, kept within the text', () => {
    expect(insertPick('Deal cards.', 5)).toBe('Deal {pick}cards.');
    expect(insertPick('Deal', 99)).toBe('Deal{pick}');
    expect(insertPick('Deal', -3)).toBe('{pick}Deal');
  });
});

describe('one mark for a number the count changes', () => {
  it('shows a rule’s stars as braces and stores braces as stars', () => {
    expect(ruleToText('A row is **2** points, a set **10**')).toBe('A row is {2} points, a set {10}');
    expect(textToRule('A row is {2} points')).toBe('A row is **2** points');
    expect(textToRule(ruleToText(SCORING.rules[0]!.text))).toBe(SCORING.rules[0]!.text);
    expect(rowsOf('scoring', SCORING)[0]!.text).toBe('A row is {2} points');
  });

  it('saves an edited rule with its stars, and an unedited one as it was', () => {
    const rows = rowsOf('scoring', SCORING);
    expect(cardOf('scoring', SCORING, rows)).toEqual({ card: SCORING });
    const edited = setRowText(rows, 0, 'A row is {3} points');
    const { card } = cardOf('scoring', SCORING, edited) as { card: ScoringJson };
    expect(card.rules[0]!.text).toBe('A row is **3** points');
  });
});

describe('the counts of a line', () => {
  const all = [2, 3, 4];
  it('toggles one count, and null once every count is on', () => {
    expect(toggleCount(null, all, 3)).toEqual([2, 4]);
    expect(toggleCount([2, 4], all, 3)).toBeNull();
    expect(toggleCount([2], all, 4)).toEqual([2, 4]);
    expect(toggleCount([4, 2].toSorted(), all, 3)).toBeNull();
  });

  it('never leaves a line for no player at all', () => {
    expect(toggleCount([2], all, 2)).toEqual([2]);
    expect(toggleCount(null, [2], 2)).toBeNull();
  });

  it('are kept with the line when saved, and a changed count counts as an edit', () => {
    const rows = rowsOf('setup', SETUP);
    expect(rows[1]!.counts).toBeNull();
    const changed = setRowCounts(rows, 1, [3]);
    expect(isChanged('setup', SETUP, changed)).toBe(true);
    const { card } = cardOf('setup', SETUP, changed) as { card: SetupCardJson };
    expect(card.lines[1]!.counts).toEqual([3]);
    expect(card.lines[1]!.sources[0]!.quote).toBe('Deal five tiles');
    expect(isChanged('setup', SETUP, setRowCounts(rows, 0, [2]))).toBe(false);
  });

  it('are given to a new line, which has no rulebook source', () => {
    const rows = addRow('scoring', rowsOf('scoring', SCORING), SCORING);
    const withCounts = setRowCounts(setRowText(rows, 2, 'Extra'), 2, [2, 3]);
    const { card } = cardOf('scoring', SCORING, withCounts) as { card: ScoringJson };
    expect(card.rules[2]).toMatchObject({ text: 'Extra', counts: [2, 3], sources: [] });
  });
});

describe('braces of more than one character', () => {
  it('turns a multi-digit number into stars and back', () => {
    expect(textToRule('Score {12} points')).toBe('Score **12** points');
    expect(textToRule('{10} and {7}')).toBe('**10** and **7**');
    expect(textToRule('Empty {} and {a{b} stay')).toBe('Empty {} and {a**b** stay');
  });
});

describe('the counts toggled stay in order', () => {
  it('puts an added count where it sorts, not at the end', () => {
    expect(toggleCount([2, 5], [2, 3, 4, 5, 6], 3)).toEqual([2, 3, 5]);
    expect(toggleCount([4, 6], [2, 3, 4, 5, 6], 2)).toEqual([2, 4, 6]);
    expect(toggleCount([2, 4, 6], [2, 3, 4, 5, 6], 5)).toEqual([2, 4, 5, 6]);
    expect(toggleCount([6, 4], [2, 3, 4, 5, 6], 3)).toEqual([3, 4, 6]);
  });
});

describe('what counts as the same counts when a part is saved', () => {
  const rule = (counts: number[] | null): ScoringJson => ({
    rules: [{ id: 'r1', text: 'One', counts, outcome: null, ...SRC }],
  });
  const saved = (stored: number[] | null, now: number[] | null, text = 'One') => {
    const part = rule(stored);
    const rows = [{ key: 'r1', text, counts: now, was: part.rules[0]! }];
    return { part, result: cardOf('scoring', part, rows) as { card: ScoringJson } };
  };

  it('keeps the stored rule itself when its text and counts are the same, though the counts are another array', () => {
    const a = saved([2, 3], [2, 3]);
    expect(a.result.card.rules[0]).toBe(a.part.rules[0]);
    expect(isChanged('scoring', a.part, [{ key: 'r1', text: 'One', counts: [2, 3], was: a.part.rules[0]! }])).toBe(
      false,
    );
    const b = saved(null, null);
    expect(b.result.card.rules[0]).toBe(b.part.rules[0]);
  });

  it('edits the rule when its text differs, though its counts are the same', () => {
    const { part, result } = saved([2, 3], [2, 3], 'One more');
    expect(result.card.rules[0]).toEqual({ ...part.rules[0]!, text: 'One more', counts: [2, 3] });
    expect(result.card.rules[0]).not.toBe(part.rules[0]);
  });

  it('edits the rule when its counts differ, and keeps its text', () => {
    for (const [stored, now] of [
      [
        [2, 3],
        [2, 4],
      ],
      [[2, 3], [2]],
      [
        [2, 3],
        [2, 3, 4],
      ],
      [[2, 3], null],
      [null, [2, 3]],
      [[2], []],
    ] as [number[] | null, number[] | null][]) {
      const { part, result } = saved(stored, now);
      expect(result.card.rules[0]).toEqual({ ...part.rules[0]!, text: 'One', counts: now });
      expect(result.card.rules[0]).not.toBe(part.rules[0]);
    }
  });

  it('puts both the new text and the new counts in an edited rule', () => {
    const { result } = saved([2, 3], [3], 'Two {2}');
    expect(result.card.rules[0]).toEqual({ id: 'r1', text: 'Two **2**', counts: [3], outcome: null, ...SRC });
  });
});

describe('How to play lines saved from their rows', () => {
  const HOWTO: HowtoJson = {
    lines: [
      { id: 'h1', section: 'goal', text: 'Win.', counts: [2, 3], level: null, ...SRC },
      { id: 'h2', section: 'turn', text: 'Roll **2**.', counts: null, level: 'new', ...SRC },
    ],
  };
  const save = (edit: (rows: ReturnType<typeof rowsOf>) => ReturnType<typeof rowsOf>) =>
    (cardOf('howto', HOWTO, edit(rowsOf('howto', HOWTO))) as { card: HowtoJson }).card.lines;

  it('keeps each stored line itself when its text and counts are the same, though the counts are another array', () => {
    const lines = save((rows) => rows.map((r) => ({ ...r, counts: r.counts && [...r.counts] })));
    expect(lines[0]).toBe(HOWTO.lines[0]);
    expect(lines[1]).toBe(HOWTO.lines[1]);
  });

  it('changes only the text of a line, and keeps what the editor does not change', () => {
    const lines = save((rows) => setRowText(rows, 1, 'Roll {3}.'));
    expect(lines[0]).toBe(HOWTO.lines[0]);
    expect(lines[1]).toEqual({ ...HOWTO.lines[1]!, text: 'Roll **3**.', counts: null });
  });

  it('changes only the counts of a line', () => {
    const lines = save((rows) => setRowCounts(rows, 0, [2]));
    expect(lines[0]).toEqual({ ...HOWTO.lines[0]!, counts: [2] });
    expect(lines[1]).toBe(HOWTO.lines[1]);
    expect(save((rows) => setRowCounts(rows, 1, [3]))[1]).toEqual({ ...HOWTO.lines[1]!, counts: [3] });
  });
});

describe('outcomeNote', () => {
  it('says what a rule does to the game, reading an old end flag as the game ending', () => {
    expect(outcomeNote({ outcome: 'win' })).toBe('You win');
    expect(outcomeNote({ outcome: 'lose' })).toBe('You lose');
    expect(outcomeNote({ outcome: 'neither' })).toBe('When the game ends');
    expect(outcomeNote({ end: true })).toBe('When the game ends');
    expect(outcomeNote({ outcome: null, end: true })).toBe('When the game ends');
    expect(outcomeNote({ outcome: null, end: false })).toBeNull();
    expect(outcomeNote({})).toBeNull();
    expect(outcomeNote({ outcome: 'lose', end: true })).toBe('You lose');
  });
});
