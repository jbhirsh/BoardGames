// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import scenario from './gif-scenarios/hogwarts-campaign.ts';

// The hogwarts-campaign scenario on a fake page: the log it answers and keeps,
// then each tap in order.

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
    isVisible: () => Promise.resolve(true),
    getByRole: (role: string, options: { name: string | RegExp }) => locator(`${name} > ${role} ${options.name}`),
    getByText: (text: string) => locator(`${name} > text ${text}`),
    waitFor: () => note(`waitFor ${name}`),
  });
  const page = {
    addInitScript: () => Promise.resolve(),
    getByRole: (role: string, options: { name: string | RegExp }) => locator(`${role} ${options.name}`),
    getByText: (text: string) => locator(`text ${text}`),
  };
  const gif = {
    hold: () => Promise.resolve(),
    scroll: (_page: unknown, dy: number) => note(`scroll ${dy}`),
    clickInShot: (_page: unknown, target: { name: string }) => note(`click ${target.name}`),
  };
  return { page: page as unknown as Page, gif: gif as unknown as Gif, log };
}

type Play = { id: string; chapter: string; playedOn: string; players: { won: boolean }[] };
const plays = () => (shots.answers.Plays({}) as { plays: Play[] }).plays;

describe('the hogwarts-campaign scenario', () => {
  it('opens the campaign at phone size, with Game 1 won and Game 2 lost', async () => {
    const { page, log } = fakes();
    expect([scenario.path, scenario.viewport]).toEqual(['/rules/hogwarts-battle', { width: 402, height: 874 }]);
    await scenario.setup(page);
    expect(plays().map((p) => [p.chapter, p.players.some((x) => x.won)])).toEqual([
      ['game-2', false],
      ['game-1', true],
    ]);
    await scenario.ready(page);
    expect(log).toEqual(['waitFor button /Rule Helper/']);
  });

  it('keeps the attempt saved at the top of the log', async () => {
    const { page } = fakes();
    await scenario.setup(page);
    const saved = { id: 'n', chapter: 'game-2', playedOn: '2026-12-27', players: [{ won: true }] };
    expect(shots.answers.LogPlay({ play: saved })).toEqual({ logPlay: { id: 'n' } });
    expect(plays()).toHaveLength(3);
    expect(plays()[0]).toEqual({ ...saved, createdAt: 200 });
  });

  it('wins Game 2 with a house rule added, then taps Game 3', async () => {
    const { page, gif, log } = fakes();
    await scenario.play(page, gif);
    const sheet = 'dialog Log Game 2';
    expect(log).toEqual([
      'click button Rule Helper',
      'click group Rule Helper > button Campaign',
      'waitFor button Log Game 2',
      'click button Log Game 2',
      `waitFor ${sheet}`,
      `click ${sheet} > text Won`,
      'scroll 1500',
      `click ${sheet} > checkbox Epic mode`,
      `click ${sheet} > button Save Game 2, won`,
      'waitFor text Game 2 won.',
      'click button /^Game 3/',
    ]);
  });
});
