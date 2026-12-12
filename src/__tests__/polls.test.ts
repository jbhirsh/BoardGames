// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { POLL_ID_RE, POLL_KEY_RE, bggKey, cleanTitle, playersText, timeText } from '../../api/_lib/polls';

describe('cleanTitle', () => {
  it('takes out newlines and zero-width characters, trims, and keeps a name', () => {
    expect(cleanTitle('  Friday​ night\n ')).toBe('Friday night');
  });
  it('falls back to "Game night" when nothing is left', () => {
    expect(cleanTitle('')).toBe('Game night');
    expect(cleanTitle('​\n\t')).toBe('Game night');
  });
  it('trims before cutting, so padding does not eat into the 60, and again after, so the cut leaves no trailing space', () => {
    expect(cleanTitle(`  ${'a'.repeat(60)}`)).toBe('a'.repeat(60));
    expect(cleanTitle(`${'a'.repeat(59)} b`)).toBe('a'.repeat(59));
  });
  it('cuts to 60 characters, never in the middle of a character', () => {
    expect(Array.from(cleanTitle('😀'.repeat(100))).length).toBe(60);
  });
});

describe('the poll patterns', () => {
  it('take a 16-hex id and a slug or bgg key, and nothing else', () => {
    expect(POLL_ID_RE.test('0123456789abcdef')).toBe(true);
    for (const bad of ['0123456789ABCDEF', '0123456789abcde', '0123456789abcdef0', ''])
      expect(POLL_ID_RE.test(bad)).toBe(false);
    for (const good of ['azul', 'bgg:266192', 'sug-aaaaaa']) expect(POLL_KEY_RE.test(good)).toBe(true);
    for (const bad of ['bgg:0', 'bgg:', 'Bgg:1', 'bgg:1234567890', 'a b', '-x'])
      expect(POLL_KEY_RE.test(bad)).toBe(false);
    expect(POLL_KEY_RE.test(bggKey(5))).toBe(true);
    expect(bggKey(266192)).toBe('bgg:266192');
  });
});

describe('players and time', () => {
  it('reads a range, one number, an hour, and nothing', () => {
    expect(playersText(2, 4)).toBe('2–4');
    expect(playersText(2, 2)).toBe('2');
    expect(timeText(45)).toBe('45 min');
    expect(timeText(60)).toBe('1 hr');
    expect(timeText(90)).toBe('1 hr 30 min');
    expect(timeText(0)).toBe('');
  });
});
