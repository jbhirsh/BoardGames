// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point } from './gif-types.ts';
import setupCard from './gif-scenarios/setup-card.ts';

// The setup card scenario (#424) against a fake page: what it waits for, and
// the taps it makes, in order.

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    waitFor: () => {
      log.push(['waitFor', name]);
      return Promise.resolve();
    },
    scrollIntoViewIfNeeded: () => Promise.resolve(),
    all: () => Promise.resolve([locator(log, `${name} #1`), locator(log, `${name} #2`)]),
    getByRole: (role: string, options?: { name: string | RegExp }) =>
      locator(log, options ? `${name} > ${role} ${options.name}` : `${name} > ${role}`),
  };
}

function fakes() {
  const log: unknown[][] = [];
  const page = {
    getByRole: (role: string, options?: { name: string | RegExp }) =>
      locator(log, options ? `${role} ${options.name}` : role),
    waitForTimeout: (ms: number) => {
      log.push(['wait', ms]);
      return Promise.resolve();
    },
  };
  const gif = {
    click: vi.fn((...args: Parameters<Gif['click']>): Promise<Point> => {
      log.push(['click', (args[1] as unknown as { name: string }).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

describe('the setup card scenario', () => {
  it('opens Catan’s rules page at five players, once the Setup button is there', async () => {
    const { page, log } = fakes();
    expect(setupCard.path).toBe('/rules/catan?p=5');
    await setupCard.ready!(page);
    expect(log).toEqual([['waitFor', 'button Setup']]);
  });

  it('opens the card, changes the count, picks Experienced, ticks every line, and taps the done button to reset', async () => {
    const { page, gif, log } = fakes();
    await setupCard.play(page, gif);
    expect(log.filter(([what]) => what === 'click').map(([, name]) => name)).toEqual([
      'button Setup',
      'group Players > button 4',
      'region Setup for Catan > button Experienced',
      'region Setup for Catan > checkbox #1',
      'region Setup for Catan > checkbox #2',
      'button /^Set up, done/',
    ]);
    expect(log).toContainEqual(['waitFor', 'button /^Set up, done/']);
  });
});
