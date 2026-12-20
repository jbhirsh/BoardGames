// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { howtoLayout } from '../utils/howtoLayout';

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

  it('keeps mixed or plain lines as paragraphs, skipping blank ones', () => {
    expect(howtoLayout('First.\n\n1. A step.\n- A bullet.')).toEqual({
      lead: 'First.',
      block: { kind: 'paragraphs', items: ['1. A step.', '- A bullet.'] },
    });
    expect(howtoLayout('First.\nSecond.').block).toEqual({ kind: 'paragraphs', items: ['Second.'] });
  });
});
