// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { inferGroup, inferSectionFromEdit } from '../../api/_lib/section';

describe('inferSectionFromEdit', () => {
  const at = (max: number, mins: number, kw: string[]) => inferSectionFromEdit({ max, mins, kw });
  it('files by the first rule that matches', () => {
    expect(at(2, 30, ['party'])).toBe('two-player');
    expect(at(4, 30, ['cooperative', 'party'])).toBe('coop');
    expect(at(4, 30, ['family'])).toBe('party');
    expect(at(8, 30, [])).toBe('party');
    expect(at(4, 150, ['strategy'])).toBe('heavy');
    expect(at(4, 90, ['strategy'])).toBe('strategy');
    expect(at(4, 150, [])).toBe('strategy');
  });

  it('calls a strategy game heavy from 120 minutes, not 119', () => {
    expect(at(4, 120, ['strategy'])).toBe('heavy');
    expect(at(4, 119, ['strategy'])).toBe('strategy');
  });
});

describe('inferGroup', () => {
  it('files by the first rule that matches', () => {
    expect(inferGroup({ kw: ['cooperative', 'word'] })).toBe('coop');
    expect(inferGroup({ kw: ['word', 'party'] })).toBe('word');
    expect(inferGroup({ kw: ['bluffing', 'party'] })).toBe('social');
    expect(inferGroup({ kw: ['family'] })).toBe('party');
    expect(inferGroup({ kw: ['strategy'] })).toBe('strat');
    expect(inferGroup({ kw: [] })).toBe('strat');
  });
});
