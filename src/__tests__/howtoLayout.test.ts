// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { changeWords, howtoLayout } from '../utils/howtoLayout';

describe('howtoLayout', () => {
  it('leaves a one-line rule as its sentence', () => {
    expect(howtoLayout('Roll the dice.')).toEqual({ lead: 'Roll the dice.', block: null });
  });

  it('reads numbered lines as steps under the first sentence', () => {
    expect(howtoLayout('Spawn a gate:\n1. Draw a gate.\n2) Discard the clues there.')).toEqual({
      lead: 'Spawn a gate:',
      block: { kind: 'steps', items: ['Draw a gate.', 'Discard the clues there.'] },
    });
  });

  it('takes no label from inside braces, and a braced number in one', () => {
    expect(howtoLayout('Then:\n- {pick: Choose a Hero} to go first.').block).toEqual({
      kind: 'bullets',
      items: ['{pick: Choose a Hero} to go first.'],
    });
    expect(howtoLayout('Deal:\n- {3} players: 7 cards.\n- {pick: You}: 5 cards.').block).toEqual({
      kind: 'labels',
      rows: [
        { label: '{3} players', text: '7 cards.' },
        { label: '{pick: You}', text: '5 cards.' },
      ],
    });
  });

  it('takes no label from inside bold words, and a bold one whole', () => {
    expect(howtoLayout('Then:\n- **Round 1: place** a road.').block).toEqual({
      kind: 'bullets',
      items: ['**Round 1: place** a road.'],
    });
    expect(howtoLayout('Deal:\n- **3** players: 7 cards.').block).toEqual({
      kind: 'labels',
      rows: [{ label: '**3** players', text: '7 cards.' }],
    });
  });

  it('reads "- Label: text" lines as a table of labels, and plain "- " lines as bullets', () => {
    expect(howtoLayout('Monster types:\n- Normal: move 1 space.\n- Fast: move 2 spaces.').block).toEqual({
      kind: 'labels',
      rows: [
        { label: 'Normal', text: 'move 1 space.' },
        { label: 'Fast', text: 'move 2 spaces.' },
      ],
    });
    expect(howtoLayout('Discard:\n- every Rumor;\n- every Environment.').block).toEqual({
      kind: 'bullets',
      items: ['every Rumor;', 'every Environment.'],
    });
    // One item with no label makes the whole list bullets, and a label that is a sentence is no label.
    expect(howtoLayout('Cases:\n- Pass: keep it.\n- otherwise discard it.').block?.kind).toBe('bullets');
    expect(howtoLayout('Cases:\n- Play it. Then: keep it.\n- Fail: lose it.').block?.kind).toBe('bullets');
  });

  it('reads "|" rows as a table, its first row the headings', () => {
    expect(howtoLayout('The Outskirts limit:\n| Investigators | Limit |\n| 1 | 7 |\n| 2 | 6 |').block).toEqual({
      kind: 'table',
      head: ['Investigators', 'Limit'],
      rows: [
        ['1', '7'],
        ['2', '6'],
      ],
    });
    // A row with another number of cells is no table.
    expect(howtoLayout('Limits:\n| A | B |\n| 1 |').block?.kind).toBe('paragraphs');
  });

  it('takes a text that opens on its list as having no lead', () => {
    expect(howtoLayout('- 0 sanity: insane.\n- 0 stamina: unconscious.')).toEqual({
      lead: '',
      block: {
        kind: 'labels',
        rows: [
          { label: '0 sanity', text: 'insane.' },
          { label: '0 stamina', text: 'unconscious.' },
        ],
      },
    });
  });

  it('reads each kind only at the start of a line, and an item past any run of spaces', () => {
    expect(howtoLayout('First.\nSee rule 2. Then stop.').block?.kind).toBe('paragraphs');
    expect(howtoLayout('First.\nNote - not a list.').block?.kind).toBe('paragraphs');
    expect(howtoLayout('First.\nx | a | b |\n| 1 | 2 |').block?.kind).toBe('paragraphs');
    expect(howtoLayout('First.\n| a | b |\n| 1 | 2 | x').block?.kind).toBe('paragraphs');
    expect(howtoLayout('Do:\n  9.  Ninth.\n10. Tenth.').block).toEqual({ kind: 'steps', items: ['Ninth.', 'Tenth.'] });
    expect(howtoLayout('Do:\n-  One.\n- Two.').block).toEqual({ kind: 'bullets', items: ['One.', 'Two.'] });
    expect(howtoLayout('Do:\n- Pass :  keep it.\n- Fail: lose it.').block).toEqual({
      kind: 'labels',
      rows: [
        { label: 'Pass', text: 'keep it.' },
        { label: 'Fail', text: 'lose it.' },
      ],
    });
  });

  it('wants a table to have a row under its headings, every row as wide as they are', () => {
    expect(howtoLayout('Limits:\n| A | B |').block?.kind).toBe('paragraphs');
    expect(howtoLayout('Limits:\n| A | B |\nplain').block?.kind).toBe('paragraphs');
    expect(howtoLayout('Limits:\n| A | B |\n| 1 | 2 |\n| 3 |').block?.kind).toBe('paragraphs');
  });

  it('keeps mixed or plain lines as paragraphs, skipping blank ones', () => {
    expect(howtoLayout('First.\n\n1. A step.\n- A bullet.')).toEqual({
      lead: 'First.',
      block: { kind: 'paragraphs', items: ['1. A step.', '- A bullet.'] },
    });
    expect(howtoLayout('First.\nSecond.').block).toEqual({ kind: 'paragraphs', items: ['Second.'] });
  });
});

describe('changeWords', () => {
  const changed = (text: string) => {
    const said: string[] = [];
    const layout = changeWords(howtoLayout(text), (words) => {
      said.push(words);
      return words.toUpperCase();
    });
    return { layout, said };
  };

  it('changes a sentence alone', () => {
    expect(changed('Roll.')).toEqual({ layout: { lead: 'ROLL.', block: null }, said: ['Roll.'] });
  });

  it.each([
    ['steps', 'Go:\n1. Roll\n2. Move', ['Go:', 'Roll', 'Move']],
    ['bullets', 'Go:\n- Roll\n- Move', ['Go:', 'Roll', 'Move']],
    ['labels', 'Go:\n- One: roll\n- Two: move', ['Go:', 'One', 'roll', 'Two', 'move']],
    ['table', 'Go:\n| a | b |\n| c | d |', ['Go:', 'a', 'b', 'c', 'd']],
    ['paragraphs', 'Go.\nRoll.', ['Go.', 'Roll.']],
  ])('changes the words of %s, in reading order, and keeps the layout', (kind, text, words) => {
    const { layout, said } = changed(text);
    expect(said).toEqual(words);
    expect(layout.block!.kind).toBe(kind);
    expect(layout).toEqual(howtoLayout(text.toUpperCase()));
  });
});
