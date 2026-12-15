// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { textProblem, TIMEOUT_ERROR } from '../../api/_lib/cardText';

// api/_lib/cardText.ts (#517): what a drafted card's text may never hold.

const problem = (text: string, max = 100) => textProblem(text, 'the line', max);
const LINK = 'the line holds a link, an address or an @name';

describe('textProblem', () => {
  it('accepts plain words, and names the line that is blank', () => {
    expect(problem('Deal five tiles to each player.')).toBeNull();
    expect(problem('')).toBe('the line is blank');
  });

  it('refuses a line over the longest, and takes one exactly as long', () => {
    expect(problem('abcde', 5)).toBeNull();
    expect(problem('abcdef', 5)).toBe('the line is longer than 5 characters');
  });

  it.each(['<b>bold</b>', 'a <br> b', '</p>', 'Tom &amp; Jerry', 'x &AMP; y'])('refuses markup in %s', (text) => {
    expect(problem(text)).toBe('the line holds markup');
  });

  it.each(['3 < 4 and 5 > 2', 'Fish & chips', 'a <3 b', '< b>', '&1;', 'a & b; c'])(
    'accepts %s, which is not markup',
    (text) => {
      expect(problem(text)).toBeNull();
    },
  );

  it.each([
    ['a scheme', 'go to http://x'],
    ['a scheme with symbols', 'git+ssh://host'],
    ['a scheme ending in a digit', 'x1://y'],
    ['a one-letter scheme', 'a://b'],
    ['www.', 'see www.rules'],
    ['a domain whose middle label starts with a dash', 'a.--.com'],
    ['a bare domain', 'read example.com today'],
    ['a subdomain', 'read rules.example.org today'],
    ['a games domain', 'at x.game'],
    ['a games domain, plural', 'at x.games'],
    ['a hyphenated domain', 'at my-site.io'],
    ['a digit domain', 'at a1.dev'],
    ['a Markdown link', 'see [here](there)'],
    ['an empty Markdown link', 'see [](x)'],
    ['an e-mail address', 'mail a.b+c@d-e.f'],
    ['an @name', 'ask @someone'],
    ['an @name that starts the line', '@someone'],
    ['an @name after a symbol', 'ask (@someone)'],
  ])('refuses %s', (_name, text) => {
    expect(problem(text)).toBe(LINK);
  });

  it.each([
    ['a domain ending the top-level name early', 'at example.community'],
    ['a dot in a sentence', 'Stop.Go on.'],
    ['an unknown ending', 'file.txt'],
    ['a bracket with no link', 'a [b] (c)'],
    ['an @ inside a word', 'x@y'],
    ['an @ with no name', 'a @ b'],
    ['a colon', 'Note: it is fine'],
    ['a scheme-less slash pair', 'a // b'],
  ])('accepts %s', (_name, text) => {
    expect(problem(text)).toBeNull();
  });

  it('checks the length before the markup, and the markup before the link', () => {
    expect(problem('<b>http://x</b>')).toBe('the line holds markup');
    expect(problem('<b>x</b>'.repeat(20), 10)).toBe('the line is longer than 10 characters');
  });

  it('names the SDK’s own timeout', () => {
    expect(TIMEOUT_ERROR).toBe('APIConnectionTimeoutError');
  });
});
