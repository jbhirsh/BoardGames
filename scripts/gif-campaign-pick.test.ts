// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import scenario from './gif-scenarios/campaign-pick.ts';

// The campaign-pick scenario on a fake page: the log it answers, then each tap in order.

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
  const locator = (name: string) => ({ name, waitFor: () => note(`waitFor ${name}`) });
  const page = {
    addInitScript: () => Promise.resolve(),
    getByRole: (role: string, options: { name: RegExp }) => locator(`${role} ${options.name}`),
    locator: (selector: string) => locator(selector),
  };
  const gif = {
    hold: () => Promise.resolve(),
    clickInShot: (_page: unknown, target: { name: string }) => note(`click ${target.name}`),
  };
  return { page: page as unknown as Page, gif: gif as unknown as Gif, log };
}

describe('the campaign-pick scenario', () => {
  it('opens the campaign at desktop size, with Game 1 won and Game 2 lost', async () => {
    const { page, log } = fakes();
    expect([scenario.path, scenario.viewport]).toEqual(['/campaign/hogwarts-battle', { width: 1470, height: 956 }]);
    await scenario.setup(page);
    await scenario.ready(page);
    expect(log).toEqual(['waitFor button /^Game 6/']);
    const { plays } = shots.answers.Plays({}) as { plays: { chapter: string }[] };
    expect(plays.map((play) => play.chapter)).toEqual(['game-2', 'game-1']);
    expect(shots.answers.CampaignStart({})).toEqual({ campaignStart: null });
  });

  it('taps a window, then two rows', async () => {
    const { page, gif, log } = fakes();
    await scenario.play(page, gif);
    expect(log).toEqual(['click g[data-window="game-6"]', 'click button /^Game 4/', 'click button /^Game 1/']);
  });
});
