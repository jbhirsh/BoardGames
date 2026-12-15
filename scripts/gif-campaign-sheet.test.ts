// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import campaignSheet from './gif-scenarios/campaign-sheet.ts';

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
    getByText: (text: string) => ({ waitFor: () => record('waitFor')(text) }),
    waitForTimeout: record('wait'),
  };
  const gif = {
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['click', (target as unknown as { label: string }).label]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

describe('the campaign sheet scenario', () => {
  it('records the phone at its own size on the pad', () => {
    expect(campaignSheet.path).toBe('/score/dungeon-crawler-carl-unstoppable');
    expect(campaignSheet.viewport).toEqual({ width: 402, height: 874 });
  });

  it('is ready once Floor 1 can be recorded', async () => {
    const { page, log } = fakes();

    await campaignSheet.ready(page);

    expect(log).toEqual([['waitFor']]);
  });

  it('records Floor 1 as cleared with two achievements and a boss, then saves it', async () => {
    const { page, gif, log } = fakes();

    await campaignSheet.play(page, gif);

    const taps = log.filter(([kind]) => kind === 'click').map(([, label]) => label);
    expect(taps).toEqual([
      `button ${String(/Floor 1\s*Record/)}`,
      'button Yes',
      'button HI ZEV!, 1 XP',
      'button What Big Muscles You Have!, 2 XP',
      'button Medusadon, 2 XP',
      'button Save floor',
    ]);
    expect(log).toContainEqual(['waitFor', 'Floor 2 is next']);
  });
});
