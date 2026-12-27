// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Locator, Page } from '@playwright/test';
import type { HoldingGif } from './gif-types.ts';
import catan from './gif-scenarios/catan-pad.ts';

/** A locator named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    waitFor: () => {
      log.push(['waitFor', name]);
      return Promise.resolve();
    },
    getByRole: (role: string) => ({ nth: (n: number) => locator(log, `${name} ${role} ${n}`) }),
  };
}

function fakes(side: HoldingGif['side']) {
  const log: unknown[][] = [];
  const holds: number[] = [];
  const page = {
    getByRole: (role: string, options: { name: string | RegExp }) => locator(log, `${role} ${String(options.name)}`),
    getByText: (text: string) => locator(log, `text ${text}`),
  };
  const gif = {
    side,
    clickInShot: vi.fn((_page: Page, target: Locator) => {
      log.push(['click', (target as unknown as { name: string }).name]);
      return Promise.resolve();
    }),
    hold: vi.fn((ms: number) => {
      holds.push(ms);
      return Promise.resolve();
    }),
  } as unknown as HoldingGif;
  return { page: page as unknown as Page, gif, log, holds };
}

describe('the catan-pad scenario', () => {
  it('records the phone, light, on Catan’s score page', () => {
    expect(catan.path).toBe('/score/catan');
    expect(catan.viewport).toEqual({ width: 402, height: 874 });
    expect(catan.colorScheme).toBe('light');
  });

  it('is ready on setup, or on main’s not-found page before the pad was there', async () => {
    const after = fakes('after');
    await catan.ready(after.page, after.gif);
    expect(after.log).toEqual([['waitFor', 'heading Who’s settling?']]);
    const before = fakes('before');
    await catan.ready(before.page, before.gif);
    expect(before.log).toEqual([['waitFor', 'heading No score calculator']]);
  });

  it('only holds the page on the before side', async () => {
    const { page, gif, log, holds } = fakes('before');
    await catan.play(page, gif);
    expect(log).toEqual([]);
    expect(holds).toEqual([1500]);
  });

  it('builds, moves an award, undoes and logs the dice, waiting for the streak', async () => {
    const { page, gif, log, holds } = fakes('after');
    await catan.play(page, gif);
    expect(holds).toEqual([1500, ...Array<number>(11).fill(900), 2000]);
    expect(log.map(([, what]) => what)).toEqual([
      'button Start',
      'button Add a city for Player 1',
      'button Add a settlement for Player 1',
      'button /^Longest Road/',
      'list Players button 1',
      'button /^Longest Road/',
      'button /^Undo:/',
      'radio Dice log',
      'button Rolled 8',
      'button Rolled 7',
      'button Rolled 7',
      'text 7 is on a streak: twice in a row',
    ]);
  });
});
