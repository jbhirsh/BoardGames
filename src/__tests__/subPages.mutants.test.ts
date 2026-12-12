// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { opensRulesPage } from '../utils/subPages';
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
