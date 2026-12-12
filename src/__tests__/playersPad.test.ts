// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { padDelete, padDigit } from '../utils/playersPad';

describe('padDigit', () => {
  it('replaces the count with the digit', () => {
    expect(padDigit(0, 4)).toBe(4);
    expect(padDigit(4, 5)).toBe(5);
    expect(padDigit(30, 3)).toBe(3);
  });
  it('makes 10 to 90 from a 0 straight after a 1 to 9', () => {
    expect(padDigit(1, 0)).toBe(10);
    expect(padDigit(3, 0)).toBe(30);
    expect(padDigit(5, 0)).toBe(50);
    expect(padDigit(9, 0)).toBe(90);
  });
  it('reads a 0 after a two-digit count as Any', () => {
    expect(padDigit(30, 0)).toBe(0);
    expect(padDigit(99, 0)).toBe(0);
  });
  it('reads a lone 0 as Any', () => {
    expect(padDigit(0, 0)).toBe(0);
  });
});

describe('padDelete', () => {
  it('drops the last digit: 30 becomes 3, a single digit becomes Any', () => {
    expect(padDelete(30)).toBe(3);
    expect(padDelete(7)).toBe(0);
    expect(padDelete(0)).toBe(0);
  });
});
