// @vitest-environment node
// Property tests (fast-check) for the team pad's scoring and its loader, over
// generated games rather than hand-picked ones. A failure prints the seed and
// the shrunk counterexample.
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { TEAM_GAMES, type TeamGameId } from './helpers/padRules';
import { MAX_COUNT, MAX_TURNS, bandFor, kindsFor, readTeamSave, teamStanding, turnPoints } from '../utils/teamPad';

const ids = Object.keys(TEAM_GAMES) as TeamGameId[];
const game = fc.constantFrom(...ids);
const twoOf = (id: TeamGameId) => (TEAM_GAMES[id].twoPlayer ? fc.boolean() : fc.constant(false));
const setup = game.chain((id) => twoOf(id).map((two) => ({ id, two, rules: TEAM_GAMES[id] })));
const turn = (width: number) =>
  fc.array(fc.integer({ min: 0, max: MAX_COUNT }), { minLength: width, maxLength: width });
const played = setup.chain((s) =>
  fc
    .tuple(fc.integer({ min: 1, max: MAX_TURNS }), fc.array(turn(kindsFor(s.rules, s.two).length), { maxLength: 24 }))
    .map(([turns, log]) => ({ ...s, turns, log })),
);

describe('the team pad', () => {
  it('never throws, and always has whose turn it is, a round and a winner of the right shape', async () => {
    await fc.assert(
      fc.property(played, ({ rules, two, turns, log }) => {
        const s = teamStanding(rules, two, turns, log);
        expect([0, 1]).toContain(s.turn);
        expect(s.round).toBeGreaterThanOrEqual(1);
        expect(s.rounds!).toBeGreaterThanOrEqual(turns);
        expect(s.round <= s.rounds! || s.over).toBe(true);
        if (!s.over || two) expect(s.winner).toBe(-1);
        else if (s.winner !== -1) expect(s.scores[s.winner]).toBeGreaterThan(s.scores[1 - s.winner]);
        else expect.unreachable('a finished team game has a winner');
      }),
    );
  });

  it('adds up: a team game gives each point to exactly one team, a two-player slate is the sum of both', async () => {
    await fc.assert(
      fc.property(played, ({ rules, two, turns, log }) => {
        const s = teamStanding(rules, two, turns, log);
        const sum = log.reduce((n, counts) => {
          const { own, other } = turnPoints(rules, two, counts);
          return n + own + other;
        }, 0);
        expect(s.scores[0] + s.scores[1]).toBe(sum);
        if (two) expect(s.total).toBe(sum);
      }),
    );
  });

  it('is over exactly when every team has had its turns and they are not tied, or each player has been Poet', async () => {
    await fc.assert(
      fc.property(played, ({ rules, two, turns, log }) => {
        const s = teamStanding(rules, two, turns, log);
        const full = log.length >= 2 * turns;
        expect(s.over).toBe(two ? full : full && log.length % 2 === 0 && s.scores[0] !== s.scores[1]);
      }),
    );
  });

  it('rates every total as one of the bands, never lower for a higher total', async () => {
    const bands = TEAM_GAMES['poetry-for-neanderthals'].bands!;
    await fc.assert(
      fc.property(fc.integer({ min: -50, max: 200 }), fc.integer({ min: 0, max: 50 }), (n, more) => {
        const names = bands.map((b) => b.name);
        expect(names).toContain(bandFor(bands, n));
        expect(names.indexOf(bandFor(bands, n + more))).toBeGreaterThanOrEqual(names.indexOf(bandFor(bands, n)));
      }),
    );
  });

  it('reads back any game it could have saved, and refuses junk without throwing', async () => {
    await fc.assert(
      fc.property(played, fc.string({ maxLength: 12 }), ({ id, rules, two, turns, log }, name) => {
        const draft = log[0] ?? kindsFor(rules, two).map(() => 0);
        const save = { names: [name, name] as [string, string], two, turns, log, draft };
        expect(readTeamSave(TEAM_GAMES[id], JSON.parse(JSON.stringify(save)))).toEqual(save);
      }),
    );
    await fc.assert(fc.property(game, fc.anything(), (id, junk) => void readTeamSave(TEAM_GAMES[id], junk)));
  });
});
