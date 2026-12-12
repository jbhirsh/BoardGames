// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import filtersSheet from './gif-scenarios/filters-sheet.ts';

/** A page and gif that log every call, in order, naming each element by its role and name. */
function fakes() {
  const log: unknown[][] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      log.push([name, ...args]);
      return Promise.resolve();
    };
  const named = (role: string, options?: { name?: string | RegExp }) => ({
    label: `${role} ${String(options?.name)}`,
    getByRole: named,
    waitFor: record('waitFor'),
  });
  const page = {
    getByRole: named,
    waitForTimeout: record('wait'),
    keyboard: { type: record('type') },
  };
  const gif = {
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['click', (target as unknown as { label: string }).label]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

describe('the filters sheet scenario', () => {
  it('records the phone at its own size on the home page', () => {
    expect(filtersSheet.path).toBe('/');
    expect(filtersSheet.viewport).toEqual({ width: 402, height: 874 });
  });

  it('is ready once the Filters button is there', async () => {
    const { page, log } = fakes();

    await filtersSheet.ready(page);

    expect(log).toEqual([['waitFor']]);
  });

  it('opens the sheet, picks Sort and Time, types a player count, picks a keyword and shows the games', async () => {
    const { page, gif, log } = fakes();

    await filtersSheet.play(page, gif);

    const taps = log.filter(([kind]) => kind === 'click').map(([, label]) => label);
    expect(taps).toEqual([
      `button ${String(/^Filters/)}`,
      `button ${String(/^Sort/)}`,
      'radio Quickest First',
      `button ${String(/^Time/)}`,
      'radio Up to 30 min',
      'textbox Number of players',
      'button Strategy',
      `button ${String(/^Show \d+ games?$/)}`,
    ]);
    expect(log).toContainEqual(['type', '4', { delay: 350 }]);
  });
});
