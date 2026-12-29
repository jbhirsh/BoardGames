// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { oneLine } from '../../api/_lib/oneLine';

describe('oneLine', () => {
  it.each([
    ['the first line that says something', '\n   \r\n\tSaved it\nand more', 'Saved it'],
    ['its spaces tidied', '  Found \t two   files ', 'Found two files'],
    ['nothing from no text', null, null],
    ['nothing from blank lines', ' \n\t\r ', null],
  ])('keeps %s', (_, text, kept) => expect(oneLine(text)).toBe(kept));

  it('cuts a long line to 200 characters, with no space left at the end', () => {
    expect(oneLine('x'.repeat(201))).toBe('x'.repeat(200));
    expect(oneLine(`${'x'.repeat(199)} more`)).toBe('x'.repeat(199));
  });
});
