// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { firstPathOf, readCards, tableFactsOf, timerPathOf } from '../data/gameCards';
import { SETUP_CARDS } from '../../test-fixtures/setupCards';

const CARDS = readCards(SETUP_CARDS);

describe('tableFactsOf', () => {
  it('reads every fixture card, so no fact is lost to a shape the page refuses', () => {
    for (const { gameId } of SETUP_CARDS) expect(CARDS.get(gameId)?.setup, gameId).toBeDefined();
  });

  it('gives a game its card’s facts', () => {
    expect(tableFactsOf(CARDS, 'poetry-for-neanderthals')).toMatchObject({
      turnSeconds: 90,
      teamTimer: true,
      teamNames: ['Team Glad', 'Team Mad'],
    });
  });

  it('offers teams in the Card Deck only where a game’s own card says so', () => {
    expect(tableFactsOf(CARDS, 'card-deck', 'euchre').teams).toBe(true);
    expect(tableFactsOf(CARDS, 'card-deck', 'spades').teams).toBe(true);
    expect(tableFactsOf(CARDS, 'card-deck', 'hearts').teams).toBeUndefined();
    expect(tableFactsOf(CARDS, 'card-deck').teams).toBeUndefined();
  });

  it('keeps the game’s facts on a tab whose own card says nothing', () => {
    const tab = SETUP_CARDS.find((c) => c.gameId === 'catan')!;
    const cards = readCards([
      { ...tab, gameId: 'taboo', body: JSON.stringify({ ...JSON.parse(tab.body), turnSeconds: 30 }) },
      { ...tab, gameId: 'taboo.party' },
    ]);
    expect(tableFactsOf(cards, 'taboo', 'party').turnSeconds).toBe(30);
  });

  it.each(['no-such-game', 'constructor', '__proto__'])('gives nothing for %j', (slug) => {
    expect(tableFactsOf(CARDS, slug).turnSeconds).toBeUndefined();
  });
});

describe('timerPathOf', () => {
  const card = SETUP_CARDS.find((c) => c.gameId === 'catan')!;
  const timed = (gameId: string, turnSeconds: number) => ({
    ...card,
    gameId,
    body: JSON.stringify({ ...JSON.parse(card.body), turnSeconds }),
  });

  it('names the tab only when the tab’s own card sets the length', () => {
    const own = readCards([timed('card-deck.euchre', 30)]);
    expect(timerPathOf(own, 'card-deck', 'euchre')).toBe('/timer/card-deck?game=euchre');
    expect(timerPathOf(own, 'card-deck', 'hearts')).toBeUndefined();
    const games = readCards([timed('taboo', 60)]);
    expect(timerPathOf(games, 'taboo', 'party')).toBe('/timer/taboo');
    expect(timerPathOf(games, 'taboo')).toBe('/timer/taboo');
  });
});

describe('firstPathOf', () => {
  it('names a tab only when it has a setup card of its own', () => {
    const card = SETUP_CARDS.find((c) => c.gameId === 'catan')!;
    const cards = readCards([{ ...card, gameId: 'catan.seafarers' }]);
    expect(firstPathOf(cards, 'catan', 'seafarers')).toBe('/first/catan?game=seafarers');
    expect(firstPathOf(cards, 'catan', 'cities')).toBe('/first/catan');
    expect(firstPathOf(cards, 'catan', undefined)).toBe('/first/catan');
    expect(firstPathOf(undefined, 'catan', 'seafarers')).toBe('/first/catan');
    const scoreOnly = new Map([['catan.cities', {}]]);
    expect(firstPathOf(scoreOnly, 'catan', 'cities')).toBe('/first/catan');
  });
});
