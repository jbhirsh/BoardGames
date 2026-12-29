import * as fc from 'fast-check';
import { cleanup, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import LineText from '../components/LineText';
import { ruleToText, textToRule } from '../data/lineMarks';

// What a stored line is made of: words, marks (open or closed), lists, tables and planted HTML.
const piece = fc.oneof(
  fc.constantFrom('**', '**5**', '**First round.**', '{5}', '{pick}', '\n', '\n- ', '\n1. ', '\n| a | b |', '|', ': '),
  fc.constantFrom('<b>x</b>', '<img src=x onerror=alert(1)>', '<script>1</script>', '&amp;'),
  fc.string({ maxLength: 12 }),
);
const line = fc.array(piece, { maxLength: 14 }).map((parts) => parts.join(''));
const letters = (text: string) => text.replace(/[^\p{L}]/gu, '');

describe('any stored line', () => {
  // 300 cases, in four tests so that each is quick.
  it.each([1, 2, 3, 4])('draws every word it holds, as text and never as its own HTML (%i)', async () => {
    await fc.assert(
      fc.property(line, (text) => {
        const { container } = render(<LineText text={text} />);
        expect(container.querySelector('img, script')).toBeNull();
        expect(letters(container.textContent)).toBe(letters(text.replaceAll('{pick}', 'Pick a player')));
        cleanup();
      }),
      { numRuns: 75 },
    );
  });

  it('is stored as it was when it is opened in the editor and saved unchanged', async () => {
    // Braces are the editor's own mark, so a stored rule never holds one.
    await fc.assert(
      fc.property(
        line.map((t) => t.replace(/[{}]/g, '')),
        (text) => {
          expect(textToRule(ruleToText(text))).toBe(text);
        },
      ),
    );
  });
});
