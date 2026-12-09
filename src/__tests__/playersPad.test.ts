import { describe, expect, it } from 'vitest';
import { padDelete, padDigit } from '../utils/playersPad';

describe('padDigit', () => {
  it('replaces the count with the digit', () => {
    expect(padDigit(0, 4)).toBe(4);
    expect(padDigit(4, 5)).toBe(5);
    expect(padDigit(10, 3)).toBe(3);
  });
  it('makes 10 from a 0 straight after a 1', () => {
    expect(padDigit(1, 0)).toBe(10);
  });
  it('reads a lone 0 as Any', () => {
    expect(padDigit(0, 0)).toBe(0);
    expect(padDigit(4, 0)).toBe(0);
  });
});

describe('padDelete', () => {
  it('drops the last digit: 10 becomes 1, a single digit becomes Any', () => {
    expect(padDelete(10)).toBe(1);
    expect(padDelete(7)).toBe(0);
    expect(padDelete(0)).toBe(0);
  });
});
