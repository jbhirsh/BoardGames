import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

// poll.html is the page a poll's link preview reads (group chats fetch the raw
// HTML, not what the app draws): index.html with a poll's title and no address
// of its own. It is a copy, so this keeps the two in step.

const read = (file: string) => readFileSync(file, 'utf-8');
const index = read('index.html');
const poll = read('poll.html');
const body = (html: string) => html.slice(html.indexOf('<body'));
const meta = (html: string, attribute: string, value: string) =>
  (html.match(/<meta\s[^>]*>/g) ?? [])
    .find((tag) => tag.includes(`${attribute}="${value}"`))
    ?.match(/\scontent="([^"]*)"/)?.[1];

describe('poll.html', () => {
  it('says "Game Room Poll" for every poll, in its title and its preview', () => {
    expect(poll).toContain('<title>Game Room Poll</title>');
    expect(meta(poll, 'property', 'og:title')).toBe('Game Room Poll');
    expect(meta(poll, 'property', 'og:image')).toBe(meta(index, 'property', 'og:image'));
    expect(meta(poll, 'name', 'twitter:card')).toBe('summary_large_image');
  });

  it('has no address of its own, which would make a poll look like the home page, and asks not to be indexed or sent on', () => {
    expect(poll).not.toMatch(/property="og:url"/);
    expect(meta(poll, 'name', 'robots')).toBe('noindex');
    expect(meta(poll, 'name', 'referrer')).toBe('no-referrer');
  });

  it("is the app's own page otherwise: the same body, theme script, manifest and fonts", () => {
    expect(body(poll)).toBe(body(index));
    for (const shared of [
      'rel="manifest"',
      'name="theme-color"',
      "localStorage.getItem('gameroom:theme')",
      'playfair-display-latin.woff2',
    ])
      expect(poll).toContain(shared);
  });
});
