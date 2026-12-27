// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { COLLECTION, COMING_SOON, SHELF } from './helpers/collection';
import type { CollectionAnswer } from '../data/types';
import { SCORE_PAD_KEYS } from '../data/scoreCalculators';
import { rulebooks } from '../utils/rulebooks';
import { readCards } from '../data/gameCards';
import { SETUP_CARDS } from '../../test-fixtures/setupCards';
import { findGame, opensFirstPlayer, opensRulesPage, opensScorePad, opensTimer } from '../utils/subPages';

const LOADED: CollectionAnswer = { collection: SHELF, comingSoon: COMING_SOON, collectionStatus: 'loaded' };

describe('findGame', () => {
  it('finds a game on the shelf or on its way by its slug, and nothing else', () => {
    for (const game of COLLECTION) expect(findGame(LOADED, game.slug)).toEqual(game);
    expect(findGame(LOADED, 'no-such-game')).toBeUndefined();
    expect(findGame(LOADED, undefined)).toBeUndefined();
  });
});

describe('opensRulesPage', () => {
  it('opens every game with a rulebook or on its way, and none else', () => {
    for (const game of COLLECTION) {
      expect(opensRulesPage(game.slug, LOADED), game.slug).toBe(
        rulebooks(game).length > 0 || game.arriving !== undefined,
      );
    }
  });

  it.each([undefined, '', 'no-such-game'])('opens no page for %j', (slug) => {
    expect(opensRulesPage(slug, LOADED)).toBe(false);
  });

  it.each(['loading', 'failed'] as const)(
    'opens any address while the collection is %s, to wait or say so',
    (status) => {
      const none: CollectionAnswer = { collection: [], comingSoon: [], collectionStatus: status };
      expect(opensRulesPage('no-such-game', none)).toBe(true);
      expect(opensRulesPage('catan', none)).toBe(true);
    },
  );
});

describe('opensScorePad', () => {
  it('opens every pad, a game inside a deck included', () => {
    for (const key of SCORE_PAD_KEYS) {
      const [slug, part] = key.split('/');
      expect(opensScorePad(slug, part), key).toBe(true);
    }
  });

  it.each([
    [undefined, undefined],
    ['no-such-game', undefined],
    ['risk', undefined],
    ['7-wonders', 'no-such-part'],
    ['card-deck', 'no-such-game'],
  ])('opens no pad for %j / %j', (slug, part) => {
    expect(opensScorePad(slug, part)).toBe(false);
  });
});

describe('opensTimer', () => {
  const games = { ...LOADED, cards: readCards(SETUP_CARDS) };

  it.each(['poetry-for-neanderthals', 'taboo', 'cranium', 'mysterium', 'caroling-charades'])(
    'opens %s, whose card has a turn length',
    (slug) => {
      expect(opensTimer(slug, games)).toBe(true);
    },
  );

  it.each([undefined, 'no-such-game', 'catan', 'codenames', '__proto__', 'constructor'])(
    'opens no timer for %j',
    (slug) => {
      expect(opensTimer(slug, games)).toBe(false);
    },
  );

  it('opens a game whose length is on a tab’s card only', () => {
    const tab = SETUP_CARDS.find((c) => c.gameId === 'taboo')!;
    const cards = readCards([{ ...tab, gameId: 'card-deck.euchre' }]);
    expect(opensTimer('card-deck', { ...LOADED, cards })).toBe(true);
    expect(opensTimer('card', { ...LOADED, cards })).toBe(false);
  });

  it('opens no timer without cards, or for a game with no setup card', () => {
    expect(opensTimer('taboo', LOADED)).toBe(false);
    const howto = readCards([{ gameId: 'taboo', kind: 'howto', body: JSON.stringify({ lines: [] }) }]);
    expect(opensTimer('taboo', { ...LOADED, cards: howto })).toBe(false);
  });

  it.each(['loading', 'failed'] as const)('opens any address while the collection is %s', (status) => {
    expect(opensTimer('catan', { collectionStatus: status })).toBe(true);
  });
});

describe('a page that draws from the cards', () => {
  it.each(['loading', 'failed'] as const)('opens any address while the cards are %s', (cardsStatus) => {
    const games = { ...LOADED, cardsStatus };
    expect(opensTimer('catan', games)).toBe(true);
    expect(opensScorePad('mysterium', undefined, games)).toBe(true);
  });
});

describe('opensFirstPlayer', () => {
  it('opens for every game of the collection, on the shelf or on its way', () => {
    for (const game of COLLECTION) expect(opensFirstPlayer(game.slug, LOADED), game.slug).toBe(true);
  });

  it('opens the page for no game at all, whose address names none', () => {
    expect(opensFirstPlayer(undefined, LOADED)).toBe(true);
  });

  it.each(['', 'no-such-game'])('opens no page for %j once the collection is in', (slug) => {
    expect(opensFirstPlayer(slug, LOADED)).toBe(false);
  });

  it.each(['loading', 'failed'] as const)('opens any address while the collection is %s', (status) => {
    const none: CollectionAnswer = { collection: [], comingSoon: [], collectionStatus: status };
    expect(opensFirstPlayer('no-such-game', none)).toBe(true);
    expect(opensFirstPlayer('catan', none)).toBe(true);
    expect(opensFirstPlayer(undefined, none)).toBe(true);
  });
});
