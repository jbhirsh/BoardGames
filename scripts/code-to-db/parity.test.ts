// The parity test of BoardGames#575's piece 1: every card written in code, converted (convert.ts) and
// read back through the page's own readers, per game, player count and level; and each scoreboard the
// conversion makes, played against the code pad with random games.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { storedCard } from '../../api/_lib/storedCard';
import { CARD_GAMES, TOKEN_GAMES, scorePadFor } from '../../src/data/scoreCalculators';
import { outcome, scoreRounds, type Round } from '../../src/utils/cardGameScores';
import { boardStanding } from '../../src/utils/generatedPads';
import { tokenStanding } from '../../src/utils/loveLetter';
import { compareScoring, compareSetup, compareTeams } from './compare';
import {
  codeSetup,
  convertCalculator,
  convertScoring,
  convertSetup,
  keyName,
  padKeys,
  scoringKeys,
  setupKeys,
} from './convert';

describe.each(setupKeys().map((k) => [keyName(k), k] as const))('%s setup card', (_, key) => {
  const converted = convertSetup(key, codeSetup(key));
  it('reads back as the code card does, but where a note or a decision says why', () => {
    expect(compareSetup(key, converted).filter((d) => d.why === null)).toEqual([]);
  });
  it('can be saved', () => {
    expect(storedCard('setup', converted.card)).not.toHaveProperty('problem');
  });
});

describe.each(scoringKeys().map((k) => [keyName(k), k] as const))('%s Scoring Rules', (_, key) => {
  const scoring = convertScoring(key);
  it('are the same, but where a note says why', () => {
    expect(compareScoring(key, scoring).filter((d) => d.why === null)).toEqual([]);
    expect(storedCard('scoring', scoring.card)).not.toHaveProperty('problem');
  });
});

describe.each(padKeys().map((k) => [keyName(k), k] as const))('%s calculator', (_, key) => {
  const calculator = convertCalculator(key);
  it('is saved once it has a quoted source, and reads the same', () => {
    const quoted = { ...calculator.card } as Record<string, unknown>;
    if (calculator.notes.some((n) => n.what === 'calculator needs a quoted source'))
      quoted.sources = [{ book: 1, page: 1, quote: 'Sample.' }];
    expect(storedCard('calculator', quoted)).not.toHaveProperty('problem');
    expect(compareTeams(key, calculator.card)).toEqual([]);
  });
});

const names = padKeys().map((k) => scorePadFor(k.game, k.part)!);

describe('a converted scoreboard ends the same game with the same leaders', () => {
  const rounds = names.flatMap((p) => (p.kind === 'rounds' && !CARD_GAMES[p.game].teams ? [p.game] : []));
  it.each(rounds)('%s', (game) => {
    const { goal, minPlayers, maxPlayers } = CARD_GAMES[game];
    const key = padKeys().find((k) => {
      const p = scorePadFor(k.game, k.part)!;
      return p.kind === 'rounds' && p.game === game;
    })!;
    const card = convertCalculator(key).card;
    expect(card.type).toBe('scoreboard');
    if (card.type !== 'scoreboard') return;
    fc.assert(
      fc.property(
        fc
          .integer({ min: minPlayers, max: maxPlayers })
          .chain((n) =>
            fc.tuple(
              fc.constant(n),
              fc.array(
                fc.tuple(
                  fc.integer({ min: 0, max: n - 1 }),
                  fc.array(fc.integer({ min: 0, max: 26 }), { minLength: n, maxLength: n }),
                ),
                { maxLength: 14 },
              ),
            ),
          ),
        ([n, raw]) => {
          const code = raw.map(([who, hands]): Round => {
            if (game === 'golf') return { game, scores: hands };
            if (game === 'hearts') return { game, moon: hands[0] === 0 ? who : null, taken: hands };
            return { game: game as 'uno' | 'rummy', out: who, hands };
          });
          const played = scoreRounds(code, n);
          const stored = boardStanding(card, played.points, n);
          const was = outcome(goal, played.totals, code.length);
          expect(stored.totals).toEqual(played.totals);
          expect({ over: stored.over, leaders: stored.leaders }).toEqual(was);
        },
      ),
    );
  });

  it('love-letter wins at the same tokens', () => {
    const card = convertCalculator({ game: 'love-letter', part: '' }).card;
    if (card.type !== 'scoreboard') throw new Error('not a scoreboard');
    const { minPlayers, maxPlayers } = TOKEN_GAMES['love-letter'];
    for (let n = minPlayers; n <= maxPlayers; n++)
      for (let t = 0; t <= 8; t++) {
        const tokens = Array.from({ length: n }, (_, i) => (i === 0 ? t : 0));
        const rounds = Array.from({ length: t }, () => tokens.map((_, i) => (i === 0 ? 1 : 0)));
        expect(boardStanding(card, rounds, n).over).toBe(tokenStanding('love-letter', tokens).over);
      }
  });
});
