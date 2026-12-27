// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { initialFilterState } from '../data/initialFilterState';
import { dealtLine, whyLine } from '../utils/drawLines';

const state = (over = {}) => ({ ...initialFilterState, ...over });

describe('the fortune draw’s lines', () => {
  it('says why a pick: the players, the time, both or neither, and how many it was drawn from', () => {
    expect(whyLine(state(), 30)).toBe('One of 30 games');
    expect(whyLine(state(), 1)).toBe('The only match');
    expect(whyLine(state({ players: 4 }), 15)).toBe('Fits 4 players, one of 15 games');
    expect(whyLine(state({ players: 1 }), 1)).toBe('Fits 1 player, the only match');
    expect(whyLine(state({ duration: 60 }), 2)).toBe('Fits up to 1 hr, one of 2 games');
    expect(whyLine(state({ players: 4, duration: 30 }), 15)).toBe('Fits 4 players, up to 30 min, one of 15 games');
    expect(whyLine(state({ search: 'for 3 players 45 min', duration: 15 }), 2)).toBe(
      'Fits 3 players, 45 min, one of 2 games',
    );
  });

  it('says what was dealt from', () => {
    expect(dealtLine(state(), 5, 30)).toBe('5 dealt from 30 games');
    expect(dealtLine(state(), 1, 1)).toBe('1 dealt from 1 game');
    expect(dealtLine(state({ players: 4, duration: 30 }), 5, 15)).toBe(
      '5 dealt from 15 games that fit 4 players, up to 30 min',
    );
    expect(dealtLine(state({ players: 2 }), 1, 1)).toBe('1 dealt from 1 game that fits 2 players');
  });

  it('says when nothing fits', () => {
    expect(dealtLine(state({ players: 8, duration: 15 }), 0, 0)).toBe('No games fit 8 players, up to 15 min');
    expect(dealtLine(state({ search: 'zzz' }), 0, 0)).toBe('No games fit your filters');
  });
});
