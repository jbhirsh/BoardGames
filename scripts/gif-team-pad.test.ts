// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import teamPad from './gif-scenarios/team-pad.ts';

// The team pad scenario (#423) against a fake page: what it opens and waits
// for, and the taps it makes, in order.

const clicked = vi.hoisted(() => [] as string[]);
vi.mock('./gif-shots.ts', () => ({
  clickInShot: (_page: unknown, _gif: unknown, target: { name: string }) => {
    clicked.push(target.name);
    return Promise.resolve();
  },
}));

function fakes() {
  const log: string[] = [];
  clicked.length = 0;
  const locator = (name: string) => ({
    name,
    waitFor: () => {
      log.push(`waitFor ${name}`);
      return Promise.resolve();
    },
  });
  const page = {
    getByRole: (role: string, options?: { name: string | RegExp }) => locator(`${role} ${options?.name}`),
  };
  return { page: page as unknown as Page, gif: {} as Gif, log };
}

describe('the team pad scenario', () => {
  it("opens Taboo's pad and waits for its Save", async () => {
    const { page, log } = fakes();
    expect(teamPad.path).toBe('/score/taboo');
    await teamPad.ready!(page);
    expect(log).toEqual(['waitFor button Save']);
  });

  it('saves, starts the timer, scores a turn, ends it and waits for the next team', async () => {
    const { page, gif, log } = fakes();
    await teamPad.play(page, gif);
    expect(clicked).toEqual([
      'button Save',
      'button Start the timer',
      'button More Cards guessed',
      'button More Cards guessed',
      'button More Cards guessed',
      'button More Squeaked or skipped',
      'button /^End turn/',
    ]);
    expect(log).toEqual(["waitFor heading Team 2's turn"]);
  });
});
