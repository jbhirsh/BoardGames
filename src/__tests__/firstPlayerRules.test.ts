// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  FIRST_PLAYER_RULES,
  FIXED_FIRST_PLAYER,
  deckLeaderFixed,
  TEAM_GAMES,
  fixedFirstPlayer,
  teamPlay,
} from '../data/firstPlayerRules';

describe('fixedFirstPlayer', () => {
  it('names the rule and its page for a game whose book fixes the first player', () => {
    expect(fixedFirstPlayer('ticket-to-ride')).toEqual({
      rule: 'The most experienced traveler goes first.',
      page: 2,
    });
  });

  it('is undefined for a game that rolls, lets the players choose, or says nothing', () => {
    for (const slug of ['risk', 'uno', 'exploding-kittens', '7-wonders', 'bananagrams', 'toString']) {
      expect(fixedFirstPlayer(slug)).toBeUndefined();
    }
  });

  it('keeps a game with a team-only rule on its picker', () => {
    for (const slug of Object.keys(FIRST_PLAYER_RULES)) expect(fixedFirstPlayer(slug)).toBeUndefined();
  });

  it('gives every rule a sentence and a rulebook page', () => {
    for (const { rule, page } of Object.values(FIXED_FIRST_PLAYER)) {
      expect(rule).toMatch(/\.$/);
      expect(page).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('teamPlay', () => {
  it('is true for a game the rulebook plays in teams and false for any other', () => {
    expect(teamPlay('taboo')).toBe(true);
    expect(teamPlay('bananagrams')).toBe(false);
    expect(teamPlay('constructor')).toBe(false);
  });

  it('offers Team in the Card Deck only for Euchre and Spades', () => {
    expect(teamPlay('card-deck', 'euchre')).toBe(true);
    expect(teamPlay('card-deck', 'spades')).toBe(true);
    expect(teamPlay('card-deck', 'hearts')).toBe(false);
    expect(teamPlay('card-deck')).toBe(false);
  });

  it('lists no game whose page offers no choice of team', () => {
    for (const slug of Object.keys(TEAM_GAMES)) {
      expect(fixedFirstPlayer(slug)).toBeUndefined();
      expect(FIRST_PLAYER_RULES[slug]?.within).toBeUndefined();
    }
  });
});

describe('FIXED_FIRST_PLAYER keys', () => {
  it('are readable game ids, never a suggestion id (a game is named for its title)', () => {
    for (const slug of Object.keys(FIXED_FIRST_PLAYER)) expect(slug.startsWith('sug-'), slug).toBe(false);
  });
});

describe('deckLeaderFixed', () => {
  it('is true for the card games whose rulebook names who leads, and false for the rest', () => {
    for (const sub of ['euchre', 'spades', 'hearts']) expect(deckLeaderFixed(sub)).toBe(true);
    for (const sub of ['crazy-eights', 'rummy', 'golf']) expect(deckLeaderFixed(sub)).toBe(false);
  });
});
