// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { withNeeds } from '../utils/wishNeeds';

describe('withNeeds', () => {
  it('leaves a game that needs no other as it is', () => {
    expect(withNeeds('A card game.', undefined, false)).toBe('A card game.');
  });

  it('names the base game an expansion needs', () => {
    expect(withNeeds('More dice.', 'Catan', false)).toBe('More dice. Needs Catan.');
  });

  it('says so when the base game is already owned', () => {
    expect(withNeeds('More dice.', 'Catan', true)).toBe('More dice. Needs Catan, which you already own.');
  });
});
