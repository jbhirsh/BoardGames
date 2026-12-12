// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cleanInput, isBoxText, num, showScore } from '../utils/scoreInput';

describe('num', () => {
  it('reads typed text as a number, and nothing typed as 0', () => {
    expect(num('42')).toBe(42);
    expect(num('-7')).toBe(-7);
    expect(num('')).toBe(0);
    expect(num('-')).toBe(0);
    expect(num('x')).toBe(0);
  });
});

describe('cleanInput', () => {
  it('drops leading zeros and keeps a number as it is', () => {
    expect(cleanInput('07', false)).toBe('7');
    expect(cleanInput('12', false)).toBe('12');
    expect(cleanInput('0', false)).toBe('0');
  });

  it('is empty while nothing readable is typed', () => {
    expect(cleanInput('', false)).toBe('');
    expect(cleanInput('-', true)).toBe('');
    expect(cleanInput('abc', true)).toBe('');
  });

  it('floors a negative at 0 unless a sign is allowed, then at minus the most', () => {
    expect(cleanInput('-5', false)).toBe('0');
    expect(cleanInput('-5', true)).toBe('-5');
    expect(cleanInput('-50', true, 20)).toBe('-20');
    expect(cleanInput('-50', false, 20)).toBe('0');
  });

  it('caps a number at the most', () => {
    expect(cleanInput('99', false, 20)).toBe('20');
    expect(cleanInput('20', false, 20)).toBe('20');
    expect(cleanInput('19', true, 20)).toBe('19');
  });
});

describe('showScore', () => {
  it('writes a negative with a true minus sign, and everything else plainly', () => {
    expect(showScore(-8)).toBe('−8');
    expect(showScore(0)).toBe('0');
    expect(showScore(8)).toBe('8');
    expect(showScore(-0)).toBe('0');
  });
});

describe('isBoxText', () => {
  it('takes digits, maybe after a minus, or nothing', () => {
    for (const ok of ['', '-', '0', '12', '-12']) expect(isBoxText(ok), ok).toBe(true);
  });

  it('takes nothing else, whatever surrounds the digits', () => {
    for (const bad of ['x', '1x', 'x1', '1.5', '--1', '- 1', ' 1', '1 ', '1\n', '\n1', '+1']) {
      expect(isBoxText(bad), JSON.stringify(bad)).toBe(false);
    }
    for (const bad of [1, null, undefined, {}, ['1']]) expect(isBoxText(bad)).toBe(false);
  });
});
