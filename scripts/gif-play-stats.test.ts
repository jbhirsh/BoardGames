// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import { daysAgo } from './gif-plays.ts';
import scenario from './gif-scenarios/play-stats.ts';

// The play-stats scenario on a fake page: sign-in, the log it answers, then
// each tap in order.

const shots = vi.hoisted((): { answers: Record<string, (variables: object) => unknown> } => ({ answers: {} }));
vi.mock('./gif-shots.ts', () => ({
  asOwner: (_page: unknown, answers: typeof shots.answers) => {
    shots.answers = answers;
    return Promise.resolve();
  },
}));

function fakes() {
  const log: string[] = [];
  const note = (line: string) => {
    log.push(line);
    return Promise.resolve();
  };
  const locator = (name: string): Record<string, unknown> => ({
    name,
    first: () => locator(`${name} (first)`),
    getByRole: (role: string, options: { name: string | RegExp }) => locator(`${name} > ${role} ${options.name}`),
    waitFor: () => note(`waitFor ${name}`),
  });
  const scripts: Array<() => void> = [];
  const page = {
    addInitScript: (script: () => void) => {
      scripts.push(script);
      return Promise.resolve();
    },
    getByRole: (role: string, options: { name: string | RegExp }) => locator(`${role} ${options.name}`),
  };
  const gif = {
    hold: () => Promise.resolve(),
    clickInShot: (_page: unknown, target: { name: string }) => note(`click ${target.name}`),
  };
  return { page: page as unknown as Page, gif: gif as unknown as Gif, log, scripts };
}

type Play = { gameId: string; playedOn: string; players: { name: string; won: boolean }[] };

afterEach(() => vi.unstubAllGlobals());

describe('the play-stats scenario', () => {
  it('opens the log at phone size, in a browser that was the owner’s', async () => {
    const { page, scripts } = fakes();
    expect([scenario.path, scenario.viewport]).toEqual(['/plays', { width: 402, height: 874 }]);
    await scenario.setup(page);
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    scripts.forEach((s) => s());
    expect(setItem.mock.calls).toEqual([['gameroom:owner', '1']]);
  });

  it('answers ten plays, newest first, over more than a year, with two of Catan', async () => {
    const { page } = fakes();
    await scenario.setup(page);
    const { plays } = shots.answers.Plays({}) as { plays: Play[] };
    expect(plays).toHaveLength(10);
    const days = plays.map((p) => p.playedOn);
    expect(days).toEqual([...days].sort().reverse());
    expect([days[0], days[9]]).toEqual([daysAgo(0), daysAgo(420)]);
    expect(plays.filter((p) => p.gameId === 'catan')).toHaveLength(2);
    // The co-op game, won together once and lost together once.
    const coop = plays.filter((p) => p.gameId === 'pandemic').map((p) => p.players.filter((x) => x.won).length);
    expect(coop).toEqual([2, 0]);
  });

  it('is ready once the log leads to its stats', async () => {
    const { page, log } = fakes();
    await scenario.ready(page);
    expect(log).toEqual(['waitFor link Play stats']);
  });

  it('goes from the log to its stats and on to the shelf, where it dusts off a game for tonight', async () => {
    const { page, gif, log } = fakes();
    await scenario.play(page, gif);
    expect(log).toEqual([
      'click link Play stats',
      'waitFor heading Play stats',
      'click region Most played > button 2 plays of Catan',
      'click region Who wins > button /Dana/',
      'click link See the dusty shelf',
      'waitFor heading The dusty shelf',
      String.raw`click button /\. Never logged\.$/ (first)`,
      'click button Play it tonight',
    ]);
  });
});
