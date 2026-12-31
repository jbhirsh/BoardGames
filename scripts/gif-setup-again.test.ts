// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import setupAgain from './gif-scenarios/setup-again.ts';

/** A page and gif that log every call, in order, naming each element by its role and name. */
function fakes() {
  const log: unknown[][] = [];
  const element = (label: string) => ({
    label,
    isVisible: () => Promise.resolve(true),
    waitFor: () => Promise.resolve(),
    first: () => element(label),
    getByRole: (role: string, options?: { name?: string }) => element(`${role} ${String(options?.name)}`),
    all: () => Promise.resolve([element('checkbox 1'), element('checkbox 2')]),
    click: () => Promise.resolve(void log.push(['tap', label])),
    scrollIntoViewIfNeeded: () => Promise.resolve(void log.push(['scroll', label])),
  });
  const gif = {
    hold: () => Promise.resolve(),
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['click', (target as unknown as { label: string }).label]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: element('page') as unknown as Page, gif, log };
}

describe('the set up again scenario', () => {
  it('is ready with Catan’s Setup open, every step ticked and the button in view', async () => {
    const { page, log } = fakes();

    await setupAgain.ready(page);

    expect(log).toEqual([
      ['tap', 'button Rule Helper'],
      ['tap', 'button Setup'],
      ['tap', 'checkbox 1'],
      ['tap', 'checkbox 2'],
      ['scroll', 'button Set up again'],
    ]);
  });

  it('taps Set up again', async () => {
    const { page, gif, log } = fakes();

    await setupAgain.play(page, gif);

    expect(log).toEqual([['click', 'button Set up again']]);
  });
});
