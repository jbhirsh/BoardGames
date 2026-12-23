// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { opensRulesPage, opensScorePad, scoreLink } from '../utils/subPages';
import { readCards } from '../data/gameCards';
import { SCORE_PAD_CARDS } from '../../test-fixtures/scorePadCards';
import type { CollectionAnswer, Game } from '../data/types';

const game = (over: Partial<Game>) => ({ slug: 'bare', name: 'Bare', ...over }) as Game;
const answer = (collection: Game[], comingSoon: Game[] = []): CollectionAnswer => ({
  collection,
  comingSoon,
  collectionStatus: 'loaded',
});

describe('opensRulesPage', () => {
  it('opens no page for a game with no rulebook that is not on its way', () => {
    expect(opensRulesPage('bare', answer([game({})]))).toBe(false);
  });

  it('opens one for a game with a rulebook, and one on its way with none', () => {
    expect(opensRulesPage('bare', answer([game({ rules: '/bare.pdf' })]))).toBe(true);
    expect(opensRulesPage('bare', answer([], [game({ arriving: '2027-01-01' })]))).toBe(true);
  });
});

describe('opensScorePad, given the games answer', () => {
  it('waits for a collection still loading, for any slug, so the page can open and wait', () => {
    expect(opensScorePad('bare', undefined, { collectionStatus: 'loading' })).toBe(true);
  });

  it('opens no pad for no slug, and waits for the answer for a game inside one', () => {
    expect(opensScorePad(undefined, undefined, { collectionStatus: 'loading' })).toBe(false);
    expect(opensScorePad('bare', 'part', { collectionStatus: 'loading' })).toBe(true);
  });

  it('opens a game inside one only for a playable calculator of its own', () => {
    const cards = readCards(SCORE_PAD_CARDS);
    const loaded = { collectionStatus: 'loaded' as const, cards };
    expect(opensScorePad('card-deck', 'hearts', loaded)).toBe(true);
    expect(opensScorePad('card-deck', 'spoons', loaded)).toBe(false);
    expect(opensScorePad('uno', 'part', loaded)).toBe(false);
  });

  it('links a rules tab to its own calculator, else its game’s', () => {
    const cards = readCards(SCORE_PAD_CARDS);
    expect(scoreLink(cards, 'card-deck', 'hearts')).toBe('/score/card-deck/hearts');
    expect(scoreLink(cards, 'card-deck', 'spoons')).toBeNull();
    expect(scoreLink(cards, 'uno', 'part')).toBe('/score/uno');
    expect(scoreLink(cards, 'dominion', 'intrigue')).toBe('/score/dominion');
    expect(scoreLink(undefined, 'uno')).toBeNull();
    expect(scoreLink(undefined, 'card-deck', 'hearts')).toBeNull();
  });

  it('opens no pad for a loaded collection with no approved calculator for the game', () => {
    expect(opensScorePad('bare', undefined, { collectionStatus: 'loaded', cards: new Map() })).toBe(false);
  });
});
