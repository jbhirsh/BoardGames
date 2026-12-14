// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { gridLayout } from '../utils/keywordGrid';

/** Half of a 204px row, as a list row's Keywords column gives it. */
const CELL = 100;

describe('gridLayout', () => {
  it('shows nothing for no pills', () => {
    expect(gridLayout([], CELL)).toEqual({ shown: 0, full: new Set(), moreFull: false });
  });

  it('puts two pills side by side and lets nothing else full-width', () => {
    expect(gridLayout([60, 70], CELL)).toEqual({ shown: 2, full: new Set(), moreFull: false });
  });

  it('gives a pill left alone on its row the whole row', () => {
    expect(gridLayout([60, 70, 80], CELL)).toEqual({ shown: 3, full: new Set([2]), moreFull: false });
  });

  it('fills four slots with four pills', () => {
    expect(gridLayout([60, 70, 80, 90], CELL)).toEqual({ shown: 4, full: new Set(), moreFull: false });
  });

  it('gives a pill too wide for half the row a whole row, and its lone neighbour one too', () => {
    // Thematic and Cooperative share the first row, a long label takes the second.
    expect(gridLayout([83, 99, 110], CELL)).toEqual({ shown: 3, full: new Set([2]), moreFull: false });
    // A narrow pill before a wide one has no partner, so it fills its row.
    expect(gridLayout([60, 110], CELL)).toEqual({ shown: 2, full: new Set([0, 1]), moreFull: false });
  });

  it('keeps a pill exactly half the row, and a pixel over takes the row', () => {
    expect(gridLayout([CELL, CELL], CELL).full.size).toBe(0);
    expect(gridLayout([CELL + 0.5, 60], CELL).full.has(0)).toBe(false);
    expect(gridLayout([CELL + 1, 60], CELL).full.has(0)).toBe(true);
  });

  it('shows three pills and leaves the fourth slot to "+N" when more than four', () => {
    expect(gridLayout([60, 70, 80, 90, 95, 99], CELL)).toEqual({ shown: 3, full: new Set(), moreFull: false });
  });

  it('leaves the second row to "+N" when two wide pills fill the first rows', () => {
    // Two whole-row pills use both rows, so a third cannot show.
    expect(gridLayout([110, 112, 60], CELL)).toEqual({ shown: 1, full: new Set([0]), moreFull: true });
  });

  it('gives "+N" a whole row when it would be alone on it', () => {
    expect(gridLayout([60, 70, 110, 90], CELL)).toEqual({ shown: 2, full: new Set(), moreFull: true });
  });

  it('lets "+N" sit beside a lone pill rather than on a row of its own', () => {
    // Three narrow pills and more behind them: two on the first row, the third shares the second with "+N".
    expect(gridLayout([60, 70, 80, 90, 95], CELL)).toEqual({ shown: 3, full: new Set(), moreFull: false });
  });
});
