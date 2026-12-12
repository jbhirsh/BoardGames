// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DECK_SETUP_GAMES, deckSetupCardFor } from '../data/deckSetup';

/** Words and numbers only, lower case: what two readings of a page share whatever the line breaks and quotes. */
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const page = (sub: string) =>
  readFileSync(`${import.meta.dirname}/fixtures/rules-text/card-deck.${sub}-page-1.txt`, 'utf8');

describe('the Card Deck games’ setup cards', () => {
  it('has a card for each of the twelve games', () => {
    expect(DECK_SETUP_GAMES).toHaveLength(12);
  });

  it.each(DECK_SETUP_GAMES)('%s: every line is its game’s own words at every count', (sub) => {
    const card = deckSetupCardFor(sub)!;
    expect(card.counts.length).toBeGreaterThan(0);
    for (const n of card.counts) {
      const lines = card.lines(n);
      expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
      for (const l of lines.filter((x) => x.id !== 'pick-first')) expect(plain(page(sub))).toContain(plain(l.quote!));
    }
  });
});

describe('reaching a deck game’s card by its rulebook slug', () => {
  it.each(DECK_SETUP_GAMES)('card-deck.%s opens its own card', async (sub) => {
    const { setupCardFor } = await import('../data/setup');
    expect(setupCardFor(`card-deck.${sub}`)).toBe(deckSetupCardFor(sub));
  });

  it('has none for the deck itself or an unknown game', async () => {
    const { setupCardFor } = await import('../data/setup');
    expect(setupCardFor('card-deck')).toBeUndefined();
    expect(setupCardFor('card-deck.nope')).toBeUndefined();
  });
});
