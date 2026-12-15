// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { opensRulesPage, opensScorePad } from '../utils/subPages';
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

  it('opens no pad for no slug, or for a part of a game, whatever the collection is doing', () => {
    expect(opensScorePad(undefined, undefined, { collectionStatus: 'loading' })).toBe(false);
    expect(opensScorePad('bare', 'part', { collectionStatus: 'loading' })).toBe(false);
  });

  it('opens no pad for a loaded collection with no approved calculator for the game', () => {
    expect(opensScorePad('bare', undefined, { collectionStatus: 'loaded', cards: new Map() })).toBe(false);
  });
});
